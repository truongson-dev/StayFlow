/** Labels are Vietnamese source copy, without English asides; views translate them. */
export const accommodationModelOptions = [
  { value: 'hotel', label: 'Khách sạn' },
  { value: 'resort', label: 'Khu nghỉ dưỡng' },
  { value: 'villa', label: 'Biệt thự' },
];
export const accommodationModelLabel = (value: string) =>
  accommodationModelOptions.find((option) => option.value === value)?.label ?? value;
