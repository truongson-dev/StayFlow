import { useCallback, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { createTaskMutationOptions, type CreateTaskInput } from '@repo/features/create-task';
import { sendMessageMutationOptions } from '@repo/features/send-message';
import { startServiceRequestCaseMutationOptions } from '@repo/features/start-service-request-case';
import { createGuestRequestProcess } from '@repo/features/guest-request-process';
import {
  createGuestOrderCase,
  createGuestOrderSubmission,
  placeGuestOrderMutationOptions,
} from '@repo/features/place-guest-order';
import { createCheckOutProcess } from '@repo/features/check-out-process';
import { channelsQueryOptions } from '@repo/entities/conversation';
import type { FileInput } from '@repo/shared/platform';
import { GuestServicePage } from '@/pages/guest-service';
import { createMessageId, guestOrderStorage } from '@/shared/platform';
import { describeRequestError } from '@/shared/lib';
import type { GuestOperations } from '../providers';
import { createRequestSubmission, requestSubmissionFailure } from './request-submission';

export function GuestService({ operations }: { operations: GuestOperations }) {
  const d = operations.dependencies;
  const [createdId, setCreatedId] = useState<string | null>(null);
  // Requests and minimart orders open their analytic case the same way.
  const startCase = useCallback(
    () =>
      d.queryClient
        .getMutationCache()
        .build(d.queryClient, startServiceRequestCaseMutationOptions(d))
        .execute(undefined),
    [d],
  );
  const cartCase = useMemo(() => createGuestOrderCase(startCase), [startCase, d.sessionScope, d.accommodationId]);
  // The shop and the request form tell the process case of what they open the same way.
  const orderProcess = useMemo(
    () =>
      createGuestRequestProcess({
        accommodationId: d.accommodationId,
        port: operations.steps,
        openCase: cartCase.begin,
      }),
    [d.accommodationId, operations.steps, cartCase],
  );
  const minimart = useMemo(() => {
    const dependencies = { ...d, startCase: cartCase.begin };
    return {
      ...dependencies,
      process: orderProcess,
      completeCase: () => {
        cartCase.complete();
        orderProcess.submitted();
      },
      submission: createGuestOrderSubmission({
        storage: guestOrderStorage,
        accommodationId: d.accommodationId,
        reservationId: operations.identity.id,
        createKey: createMessageId,
        place: (input) =>
          d.queryClient
            .getMutationCache()
            .build(d.queryClient, placeGuestOrderMutationOptions(dependencies))
            .execute(input),
      }),
    };
  }, [d, cartCase, orderProcess, operations.identity.id]);
  const { workflow, requestProcess } = useMemo(() => {
    const workflow = createRequestSubmission({
      messageId: createMessageId,
      created: (id) => {
        setCreatedId(id);
        requestProcess.submitted();
      },
      startCase,
      create: (input) =>
        d.queryClient.getMutationCache().build(d.queryClient, createTaskMutationOptions(d)).execute(input),
      send: async (taskId, clientMessageId, files) => {
        const channels = await d.queryClient.fetchQuery({
          ...channelsQueryOptions(d.client, d.sessionScope, d.accommodationId, { taskId }),
          staleTime: 0,
        });
        const channel = channels.items.find((item) => item.taskId === taskId);
        if (!channel) throw new Error('Request conversation is not available');
        // The server reconciles the original message identity/payload before checking channel write access.
        // Preserve archived channels here: a lost successful upload can still replay after completion.
        const options = sendMessageMutationOptions({ ...d, channelId: channel.id }).media;
        return d.queryClient
          .getMutationCache()
          .build(d.queryClient, options)
          .execute({ clientMessageId, body: null, files });
      },
    });
    const requestProcess = createGuestRequestProcess({
      accommodationId: d.accommodationId,
      port: operations.steps,
      openCase: workflow.openCase,
    });
    return { workflow, requestProcess };
  }, [d, startCase, operations.steps]);
  // The guest's stay is the one booking room the checkout case follows.
  const checkOutProcess = useMemo(
    () => createCheckOutProcess({ accommodationId: d.accommodationId, port: operations.steps }),
    [d.accommodationId, operations.steps],
  );
  const mutation = useMutation({
    mutationFn: ({ input, files }: { input: CreateTaskInput; files: readonly FileInput[] }) =>
      workflow.submit(input, files),
    retry: false,
  });
  return (
    <GuestServicePage
      dependencies={d}
      minimart={operations.identity.nativePms === false ? null : minimart}
      reservationId={operations.identity.id}
      onCheckoutConfirmShown={() => checkOutProcess.opened([operations.identity.id], 'guest')}
      onCheckoutConfirmDismissed={checkOutProcess.dismissed}
      downloadAttachment={operations.downloadMessageAttachment}
      loadAttachment={operations.loadMessageAttachment}
      subscribeChannel={operations.subscribeChannel}
      requestProcess={requestProcess}
      submission={{
        pending: mutation.isPending,
        error: mutation.isError ? requestSubmissionFailure(mutation.error) : null,
        detail: mutation.isError ? describeRequestError(mutation.error) : null,
        createdId,
        submit: (input, files) => mutation.mutateAsync({ input, files }),
        reset: () => {
          workflow.reset();
          mutation.reset();
          setCreatedId(null);
        },
      }}
    />
  );
}
