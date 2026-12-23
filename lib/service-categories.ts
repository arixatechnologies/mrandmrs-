import type { InventoryItem } from "./workspace-data";

export const serviceAudiences = ["Women", "Men", "Kids", "General"] as const;
export type ServiceAudience = typeof serviceAudiences[number];
export type ServiceCategory = { id: number; audience: ServiceAudience; name: string };
const groups: [ServiceAudience, string][] = [
  ["Women", "Combo"], ["Women", "Combos"], ["Men", "Combo"], ["Kids", "Grooming"],
  ["General", "Additional Services"], ["General", "Gun shot"], ["Men", "Hair Treatment"], ["Men", "Grooming"],
  ["Men", "De-Tan"], ["Men", "Beard Coloring"], ["Men", "Hair Coloring"], ["Men", "Oil Massage"],
  ["Men", "Hair SPA"], ["Men", "Pedicure"], ["Men", "Manicure"], ["Men", "Facial"],
  ["Women", "Waxing"], ["Women", "Manicure"], ["Women", "Threading"], ["Women", "Hair SPA"],
  ["Women", "De-Tan"], ["Women", "Facial"], ["Women", "Hair Treatment"], ["Women", "Pedicure"],
  ["Women", "Oil Massage"], ["Women", "Hair Coloring"], ["Women", "Grooming"], ["Women", "Make-Up"],
];
export const referenceServiceCategories: ServiceCategory[] = groups.map(([audience, name], index) => ({ id: index + 1, audience, name }));
export const serviceCategoryKey = (category: { audience?: string; name: string }) => `${category.audience ?? "General"}\u001f${category.name}`;
export function serviceCategoriesForItems(categories: ServiceCategory[], services: InventoryItem[]) {
  const result = [...categories];
  for (const service of services) {
    const category = { audience: service.audience ?? "General", name: service.category };
    if (!result.some(entry => serviceCategoryKey(entry) === serviceCategoryKey(category))) result.push({ ...category, id: -service.id });
  }
  return result;
}
export function validateServiceCategory(record: ServiceCategory) {
  if (!record || !Number.isSafeInteger(record.id) || record.id < 1 || !serviceAudiences.includes(record.audience) || typeof record.name !== "string" || !record.name.trim() || record.name.trim().length > 100) throw new Error("Enter a valid service category and audience.");
}

// Only rows supplied in the screenshot, not guessed contents for empty categories.
export const screenshotHairColoringServices: Omit<InventoryItem, "id">[] = [
  ["L'Oreal (Root Touchup)", 30, 1499], ["Matrix (Root Touchup)", 30, 1299],
  ["Streax (Root Touchup", 30, 999], ["Gel (Root Touchup)", 30, 599],
  ["L'Oreal (Global)", 30, 2499], ["Matrix (Global)", 30, 1999], ["Streax (Global)", 30, 1799],
  ["Streak (per streak)", 20, 349], ["Full Highlights (18 streak)", 30, 2999],
].map(([name, duration, price]) => ({ name: String(name), duration: Number(duration), price: Number(price), category: "Hair Coloring", audience: "Men", taxRate: 0 }));

export const referenceWomenComboServices: Omit<InventoryItem, "id">[] = [
  ["Combo 1: Eye brow + Forehead + Oil massage + Hairwash with conditioner", 45, 580],
  ["Combo 2: Eyebrow + Forehead + Basic D-tan + Underarms wax", 45, 680],
  ["Combo 3: Eyebrow + Upper lip + Forehead + Scrub with steam + Underarms wax + Hairwash", 60, 760],
  ["Combo 4: Eye brow+ Upper lip + Basic D-tan + Basic clean up", 60, 880],
  ["Combo 5: Eye brow + Upper lip + Full face threading + Half legs wax + Hairwash", 60, 1080],
  ["Combo 6: Eye brow + Upper lip + Basic manicure + Pappaya Facial", 120, 1280],
  ["Combo 7: Eye brows + Upper lip + Half legs wax + Basic Facials + Hairwash with conditioner + Under arms wax", 120, 1580],
  ["Combo 8: Eye brow + Upper lip + Chin wax + Scrub + Basic Pedicure + Basic Manicure + Gel color", 165, 1880],
  ["Combo 9: Eye brow + Fore head + Upperlip wax + Chin wax + Adv haircut + Pappaya facial + Full arms wax", 180, 2080],
].map(([name, duration, price]) => ({ name: String(name), duration: Number(duration), price: Number(price), category: "Combo", audience: "Women", taxRate: 0 }));

export const referenceWomenCombosServices: Omit<InventoryItem, "id">[] = [
  ["Combo 1: Eye brow + Upper lip + Full face wax + Hair wash with conditioner", 45, 580],
  ["Combo 2: Eye brow + Side lox + Basic haircut (U / V) + Hairwash", 60, 680],
  ["Combo 3: Eye brow + Side lox + Upper lip + Basic D-tan + Hairwash with conditioner", 45, 760],
  ["Combo 4: Eye brow + Upper lip + Head massage + Scrub with steam + Hairwash", 45, 880],
  ["Combo 5: Eye brow + Upper lip + Under arm wax + Oil massage with hair wash + Basic Dtan", 45, 1080],
  ["Combo 6: Eye brow + Upper lip + Basic pedicure + Basic facial + Under arms wax", 105, 1280],
  ["Combo 7: Eye brow + Upper lip + Under arm wax + Scrub with steam + Basic D tan + Head wash", 75, 1580],
  ["Combo 8: Eye brow + Upper lip + Haircut (Streight) + Hair SPA + Basic facial", 60, 1880],
  ["Combo 9: Eye brow + Upper lip + Basic pedicure + Basic Menicure + Basic facial + Half legs wax", 105, 2080],
].map(([name, duration, price]) => ({ name: String(name), duration: Number(duration), price: Number(price), category: "Combos", audience: "Women", taxRate: 0 }));

const suppliedServices = (audience: ServiceAudience, category: string, rows: [string, number, number][]): Omit<InventoryItem, "id">[] => rows.map(([name, duration, price]) => ({ name, duration, price, category, audience, taxRate: 0 }));

export const referenceMenComboServices = suppliedServices("Men", "Combo", [
  ["Combo 1: Haircut+Trimming+De-Tan+Head Wash", 45, 570],
  ["Combo 2: Haircut+Trimming+Scrub+Face Pack+Head Wash", 60, 770],
  ["Combo 3: Haircut+Trimming+D-tan+Gel Colour+Head Wash", 60, 870],
  ["Combo 4: Haircut+Trimming+Head massage+Facial (Pappaya)+Head Wash", 120, 1070],
  ["Combo 5: Haircut+Trimming+Basic Facial+Basic Pedicure+Head Wash", 90, 1270],
  ["Combo 6: Haircut+Trimming+Basic Pedicure+Basic Manicure+D-tan+Head Wash", 120, 1570],
  ["Combo 7: Haircut+Trimming+Facial Papaya+Streax Color+Head Wash+Basic Mnicure", 135, 1770],
  ["Combo 8: Haircut+Trimming+Fruit Facial+Gel Colour+Head Wash+Basic Pedicure", 135, 2070],
]);
export const referenceKidsGroomingServices = suppliedServices("Kids", "Grooming", [
  ["Child Hair Cut", 30, 149],
  ["Baby Hair Cut", 45, 249],
]);
export const referenceAdditionalServices = suppliedServices("General", "Additional Services", [
  ["Men Normal Hair Straightening", 20, 499],
  ["Women Normal Hair Straightening", 60, 999],
  ["Under Arms", 5, 69],
  ["Men Normal Hair Dressing", 10, 99],
  ["Women Hairstyling", 60, 1199],
  ["Saree Dropping", 30, 999],
  ["Basic Women Hairstyling", 45, 499],
  ["Face Oil Massage", 20, 299],
  ["Foot Massage", 20, 399],
  ["Vots per single", 45, 199],
  ["saree pre pleating", 20, 599],
  ["Massage chair 10", 10, 199],
  ["Massage chair 20", 20, 399],
  ["Massage chair 30", 30, 599],
  ["Leg massage", 15, 149],
  ["Tattoo per inch", 60, 499],
]);
export const referenceGunShotServices = suppliedServices("General", "Gun shot", [
  ["Normal Gun Shot", 5, 399],
  ["Studex Gun Shot", 10, 599],
]);
export const referenceMenHairTreatmentServices = suppliedServices("Men", "Hair Treatment", [
  ["Anti Dandruff", 120, 1499],
  ["Hair Fall Treatment", 120, 1999],
  ["Keratin", 180, 2599],
  ["Smoothing", 180, 2999],
  ["Botox", 180, 3499],
  ["Nano Plastia", 180, 4499],
]);
export const referenceMenGroomingServices = suppliedServices("Men", "Grooming", [
  ["Stylish / Normal Hair Cut", 30, 199],
  ["Shaving / Trimming", 15, 99],
  ["Under Arms", 15, 69],
  ["Hair Wash", 10, 99],
  ["Hair Wash with conditioner", 15, 149],
  ["Normal Face Wash", 45, 69],
]);
export const referenceMenKidsGeneralServices = [...referenceMenComboServices, ...referenceKidsGroomingServices, ...referenceAdditionalServices, ...referenceGunShotServices, ...referenceMenHairTreatmentServices, ...referenceMenGroomingServices];

export const referenceMenDeTanServices = suppliedServices("Men", "De-Tan", [
  ["Face (Normal Tan)", 30, 299],
  ["Face & Neck (Normal Tan)", 30, 399],
  ["Full Hands (Normal Tan)", 30, 599],
  ["Face (O3+ Tan)", 30, 499],
  ["Face & Neck (O3+ Tan)", 30, 599],
  ["Half Hand (O3+ Tan)", 30, 899],
  ["Beard D-tan", 25, 399],
  ["Beard Full Hands De-Tan", 30, 1199],
  ["Beard De-Tan with Neck", 30, 499],
  ["Help Hands (Normal Tan)", 25, 399],
]);
export const referenceMenBeardColoringServices = suppliedServices("Men", "Beard Coloring", [
  ["Gel", 15, 149], ["Streax", 15, 199], ["Matrix", 15, 199], ["Loreal", 15, 249],
  ["Inova", 15, 299], ["Beardo Colour for Beard", 15, 149], ["Mustache color", 5, 99],
]);
export const referenceMenHairColoringServices = suppliedServices("Men", "Hair Coloring", [
  ["Matrix (Natural Black)", 30, 599],
  ["Streax (Natural Black)", 30, 499],
  ["Gel (Natural Black)", 20, 399],
  ["Streak (per streak)", 20, 199],
  ["Full Highlights (10 streak)", 30, 1999],
  ["Beardo Colour for Hair", 30, 349],
  ["Loreal majirel", 45, 699],
  ["Loreal invoa", 45, 799],
  ["Revlon top speed black", 25, 399],
]);
export const referenceMenOilMassageServices = suppliedServices("Men", "Oil Massage", [
  ["Cool Oil with Head Wash", 20, 249],
  ["Almond Oil with Head Wash", 20, 249],
  ["with Steam", 25, 349],
  ["Oil Massage", 15, 149],
  ["Almond / Navratna/Premium Oil", 20, 199],
]);
export const referenceMenHairSpaServices = suppliedServices("Men", "Hair SPA", [
  ["L'Oreal", 60, 1199], ["Matrix", 60, 999], ["Godrej", 60, 799],
]);
export const referenceMenPedicureServices = suppliedServices("Men", "Pedicure", [
  ["Normal pedicure", 60, 599], ["Advance Pedicure", 60, 999], ["Crystal Pedicure", 60, 1299],
]);
export const referenceMenManicureServices = suppliedServices("Men", "Manicure", [
  ["Normal Manicure", 60, 499], ["Advance Manicure", 60, 899], ["Crystal Manicure", 60, 1199],
]);
export const referenceMenFacialServices = suppliedServices("Men", "Facial", [
  ["Face Scrub", 25, 299], ["Face Massage", 30, 299], ["Papaya Facial", 60, 799],
  ["Fruit Facial", 60, 1199], ["Gold Facial", 60, 1399], ["Diamond Facial", 60, 1499],
  ["VLCC Facial", 60, 1599], ["Lotus Facial", 60, 1699], ["O3+ Bridal Facial", 60, 1999],
  ["Special Hydra Facial", 60, 3999], ["Wine Facial", 60, 899], ["Face Scrub with Steam", 45, 399],
  ["Silver Facial", 60, 1299],
]);
export const referenceMenCareServices = [...referenceMenDeTanServices, ...referenceMenBeardColoringServices, ...referenceMenHairColoringServices, ...referenceMenOilMassageServices, ...referenceMenHairSpaServices, ...referenceMenPedicureServices, ...referenceMenManicureServices, ...referenceMenFacialServices];

export const referenceWomenWaxingServices = suppliedServices("Women", "Waxing", [
  ["Full Arms (Normal Wax)", 30, 499],
  ["Half Legs (Normal Wax)", 30, 599],
  ["Full Legs (Normal Wax)", 30, 999],
  ["Under Arms (Normal Wax)", 15, 149],
  ["Full Face (Normal Wax)", 30, 299],
  ["Full Body (Normal Wax)", 60, 1999],
  ["Chin (Normal Wax)", 15, 49],
  ["Upper Lip (Normal Wax)", 15, 49],
  ["Full Arms (Rica Wax)", 30, 599],
  ["Half Legs (Rica Wax)", 30, 699],
  ["Full Legs (Rica Wax)", 30, 999],
  ["Under Arms (Rica Wax)", 15, 199],
  ["Full Face (Rica Wax)", 30, 499],
  ["Full Body (Rica Wax)", 60, 2999],
  ["Chin (Rica Wax)", 15, 99],
  ["Upper Lip (Rica Wax)", 15, 99],
  ["Neck wax", 45, 299],
]);
export const referenceWomenDeTanServices = suppliedServices("Women", "De-Tan", [
  ["Face (Normal Tan)", 30, 399],
  ["Face & Neck (Normal Tan)", 30, 499],
  ["Full Hand (Normal Tan)", 30, 699],
  ["Under Arms (Normal Tan)", 15, 199],
  ["Half Legs (Normal Tan)", 30, 499],
  ["Full Body (Normal Tan)", 60, 1499],
  ["Face (O3+ Tan)", 30, 599],
  ["Face & Neck (O3+ Tan)", 30, 699],
  ["Full Hand (O3+ Tan)", 30, 999],
  ["Under Arms (O3+ Tan)", 20, 499],
  ["Half Legs (O3+ Tan)", 30, 999],
  ["Full Body (O3+ Tan)", 60, 1999],
  ["Beard D-tan", 25, 499],
  ["Beard D-tan with neck", 30, 599],
]);
export const referenceWomenFacialServices = suppliedServices("Women", "Facial", [
  ["Cleanup", 25, 499], ["Fruit Facial", 60, 1199], ["Papaya Facial", 60, 899],
  ["Silver Facial", 60, 1299], ["Gold Facial", 60, 1399], ["Diamond Facial", 60, 1499],
  ["VLCC Facial", 60, 1599], ["Lotus Facial", 60, 1699], ["O3+ Bridal Facial", 60, 1999],
  ["Special Hydra Facial", 45, 3999], ["Wine Facial", 60, 999], ["Face Scrub", 20, 399],
  ["Face Scrub with Steam", 25, 499],
]);
export const referenceWomenManicureServices = suppliedServices("Women", "Manicure", [
  ["Normal Manicure", 45, 499], ["Advance Manicure", 45, 899], ["Crystal Manicure", 45, 1199],
]);
export const referenceWomenThreadingServices = suppliedServices("Women", "Threading", [
  ["Eyebrow", 20, 79], ["Upper Lip", 10, 29], ["Chin", 10, 29],
  ["Forehead", 10, 29], ["Sides Lox", 10, 79], ["Full Face", 15, 249],
]);
export const referenceWomenHairSpaServices = suppliedServices("Women", "Hair SPA", [
  ["L'Oreal (According to Length)", 30, 1499],
  ["Matrix (According to Length)", 30, 1199],
  ["Godrej (According to Length)", 30, 999],
]);
export const referenceWomenCareServices = [...referenceWomenWaxingServices, ...referenceWomenDeTanServices, ...referenceWomenFacialServices, ...referenceWomenManicureServices, ...referenceWomenThreadingServices, ...referenceWomenHairSpaServices];

export const referenceWomenHairTreatmentServices = suppliedServices("Women", "Hair Treatment", [
  ["Anti Dandruff", 45, 1999],
  ["Hair Fall Treatment", 45, 2499],
  ["Keratin (Accord to Length)", 360, 3999],
  ["Smoothing (Accord to Length)", 360, 3999],
  ["Botox (Accord to Length)", 360, 4999],
  ["Nano Plastia (accord to length)", 360, 7999],
]);
export const referenceWomenPedicureServices = suppliedServices("Women", "Pedicure", [
  ["Normal Pedicure", 45, 599], ["Advance Pedicure", 60, 999], ["Crystal Pedicure", 60, 1299],
]);
export const referenceWomenOilMassageServices = suppliedServices("Women", "Oil Massage", [
  ["Cool Oil with Head Wash", 30, 449],
  ["Almond Oil with Head Wash", 25, 499],
  ["With Steam", 25, 599],
  ["Coconut Oil With Head Wash", 30, 349],
  ["Almond /Navratna Oil / Cool / Coconut", 30, 399],
]);
export const referenceWomenHairColoringServices = suppliedServices("Women", "Hair Coloring", [
  ["L'Oreal (Root Touchup)", 30, 1499],
  ["Matrix (Root Touchup)", 30, 1299],
  ["Streax (Root Touchup", 30, 999],
  ["Gel (Root Touchup)", 30, 599],
  ["L'Oreal (Global)", 30, 2499],
  ["Matrix (Global)", 30, 1999],
  ["Streax (Global)", 30, 1799],
  ["Streak (per streak)", 20, 349],
  ["Full Highlights (18 streak)", 30, 2999],
]);
export const referenceWomenMakeUpServices = suppliedServices("Women", "Make-Up", [
  ["Bridal Makeover (Indoor)", 150, 9999],
  ["Bridal Makeover (Outdoor)", 240, 14999],
  ["Engagement", 120, 4999],
  ["Party Makeup", 60, 2499],
]);
// The earlier five-screenshot styling batch excludes Grooming, supplied later.
export const referenceWomenStylingServices = [...referenceWomenHairTreatmentServices, ...referenceWomenPedicureServices, ...referenceWomenOilMassageServices, ...referenceWomenHairColoringServices, ...referenceWomenMakeUpServices];

export const referenceWomenGroomingServices = suppliedServices("Women", "Grooming", [
  ["Basic Hair Cut (U, V, Straight)", 30, 499],
  ["Advance Haircut (Layer,Multi-Layer,Feather,Step,Split)", 60, 799],
  ["Creative Haircut (Long layer & Butterfly)", 60, 999],
  ["Head Wash", 15, 199],
  ["Head Wash with conditioner", 15, 249],
]);

export function mergeReferenceServices(existing: InventoryItem[], references: Omit<InventoryItem, "id">[] = [...referenceWomenComboServices, ...referenceWomenCombosServices, ...referenceMenKidsGeneralServices, ...referenceMenCareServices, ...referenceWomenCareServices, ...referenceWomenStylingServices, ...referenceWomenGroomingServices]) {
  let id = existing.reduce((max, service) => Math.max(max, service.id), 0) + 1;
  const key = (service: Pick<InventoryItem, "audience" | "name" | "category">) => `${service.audience ?? "General"}|${service.category.trim().toLowerCase()}|${service.name.trim().toLowerCase()}`;
  const added = references.filter(service => !existing.some(record => key(record) === key(service))).map(service => ({ ...service, id: id++ }));
  return { services: [...existing, ...added], added: added.length };
}

// The latest explicit Men Hair Coloring list supersedes the initial, assumed
// audience assignment above. The import audit retains the old catalogue rows.
// Retain matching IDs and all unrelated records; never reuse a removed ID.
export function reconcileMenCareServices(existing: InventoryItem[]) {
  const key = (service: Pick<InventoryItem, "audience" | "name" | "category">) => `${service.audience ?? "General"}|${service.category.trim().toLowerCase()}|${service.name.trim().toLowerCase()}`;
  const references = new Map(referenceMenCareServices.map(service => [key(service), service]));
  const existingByKey = new Map(existing.map(service => [key(service), service]));
  const removed = existing.filter(service => service.audience === "Men" && service.category === "Hair Coloring" && !references.has(key(service))).length;
  const retained = existing.filter(service => !references.has(key(service)) && !(service.audience === "Men" && service.category === "Hair Coloring"));
  let id = existing.reduce((max, service) => Math.max(max, service.id), 0) + 1, added = 0, updated = 0;
  const supplied = referenceMenCareServices.map(reference => {
    const previous = existingByKey.get(key(reference));
    if (!previous) { added++; return { ...reference, id: id++ }; }
    const record = { ...previous, name: reference.name, category: reference.category, audience: reference.audience, duration: reference.duration, price: reference.price };
    if (JSON.stringify(record) !== JSON.stringify(previous)) updated++;
    return record;
  });
  return { services: [...retained, ...supplied], added, updated, removed };
}

/** Only the nine audience/category groups explicitly requested on 22 Dec.
 * Do not import the other reference categories' services as a side effect. */
export const decemberRequestedServices = [
  ...referenceWomenComboServices, ...referenceWomenCombosServices,
  ...referenceMenKidsGeneralServices, ...referenceMenDeTanServices,
];

/** Follow-up list: only the 105 rows explicitly provided across 14 care groups.
 * Women Pedicure was mentioned without rows, so it must remain untouched. */
export const decemberCareRequestedServices = [
  ...referenceMenCareServices.filter(row => row.category !== "De-Tan"),
  ...referenceWomenCareServices, ...referenceWomenHairTreatmentServices,
];

/** Final five Women groups now supplied explicitly; do not re-import care rows. */
export const decemberWomenFinishServices = [
  ...referenceWomenPedicureServices, ...referenceWomenOilMassageServices,
  ...referenceWomenHairColoringServices, ...referenceWomenGroomingServices,
  ...referenceWomenMakeUpServices,
];

/** Reserve service references even when their catalogue records were removed. */
export function referencedServiceIds(value: unknown): number[] {
  const ids = new Set<number>(), pending: unknown[] = [value];
  const add = (id: unknown) => { if (typeof id === "number" && Number.isSafeInteger(id) && id > 0) ids.add(id); };
  while (pending.length) {
    const entry = pending.pop();
    if (Array.isArray(entry)) { pending.push(...entry); continue; }
    if (!entry || typeof entry !== "object") continue;
    for (const [key, item] of Object.entries(entry)) {
      if (key === "serviceId") add(item);
      if (key === "serviceIds" && Array.isArray(item)) item.forEach(add);
      if (key === "id" && typeof item === "string" && /^service-\d+$/.test(item)) add(Number(item.slice(8)));
      if (item && typeof item === "object") pending.push(item);
    }
  }
  return [...ids];
}

/** Explicit owner-requested reconciliation. Keep IDs, metadata, unrelated rows
 * and every historical snapshot; never guess which duplicate should be edited. */
export function reconcileDecemberRequestedServices(existing: InventoryItem[], reservedIds: readonly number[] = [], references: Omit<InventoryItem, "id">[] = decemberRequestedServices) {
  const key = (row: Pick<InventoryItem, "audience" | "category" | "name">) => `${row.audience ?? "General"}|${row.category.trim().toLowerCase()}|${row.name.trim().toLowerCase()}`;
  let id = Math.max(0, ...existing.map(row => row.id), ...reservedIds) + 1, added = 0, updated = 0;
  const services = [...existing];
  for (const reference of references) {
    const alias = reference.audience === "Men" && reference.category === "Combo" && reference.name.startsWith("Combo 7:") ? key({ ...reference, name: reference.name.replace("Facial Papaya", "Facial Pappaya") }) : null;
    const matches = services.flatMap((row, index) => key(row) === key(reference) || alias !== null && key(row) === alias ? [index] : []);
    if (matches.length > 1) throw new Error(`Multiple existing services match ${reference.name}. Resolve the duplicate before importing.`);
    if (!matches.length) { services.push({ ...reference, id: id++ }); added++; continue; }
    const index = matches[0], previous = services[index];
    if (previous.name !== reference.name || previous.category !== reference.category || previous.audience !== reference.audience || previous.price !== reference.price || previous.duration !== reference.duration) {
      services[index] = { ...previous, name: reference.name, category: reference.category, audience: reference.audience, price: reference.price, duration: reference.duration }; updated++;
    }
  }
  return { services, added, updated, removed: 0 };
}
