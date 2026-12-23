export const notificationGroups = ["client", "staff", "report", "appointment", "membership", "package"] as const;
export const notificationChannels = ["SMS", "Email", "WhatsApp"] as const;
export type NotificationGroup = typeof notificationGroups[number];
export type NotificationChannel = typeof notificationChannels[number];
export type NotificationTopic = { id: string; title: string; description: string; template: string };
export const notificationTopics: Record<NotificationGroup, NotificationTopic[]> = {
  client: [
    { id: "invoice", title: "Digital Invoice / Receipt {channel} to Client", description: "Automated digital invoices / receipts will be sent to your clients after checkout.", template: "Hi {customer name}! Thanks for visiting {Business name}. Please click the link to view your invoice - {Digital Invoice link}" },
    { id: "new", title: "New Appointment {channel} to Client", description: "When a client books an appointment, an immediate confirmation message will be sent.", template: "Hi {customer name}, your appointment at {Business name} is scheduled for {Booking date time}." },
    { id: "cancelled", title: "Cancelled Appointment {channel} to Client", description: "When a scheduled appointment gets cancelled, a cancellation message will be sent to the client.", template: "Hi {customer name}, your appointment at {Business name} on {Booking date time} has been cancelled." },
    { id: "rescheduled", title: "Rescheduled Appointment {channel} to Client", description: "When a client reschedules a booked appointment, a message with the updated details will be sent.", template: "Hi {customer name}, your appointment at {Business name} has been rescheduled to {Booking date time}." },
    { id: "gift-card", title: "Purchased Gift Card {channel} to Client", description: "When a client purchases a gift card, a message with the gift card details will be sent.", template: "Hi {customer name}, your gift card from {Business name}: {Gift card details}." },
    { id: "loyalty", title: "Loyalty Points Update {channel} to Client", description: "When a client earns or redeems loyalty points, an automated update message will be sent.", template: "Hi {customer name}, your loyalty points balance at {Business name} is {Points balance}." },
    { id: "prepaid", title: "Prepaid Balance Update {channel} to Client", description: "When a client's prepaid balance is updated after a transaction, an update message will be sent.", template: "Hi {customer name}, your prepaid balance at {Business name} is {Prepaid balance}." },
    { id: "purchase", title: "Package Purchase {channel} to Client", description: "When a client purchases a package, an automated confirmation message will be sent.", template: "Hi {customer name}, thank you for purchasing {Package name} at {Business name}." },
    { id: "redemption", title: "Package Redemption {channel} to Client", description: "When a client redeems sessions or hours from a package, an update message will be sent.", template: "Hi {customer name}, your remaining balance for {Package name} is {Package balance}." },
    { id: "otp", title: "Redemption OTP (One Time Password) Notification", description: "Send One Time Passwords (OTPs) for quick and secure service redemptions.", template: "Your redemption OTP for {Business name} is {OTP}. Do not share this code." },
  ],
  staff: [
    { id: "online", title: "Online Appointment Booking Message to Managers / Admin", description: "Managers will receive a notification when a client books an appointment on the website.", template: "Hi, your customer {Customer name} has booked an online appointment for your store at {Booking date time}. {Business name}" },
    { id: "new", title: "New Appointment {channel} to Staff", description: "When a client books an appointment, an appointment scheduling message will be sent to staff.", template: "Hi {Staff name}, you have an appointment with {Customer name} at {Booking date time}." },
    { id: "cancelled", title: "Cancelled Appointment {channel} to Staff", description: "When a client cancels an appointment, a message will be sent to staff.", template: "Hi {Staff name}, the appointment with {Customer name} at {Booking date time} has been cancelled." },
    { id: "rescheduled", title: "Rescheduled Appointment {channel} to Staff", description: "When a client reschedules an appointment, staff will receive the updated details.", template: "Hi {Staff name}, the appointment with {Customer name} is now at {Booking date time}." },
    { id: "stock", title: "Minimum alert level for Products", description: "When inventory reaches the minimum stock level, a notification will be sent to the registered number.", template: "Stock alert at {Business name}: {Product name} has reached its minimum level. Current stock: {Stock quantity}." },
  ],
  report: [
    { id: "daily", title: "Daily Summary Report", description: "Managers / admin users will receive a daily summary including appointments and financial data.", template: "Daily summary for {Business name}: {Report date} - {Report link}." },
    { id: "monthly", title: "Monthly Summary Report", description: "Managers / admin users will receive a consolidated monthly report detailing appointments and revenue.", template: "Monthly summary for {Business name}: {Report month} - {Report link}." },
  ],
  appointment: [{ id: "reminder", title: "{channel} Reminder Notification", description: "Clients will receive reminders before their appointments, sent to their registered contact details.", template: "Hi {Customer name}, a reminder of your appointment at {Business name} on {Booking date time}." }],
  membership: [{ id: "reminder", title: "{channel} Membership Expiry Notification", description: "Notify clients before their membership expires.", template: "Hi {Customer name}, your membership at {Business name} expires on {Expiry date}." }],
  package: [{ id: "reminder", title: "{channel} Package Expiry Notification", description: "Notify clients before their package expires.", template: "Hi {Customer name}, your package {Package name} at {Business name} expires on {Expiry date}." }],
};
export type NotificationSetting =
  | { id: string; kind: "preference"; group: NotificationGroup; channel: NotificationChannel; topic: string; enabled: boolean }
  | { id: string; kind: "reminder"; group: "appointment" | "membership" | "package"; days: number; time: string }
  | { id: "manager-contacts"; kind: "contacts"; phones: string[] };

export function notificationPreferenceId(group: NotificationGroup, channel: NotificationChannel, topic: string) { return `${group}:${channel}:${topic}`; }
export function validateNotificationSetting(value: unknown): asserts value is NotificationSetting {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid notification setting.");
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || !row.id || row.id.length > 120) throw new Error("Invalid notification setting ID.");
  let fields: string[];
  if (row.kind === "contacts") {
    fields = ["id", "kind", "phones"];
    if (row.id !== "manager-contacts" || !Array.isArray(row.phones) || row.phones.length > 5 || row.phones.some(phone => typeof phone !== "string" || !/^\+?\d{10,15}$/.test(phone)) || new Set(row.phones).size !== row.phones.length) throw new Error("Enter up to five different valid manager contact numbers (10–15 digits).");
  } else {
    if (!notificationGroups.includes(row.group as NotificationGroup)) throw new Error("Choose a valid notification category.");
    if (row.kind === "preference") {
      fields = ["id", "kind", "group", "channel", "topic", "enabled"];
      if (!notificationChannels.includes(row.channel as NotificationChannel) || typeof row.enabled !== "boolean" || !notificationTopics[row.group as NotificationGroup].some(topic => topic.id === row.topic) || row.id !== notificationPreferenceId(row.group as NotificationGroup, row.channel as NotificationChannel, String(row.topic))) throw new Error("Choose a valid notification preference.");
    } else if (row.kind === "reminder") {
      fields = ["id", "kind", "group", "days", "time"];
      if (!["appointment", "membership", "package"].includes(String(row.group)) || !Number.isSafeInteger(row.days) || Number(row.days) < 1 || Number(row.days) > 365 || typeof row.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time)) throw new Error("Choose 1–365 days before and a valid India time.");
    } else throw new Error("Invalid notification setting type.");
  }
  if (Object.keys(row).some(key => !fields.includes(key))) throw new Error("Unknown notification setting field.");
}

export function validateNotificationSettings(rows: unknown) {
  if (!Array.isArray(rows) || rows.length > 400) throw new Error("Invalid notification settings list.");
  const ids = new Set<string>(), schedules = new Set<string>();
  for (const row of rows) {
    validateNotificationSetting(row);
    if (ids.has(row.id)) throw new Error("Duplicate notification setting.");
    ids.add(row.id);
    if (row.kind === "reminder") {
      const key = `${row.group}:${row.days}:${row.time}`;
      if (schedules.has(key)) throw new Error("This reminder day and time already exists.");
      schedules.add(key);
    }
  }
}
