export const selectTimeOptions = Array.from({ length: 96 }, (_, index) => {
  const hour = Math.floor(index / 4), minute = String(index % 4 * 15).padStart(2, "0");
  return { value: String(hour).padStart(2, "0") + ":" + minute, label: (hour % 12 || 12) + ":" + minute + (hour < 12 ? " AM" : " PM") };
});

/** Keep a saved off-interval time selectable rather than silently blanking it. */
export function selectTimeOptionsFor(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value) || selectTimeOptions.some(option => option.value === value)) return selectTimeOptions;
  const [hour, minute] = value.split(":");
  return [...selectTimeOptions, { value, label: (Number(hour) % 12 || 12) + ":" + minute + (Number(hour) < 12 ? " AM" : " PM") }];
}
