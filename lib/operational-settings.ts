/** Configuration is opt-in; absent records retain legacy checkout behaviour. */
export type ExpenseCategorySetting = { id: string; name: string; types: string[] };
export type ExpenseSettings = { id: "expenses"; allowBackdated: boolean; categories: ExpenseCategorySetting[] };
export type ChannelOption = { id: string; name: string; enabled: boolean };
export type ClientSettings = { id: "clients"; customize: boolean; visits: number; activeDays: number; churnDays: number; clientChannels: ChannelOption[]; leadChannels: ChannelOption[] };
export const revenueKinds = ["service", "product", "custom", "membership", "package", "packageService", "prepaid", "giftCard"] as const;
export type RevenueKind = typeof revenueKinds[number];
export const revenueLabels: Record<RevenueKind, string> = { service: "Service sales", product: "Product sales", custom: "Custom service sales", membership: "Membership sales", package: "Package sales", packageService: "Package service sales", prepaid: "Prepaid sales", giftCard: "Gift card sales" };
export type PosSettings = { id: "pos"; roundOff: boolean; allowPast: boolean; multipleStaff: boolean; footer1: string; footer2: string; gstRegistered: boolean | null; gstNumber: string; methods: string[]; defaultMethod: string; cashierEnabled: boolean; cashierIds: number[]; revenue: Record<RevenueKind, boolean> };
export type CashRegistrySettings = { id: "cashRegistry"; denominations: number[] };
export type SecuritySettings = { id: "security"; idleMinutes: number };
export const timeoutOptions = [15, 30, 60, 120, 240, 480] as const;
export const defaultSecuritySettings: SecuritySettings = { id: "security", idleMinutes: 480 };
export const defaultCashRegistrySettings: CashRegistrySettings = { id: "cashRegistry", denominations: [] };
export type RewardsSettings = { id: "rewards"; enabled: boolean };
export type ClassificationCode = { id: string; code: string; type: "HSN" | "SAC"; description: string; updatedAt: string };
export type CodeSettings = { id: "codes"; codes: ClassificationCode[] };
export type BusinessResource = { id: string; name: string; type: "Room" | "Chair" | "Equipment"; active: boolean };
export type ResourceSettings = { id: "resources"; enabled: boolean; required: boolean; resources: BusinessResource[] };
export const defaultRewardsSettings: RewardsSettings = { id: "rewards", enabled: false };
export const defaultCodeSettings: CodeSettings = { id: "codes", codes: [] };
export const defaultResourceSettings: ResourceSettings = { id: "resources", enabled: false, required: false, resources: [] };
export type OperationalSetting = ExpenseSettings | ClientSettings | PosSettings | CashRegistrySettings | SecuritySettings | RewardsSettings | CodeSettings | ResourceSettings;
export function rewardsSettings(rows: OperationalSetting[]) { return rows.find((row): row is RewardsSettings => row.id === "rewards") ?? defaultRewardsSettings; }
export function codeSettings(rows: OperationalSetting[]) { return rows.find((row): row is CodeSettings => row.id === "codes") ?? defaultCodeSettings; }
export function resourceSettings(rows: OperationalSetting[]) { return rows.find((row): row is ResourceSettings => row.id === "resources") ?? defaultResourceSettings; }
export function securitySettings(rows: OperationalSetting[]) { return rows.find((row): row is SecuritySettings => row.id === "security") ?? defaultSecuritySettings; }
export function cashRegistrySettings(rows: OperationalSetting[]) { return rows.find((row): row is CashRegistrySettings => row.id === "cashRegistry") ?? defaultCashRegistrySettings; }
export function timeoutLabel(minutes: number) { return minutes < 60 ? `${minutes} Minutes` : `${minutes / 60} Hour${minutes === 60 ? "" : "s"}`; }
export const defaultExpenseSettings: ExpenseSettings = { id: "expenses", allowBackdated: true, categories: [{ id: "daily", name: "Daily Expenses", types: ["Business expense", "Operating expense", "Staff expense", "Other"] }, { id: "products", name: "Products", types: ["Purchase", "Other"] }] };
const channels = (names: string[]) => names.map((name, i) => ({ id: `source-${i}`, name, enabled: true }));
export const defaultClientSettings: ClientSettings = { id: "clients", customize: false, visits: 1, activeDays: 60, churnDays: 90, clientChannels: channels(["Walk-in", "Referral", "Online booking", "WhatsApp", "Instagram", "Facebook", "Google", "Other"]), leadChannels: channels(["Walk-in", "Referral", "Website", "WhatsApp", "Instagram", "Facebook", "Google", "Other"]) };
export const defaultPosSettings: PosSettings = { id: "pos", roundOff: false, allowPast: true, multipleStaff: true, footer1: "", footer2: "", gstRegistered: null, gstNumber: "", methods: ["Cash", "Card", "UPI", "Prepaid", "Bank Transfer"], defaultMethod: "Cash", cashierEnabled: false, cashierIds: [], revenue: { service: true, product: true, custom: true, membership: true, package: true, packageService: true, prepaid: true, giftCard: true } };
export function expenseSettings(rows: OperationalSetting[]) { return rows.find((row): row is ExpenseSettings => row.id === "expenses") ?? defaultExpenseSettings; }
export function appendExpenseCategory(settings:ExpenseSettings,history:readonly {category:string;type:string}[],category:ExpenseCategorySetting) {
  const categories=settings.categories.slice(),ids=new Set(categories.map(item=>item.id));let ordinal=0;
  for(const name of new Set(history.map(item=>item.category)))if(!categories.some(item=>item.name===name)) {
    let id:string;do{id="history-"+ordinal++;}while(ids.has(id));ids.add(id);
    categories.push({id,name,types:[...new Set(history.filter(item=>item.category===name).map(item=>item.type))]});
  }
  const next={...settings,categories:[...categories,category]};validateOperationalSettings([next]);return next;
}
export function clientSettings(rows: OperationalSetting[]) { return rows.find((row): row is ClientSettings => row.id === "clients") ?? defaultClientSettings; }
export function configuredSources(rows: OperationalSetting[], kind: "clientChannels" | "leadChannels", fallback: string[], current = "") {
  const configured = rows.some(row => row.id === "clients") ? clientSettings(rows)[kind].filter(item => item.enabled).map(item => item.name) : fallback;
  return [...new Set([...configured, ...(current ? [current] : [])])];
}
export function posSettings(rows: OperationalSetting[]) { return rows.find((row): row is PosSettings => row.id === "pos") ?? defaultPosSettings; }
export const customPaymentMethod = (value: unknown): value is `custom:${string}` => typeof value === "string" && /^custom:[A-Za-z0-9][A-Za-z0-9 .&()+/-]{0,49}$/.test(value) && !["cash","card","upi","digital","digitalupi","prepaid","rewards","giftcard","banktransfer"].includes(value.slice(7).toLowerCase().replace(/[^a-z0-9]/g,""));
export const validPaymentMethod = (value: unknown) => typeof value === "string" && (["Cash", "Card", "UPI", "Prepaid", "Bank Transfer"].includes(value) || customPaymentMethod(value));
export const paymentMethodLabel = (value: string) => value.startsWith("custom:") ? value.slice(7) : value === "UPI" ? "Digital (UPI)" : value;
const name = (value: unknown) => typeof value === "string" && value.trim().length > 0 && value.length <= 80;
const uniqueNames = (values: string[]) => new Set(values.map(value => value.trim().toLowerCase())).size === values.length;
const integer = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
export function validateOperationalSettings(value: unknown): asserts value is OperationalSetting[] {
  if (!Array.isArray(value) || value.length > 8 || new Set(value.map(row => row?.id)).size !== value.length) throw new Error("Invalid business settings.");
  for (const row of value) {
    let fields: string[];
    if (row?.id === "expenses") {
      fields = ["id", "allowBackdated", "categories"];
      if (typeof row.allowBackdated !== "boolean" || !Array.isArray(row.categories) || row.categories.length > 100 || !uniqueNames(row.categories.map((item: ExpenseCategorySetting) => String(item?.name)))) throw new Error("Choose unique expense category names.");
      const ids = new Set();
      for (const category of row.categories) {
        if (!name(category?.id) || ids.has(category.id) || !name(category.name) || !Array.isArray(category.types) || category.types.length > 100 || category.types.some((item: unknown) => !name(item)) || !uniqueNames(category.types) || Object.keys(category).some(key => !["id", "name", "types"].includes(key))) throw new Error("Enter a category name and unique expense types.");
        ids.add(category.id);
      }
    } else if (row?.id === "clients") {
      fields = ["id", "customize", "visits", "activeDays", "churnDays", "clientChannels", "leadChannels"];
      if (typeof row.customize !== "boolean" || !integer(row.visits, 1, 1000) || !integer(row.activeDays, 1, 3650) || !integer(row.churnDays, row.activeDays + 1, 3651)) throw new Error("Active days must be 1–3650, churn days must be greater, and visits must be 1–1000.");
      for (const options of [row.clientChannels, row.leadChannels]) {
        if (!Array.isArray(options) || options.length > 100 || !uniqueNames(options.map((item: ChannelOption) => String(item?.name))) || new Set(options.map((item: ChannelOption) => item?.id)).size !== options.length || options.some((item: ChannelOption) => !name(item?.id) || !name(item.name) || typeof item.enabled !== "boolean" || Object.keys(item).some(key => !["id", "name", "enabled"].includes(key)))) throw new Error("Enter unique channel names.");
      }
    } else if (row?.id === "pos") {
      fields = Object.keys(defaultPosSettings);
      if (["roundOff", "allowPast", "multipleStaff", "cashierEnabled"].some(key => typeof row[key] !== "boolean") || ![true, false, null].includes(row.gstRegistered) || typeof row.gstNumber !== "string" || row.gstNumber.length > 15 || row.gstRegistered === true && !/^[A-Z0-9]{15}$/.test(row.gstNumber)) throw new Error("Enter the 15-character GST number when GST registration is enabled.");
      if (typeof row.footer1 !== "string" || row.footer1.length > 1000 || typeof row.footer2 !== "string" || row.footer2.length > 200) throw new Error("Invoice footer messages must be within 1000 and 200 characters.");
      if (!Array.isArray(row.methods) || !row.methods.length || row.methods.length > 30 || row.methods.some((method: unknown) => !validPaymentMethod(method)) || new Set(row.methods).size !== row.methods.length || !row.methods.includes(row.defaultMethod) || row.defaultMethod === "Prepaid") throw new Error("Enable at least one non-prepaid payment method and choose an enabled default.");
      if (!Array.isArray(row.cashierIds) || new Set(row.cashierIds).size !== row.cashierIds.length || row.cashierIds.some((id: unknown) => !integer(id, 1, Number.MAX_SAFE_INTEGER)) || row.cashierEnabled && !row.cashierIds.length) throw new Error("Select at least one cashier before enabling cashier selection.");
      if (!row.revenue || typeof row.revenue !== "object" || row.revenue.service !== true || Object.keys(row.revenue).length !== revenueKinds.length || revenueKinds.some(key => typeof row.revenue[key] !== "boolean")) throw new Error("Service sales are always included; choose valid staff revenue categories.");
    } else if (row?.id === "cashRegistry") {
      fields = ["id", "denominations"];
      if (!Array.isArray(row.denominations) || row.denominations.length > 100 || new Set(row.denominations).size !== row.denominations.length || row.denominations.some((amount: unknown) => typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000 || Math.abs(Math.round(amount * 100) - amount * 100) > .000001)) throw new Error("Enter unique currency values greater than zero, up to ₹10,00,000, with at most two decimal places.");
    } else if (row?.id === "security") {
      fields = ["id", "idleMinutes"];
      if (!timeoutOptions.includes(row.idleMinutes)) throw new Error("Select a valid session timeout.");
    } else if (row?.id === "rewards") {
      fields = ["id", "enabled"];
      if (typeof row.enabled !== "boolean") throw new Error("Choose a valid reward points setting.");
    } else if (row?.id === "codes") {
      fields = ["id", "codes"];
      if (!Array.isArray(row.codes) || row.codes.length > 1000 || new Set(row.codes.map((item: ClassificationCode) => item?.id)).size !== row.codes.length || new Set(row.codes.map((item: ClassificationCode) => item?.type + ":" + item?.code)).size !== row.codes.length) throw new Error("HSN / SAC codes must be unique within each type.");
      for (const item of row.codes) if (!name(item?.id) || !["HSN", "SAC"].includes(item.type) || typeof item.code !== "string" || !/^\d{2,8}$/.test(item.code) || typeof item.description !== "string" || item.description.length > 2000 || typeof item.updatedAt !== "string" || !Number.isFinite(Date.parse(item.updatedAt)) || Object.keys(item).some(key => !["id", "code", "type", "description", "updatedAt"].includes(key))) throw new Error("Enter a 2–8 digit code, HSN or SAC type, and a description up to 2000 characters.");
    } else if (row?.id === "resources") {
      fields = ["id", "enabled", "required", "resources"];
      if (typeof row.enabled !== "boolean" || typeof row.required !== "boolean" || !Array.isArray(row.resources) || row.resources.length > 200 || new Set(row.resources.map((item: BusinessResource) => item?.id)).size !== row.resources.length || !uniqueNames(row.resources.map((item: BusinessResource) => String(item?.name)))) throw new Error("Choose valid resource settings and unique resource names.");
      for (const item of row.resources) if (!name(item?.id) || !name(item.name) || !["Room", "Chair", "Equipment"].includes(item.type) || typeof item.active !== "boolean" || Object.keys(item).some(key => !["id", "name", "type", "active"].includes(key))) throw new Error("Enter a resource name and choose Room, Chair or Equipment.");
      if (row.enabled && row.required && !row.resources.some((item: BusinessResource) => item.active)) throw new Error("Add an active resource before making resource selection mandatory.");
    } else throw new Error("Unknown business settings section.");
    if (Object.keys(row).some(key => !fields.includes(key))) throw new Error("Unknown business setting field.");
  }
}

export function checkoutTaxRate(rate: number | undefined, settings: PosSettings) { return settings.gstRegistered === false ? 0 : rate ?? 0; }
export function invoiceRounding(total: number, settings: PosSettings) { return settings.roundOff ? Math.round((Math.round(total) - total) * 100) / 100 : 0; }
