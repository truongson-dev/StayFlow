import type { HttpClient } from '@repo/shared/api';
import { AgencyClientAssignments } from '@/widgets/agency-client-assignments';
import { YStack } from '@di/ui';
import type { TrialRequestActor } from '@repo/features/manage-trial-request';
import { TrialRequestInbox, trialRequestStatusLabels } from '@/widgets/trial-request-inbox';
export function ProviderTrialRequestsPage({
  client,
  sessionScope,
  getScope,
  actor,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  actor: TrialRequestActor;
}) {
  return (
    <YStack gap={20}>
      <TrialRequestInbox
        client={client}
        sessionScope={sessionScope}
        getScope={getScope}
        actor={actor}
        statuses={trialRequestStatusLabels}
        renderContext={
          actor.type === 'AGENCY'
            ? (request) =>
                (request.canHandle ?? request.claimedByAgencyId === actor.id) ? (
                  <AgencyClientAssignments
                    client={client}
                    sessionScope={sessionScope}
                    getScope={getScope}
                    kind="TRIAL_REQUEST"
                    targetId={request.id}
                    readOnly={request.status !== 'CLAIMED'}
                  />
                ) : null
            : undefined
        }
      />
    </YStack>
  );
}
