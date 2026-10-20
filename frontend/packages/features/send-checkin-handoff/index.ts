import { mutationOptions } from '@tanstack/react-query';
import { checkinGroupCodeSchema, checkinHandoffPath, checkinHandoffSchema } from '@repo/entities/checkin-group';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';

export function sendCheckinHandoffMutationOptions({
  client,
  accommodationId,
}: {
  client: HttpClient;
  accommodationId: string;
}) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (code: string) =>
      unwrapApiResult(
        await client.request(checkinHandoffPath(accommodationId), checkinHandoffSchema, {
          method: 'POST',
          cache: 'no-store',
          json: { code: checkinGroupCodeSchema.parse(code.trim().toUpperCase()) },
        }),
      ),
  });
}
