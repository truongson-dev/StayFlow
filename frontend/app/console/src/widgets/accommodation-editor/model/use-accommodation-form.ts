import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { formatPhone, samePhone } from '@repo/shared/lib';
import type { Accommodation } from '@repo/entities/property';
import { updateAccommodationMutationOptions } from '@repo/features/update-accommodation';
import { accommodationModelOptions, timeZoneOptions } from '@/shared/lib';

export type AccommodationInput = {
  name: string;
  code: string;
  type: string;
  address: string;
  email: string;
  hotline: string;
  timeZone: string;
};
const inputOf = (accommodation: Accommodation): AccommodationInput => ({
  name: accommodation.name,
  code: accommodation.code,
  type: accommodation.type,
  address: accommodation.address ?? '',
  email: accommodation.email ?? '',
  // Shown grouped like any phone (R6 Low); spacing alone is not an edit, and the stored text is kept on save.
  hotline: formatPhone(accommodation.hotline ?? ''),
  // IANA zone of the hotel's business day (check-in/out times, cash days, no-show).
  timeZone: accommodation.timeZone,
});

/** The hotel details form shared by the settings section and the client drawer: values, dirty state and the save. */
export function useAccommodationForm({
  client,
  sessionScope,
  getScope,
  accommodation,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodation: Accommodation;
}) {
  // The saved hotel record; a successful save refreshes it and the form compares against the new values.
  const baseline = useMemo(() => inputOf(accommodation), [accommodation]);
  const [input, setInput] = useState(baseline);
  // Undo remounts the uncontrolled text fields so they show the saved values again.
  const [revision, setRevision] = useState(0);
  const dirty = (Object.keys(baseline) as (keyof AccommodationInput)[]).some((key) =>
    key === 'hotline' ? !samePhone(input[key], baseline[key]) : input[key].trim() !== baseline[key].trim(),
  );
  const queryClient = useQueryClient();
  const mutation = useMutation(
    updateAccommodationMutationOptions({
      client,
      queryClient,
      sessionScope,
      getScope,
      accommodationId: accommodation.id,
    }),
  );
  // C10: the model and the time zone are chosen from their allowed values; a stored value outside the list stays.
  const models = accommodationModelOptions.some((option) => option.value === accommodation.type)
    ? accommodationModelOptions
    : [{ value: accommodation.type, label: accommodation.type }, ...accommodationModelOptions];
  const [zones] = useState(() => timeZoneOptions(accommodation.timeZone));
  return {
    input,
    dirty,
    revision,
    mutation,
    models,
    zones,
    update: (key: keyof AccommodationInput, value: string) => setInput((current) => ({ ...current, [key]: value })),
    /** The values to save; a hotline changed only in spacing keeps its stored text. */
    submitted: (): AccommodationInput =>
      samePhone(input.hotline, baseline.hotline) ? { ...input, hotline: accommodation.hotline ?? '' } : input,
    discard: () => {
      setInput(baseline);
      setRevision((current) => current + 1);
    },
  };
}
