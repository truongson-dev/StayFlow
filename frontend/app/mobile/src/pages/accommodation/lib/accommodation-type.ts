import { markText } from '../../../shared/lib';

/**
 * The accommodation models the Console offers (`accommodationModelOptions`), as Vietnamese catalog keys; the stored
 * code is never shown raw (R7-android-09).
 */
export const accommodationTypeOptions = [
  { value: 'hotel', label: markText('Khách sạn') },
  { value: 'resort', label: markText('Khu nghỉ dưỡng') },
  { value: 'villa', label: markText('Biệt thự') },
] as const;

/** Codes a PMS import may store besides the Console models (`HOTEL_TYPES` of `entities/pms`), named but not offered. */
const importedTypeLabels: Readonly<Record<string, string>> = { appartment: markText('Căn hộ') };

/** The label key of a stored type; an unknown code stays as stored. */
export const accommodationTypeLabel = (value: string) =>
  accommodationTypeOptions.find((option) => option.value === value)?.label ?? importedTypeLabels[value] ?? value;

/** The select options for [current]: the Console models, with a stored code outside them kept first as is. */
export const accommodationTypeChoices = (current: string) =>
  accommodationTypeOptions.some((option) => option.value === current) || !current.trim()
    ? [...accommodationTypeOptions]
    : [{ value: current, label: accommodationTypeLabel(current) }, ...accommodationTypeOptions];
