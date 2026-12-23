export type PrepaidDetails = {
  date: string;
  source: string;
  amount: number;
  bonus: number;
  credit: number;
  description: string;
};

export const prepaidSources = ["Add Prepaid", "Promotional Credit", "Refund Credit"] as const;

export function todayInIndia() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function validatePrepaid(input: { date: string; source: string; amount: string; bonus: string; description: string }): { details: PrepaidDetails; error?: never } | { error: string; details?: never } {
  const date = new Date(`${input.date}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== input.date) return { error: "Choose a valid prepaid date." };
  if (!prepaidSources.some((source) => source === input.source)) return { error: "Choose a prepaid source." };
  const amount = Number(input.amount);
  const bonus = input.bonus.trim() ? Number(input.bonus) : 0;
  if (!input.amount.trim() || !Number.isFinite(amount) || amount <= 0) return { error: "Enter a prepaid amount greater than zero." };
  if (!Number.isFinite(bonus) || bonus < 0) return { error: "Bonus value must be zero or greater." };
  const amountPaise = Math.round(amount * 100);
  const bonusPaise = Math.round(bonus * 100);
  if (Math.abs(amount * 100 - amountPaise) > 0.00001 || Math.abs(bonus * 100 - bonusPaise) > 0.00001) return { error: "Use no more than two decimal places for amounts." };
  if (!Number.isSafeInteger(amountPaise + bonusPaise)) return { error: "The prepaid credit is too large." };
  return { details: { date: input.date, source: input.source, amount: amountPaise / 100, bonus: bonusPaise / 100, credit: (amountPaise + bonusPaise) / 100, description: input.description.trim() } };
}
