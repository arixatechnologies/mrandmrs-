export function time12Parts(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return { hour: "", minute: "00", period: "AM" as "AM" | "PM" };
  const hour = Number(value.slice(0, 2));
  return { hour: String(hour % 12 || 12), minute: value.slice(3), period: (hour >= 12 ? "PM" : "AM") as "AM" | "PM" };
}

export function time24Value(hour: string, minute: string, period: string) {
  if (!/^(1[0-2]|[1-9])$/.test(hour) || !/^[0-5]\d$/.test(minute) || !["AM", "PM"].includes(period)) throw new Error("Choose an hour, minute and AM or PM.");
  return String(Number(hour) % 12 + (period === "PM" ? 12 : 0)).padStart(2, "0") + ":" + minute;
}
