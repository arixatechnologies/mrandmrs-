import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeReferenceServices, reconcileMenCareServices, referenceServiceCategories, referenceWomenComboServices, referenceWomenCombosServices, referenceMenKidsGeneralServices, referenceMenCareServices, referenceMenHairColoringServices, referenceWomenCareServices, referenceWomenStylingServices, referenceWomenGroomingServices, screenshotHairColoringServices, serviceCategoriesForItems, serviceCategoryKey } from "./service-categories";
import { validateCollection } from "./workspace-data";
import { importCatalogue } from "./management-records";
import { createTransaction } from "./transactions";
import { validateSnapshot } from "./workspace-snapshot";
import { decemberRequestedServices, decemberCareRequestedServices, decemberWomenFinishServices, reconcileDecemberRequestedServices, referencedServiceIds } from "./service-categories";

test("all 28 supplied audience/category pairs stay distinct, including empty categories", () => {
  assert.equal(referenceServiceCategories.length, 28);
  assert.equal(new Set(referenceServiceCategories.map(serviceCategoryKey)).size, 28);
  assert.equal(referenceServiceCategories.filter(category => category.name === "Combo").length, 2);
  assert.equal(referenceServiceCategories.filter(category => category.name === "Grooming").length, 3);
  assert.equal(serviceCategoriesForItems(referenceServiceCategories, []).length, 28);
  validateCollection("serviceCategories", referenceServiceCategories);
  assert.throws(() => validateCollection("serviceCategories", [...referenceServiceCategories, { ...referenceServiceCategories[0], id: 29 }]), /already exists/);
});
test("the nine supplied Hair Coloring rows preserve exact names, prices and durations", () => {
  assert.equal(screenshotHairColoringServices.length, 9);
  assert.deepEqual(screenshotHairColoringServices.map(service => service.price), [1499, 1299, 999, 599, 2499, 1999, 1799, 349, 2999]);
  assert.deepEqual(screenshotHairColoringServices.map(service => service.duration), [30, 30, 30, 30, 30, 30, 30, 20, 30]);
  const first = mergeReferenceServices([]); assert.equal(first.added, 199);
  validateCollection("services", first.services);
  assert.equal(mergeReferenceServices(first.services).added, 0);
  const edited = first.services.map(service => ({ ...service, price: service.price + 5 }));
  assert.deepEqual(mergeReferenceServices(edited).services, edited, "Repeated imports do not overwrite edited prices");
});
test("the nine Women Combo services append safely with exact supplied values", () => {
  assert.equal(referenceWomenComboServices.length, 9);
  assert.deepEqual(referenceWomenComboServices.map(service => service.duration), [45, 45, 60, 60, 60, 120, 120, 165, 180]);
  assert.deepEqual(referenceWomenComboServices.map(service => service.price), [580, 680, 760, 880, 1080, 1280, 1580, 1880, 2080]);
  assert.ok(referenceWomenComboServices.every((service, index) => service.name.startsWith(`Combo ${index + 1}:`) && service.audience === "Women" && service.category === "Combo"));
  const existing = screenshotHairColoringServices.map((service, index) => ({ ...service, id: index + 1, price: service.price + 10 }));
  const merged = mergeReferenceServices(existing, referenceWomenComboServices);
  assert.equal(merged.added, 9);
  assert.deepEqual(merged.services.slice(0, 9), existing, "Existing IDs and edited prices remain unchanged");
  assert.deepEqual(merged.services.slice(9).map(({ id, ...service }) => { assert.ok(id > 9); return service; }), referenceWomenComboServices);
  validateCollection("services", merged.services);
  assert.equal(mergeReferenceServices(merged.services, referenceWomenComboServices).added, 0, "Repeated imports cannot create duplicates");
  const edited = merged.services.map(service => ({ ...service, price: service.price + 20 }));
  assert.deepEqual(mergeReferenceServices(edited, referenceWomenComboServices).services, edited);
});
test("Women Combos preserves all nine supplied rows and stays separate from Women Combo", () => {
  assert.equal(referenceWomenCombosServices.length, 9);
  assert.deepEqual(referenceWomenCombosServices.map(service => service.duration), [45, 60, 45, 45, 45, 105, 75, 60, 105]);
  assert.deepEqual(referenceWomenCombosServices.map(service => service.price), [580, 680, 760, 880, 1080, 1280, 1580, 1880, 2080]);
  assert.deepEqual(referenceWomenCombosServices.map(service => service.name), [
    "Combo 1: Eye brow + Upper lip + Full face wax + Hair wash with conditioner",
    "Combo 2: Eye brow + Side lox + Basic haircut (U / V) + Hairwash",
    "Combo 3: Eye brow + Side lox + Upper lip + Basic D-tan + Hairwash with conditioner",
    "Combo 4: Eye brow + Upper lip + Head massage + Scrub with steam + Hairwash",
    "Combo 5: Eye brow + Upper lip + Under arm wax + Oil massage with hair wash + Basic Dtan",
    "Combo 6: Eye brow + Upper lip + Basic pedicure + Basic facial + Under arms wax",
    "Combo 7: Eye brow + Upper lip + Under arm wax + Scrub with steam + Basic D tan + Head wash",
    "Combo 8: Eye brow + Upper lip + Haircut (Streight) + Hair SPA + Basic facial",
    "Combo 9: Eye brow + Upper lip + Basic pedicure + Basic Menicure + Basic facial + Half legs wax",
  ]);
  assert.ok(referenceWomenCombosServices.every(service => service.audience === "Women" && service.category === "Combos"));
  const existing = mergeReferenceServices([], [...screenshotHairColoringServices, ...referenceWomenComboServices]).services;
  const merged = mergeReferenceServices(existing, referenceWomenCombosServices);
  assert.equal(merged.added, 9); assert.equal(merged.services.length, 27);
  assert.deepEqual(merged.services.slice(0, 18), existing);
  validateCollection("services", merged.services);
  assert.equal(new Set(merged.services.map(service => service.id)).size, 27);
  assert.equal(mergeReferenceServices(merged.services, referenceWomenCombosServices).added, 0);
  const edited = merged.services.map(service => ({ ...service, price: service.price + 5 }));
  assert.deepEqual(mergeReferenceServices(edited, referenceWomenCombosServices).services, edited);
  assert.notEqual(serviceCategoryKey({ audience: "Women", name: "Combo" }), serviceCategoryKey({ audience: "Women", name: "Combos" }));
  // Targeted additions must not bring back older services a user has removed.
  assert.equal(mergeReferenceServices([], referenceWomenCombosServices).services.length, 9);
});
test("service CSV preserves audiences and legacy unassigned categories remain visible", () => {
  const records = importCatalogue("services", [["name", "category", "audience", "duration", "price"], ["Cut", "Grooming", "Women", "30", "100"], ["Cut", "Grooming", "Men", "20", "80"]], []);
  assert.equal(records[0].audience, "Women"); assert.equal(records[1].audience, "Men");
  assert.notEqual(serviceCategoryKey({ name: records[0].category, audience: records[0].audience }), serviceCategoryKey({ name: records[1].category, audience: records[1].audience }));
  const categories = serviceCategoriesForItems(referenceServiceCategories, [{ id: 1, name: "Old service", category: "Custom", price: 1, duration: 10 }]);
  assert.equal(categories.at(-1)?.audience, "General"); assert.equal(categories.at(-1)?.name, "Custom");
  assert.throws(() => importCatalogue("services", [["name", "price", "audience"], ["Bad", "10", "Other"]], []));
});

test("December request contains exactly 68 rows in the nine specified groups, including the full Women Combo screenshot", () => {
  assert.equal(decemberRequestedServices.length, 68);
  const groups = new Map<string, number>();
  for (const row of decemberRequestedServices) groups.set(`${row.audience}|${row.category}`, (groups.get(`${row.audience}|${row.category}`) ?? 0) + 1);
  assert.deepEqual([...groups], [["Women|Combo",9],["Women|Combos",9],["Men|Combo",8],["Kids|Grooming",2],["General|Additional Services",16],["General|Gun shot",2],["Men|Hair Treatment",6],["Men|Grooming",6],["Men|De-Tan",10]]);
  assert.deepEqual(referenceWomenComboServices.map(row => [row.name,row.duration,row.price]), [
    ["Combo 1: Eye brow + Forehead + Oil massage + Hairwash with conditioner",45,580],
    ["Combo 2: Eyebrow + Forehead + Basic D-tan + Underarms wax",45,680],
    ["Combo 3: Eyebrow + Upper lip + Forehead + Scrub with steam + Underarms wax + Hairwash",60,760],
    ["Combo 4: Eye brow+ Upper lip + Basic D-tan + Basic clean up",60,880],
    ["Combo 5: Eye brow + Upper lip + Full face threading + Half legs wax + Hairwash",60,1080],
    ["Combo 6: Eye brow + Upper lip + Basic manicure + Pappaya Facial",120,1280],
    ["Combo 7: Eye brows + Upper lip + Half legs wax + Basic Facials + Hairwash with conditioner + Under arms wax",120,1580],
    ["Combo 8: Eye brow + Upper lip + Chin wax + Scrub + Basic Pedicure + Basic Manicure + Gel color",165,1880],
    ["Combo 9: Eye brow + Fore head + Upperlip wax + Chin wax + Adv haircut + Pappaya facial + Full arms wax",180,2080],
  ]);
  const result = reconcileDecemberRequestedServices([]);
  assert.equal(result.added,68); assert.equal(result.updated,0); assert.equal(result.removed,0);
  validateCollection("services",result.services);
  assert.equal(new Set(result.services.map(row=>row.id)).size,68);
});

test("follow-up care request contains only the 105 supplied rows in 14 groups, never the unfinished Women Pedicure list", () => {
  const counts = new Map<string, number>();
  for (const row of decemberCareRequestedServices) counts.set(`${row.audience}|${row.category}`, (counts.get(`${row.audience}|${row.category}`) ?? 0) + 1);
  assert.equal(decemberCareRequestedServices.length, 105);
  assert.deepEqual([...counts], [["Men|Beard Coloring",7],["Men|Hair Coloring",9],["Men|Oil Massage",5],["Men|Hair SPA",3],["Men|Pedicure",3],["Men|Manicure",3],["Men|Facial",13],["Women|Waxing",17],["Women|De-Tan",14],["Women|Facial",13],["Women|Manicure",3],["Women|Threading",6],["Women|Hair SPA",3],["Women|Hair Treatment",6]]);
  assert.equal(new Set(decemberCareRequestedServices.map(row=>`${row.audience}|${row.category}|${row.name}`)).size,105);
  validateCollection("services",reconcileDecemberRequestedServices([],[],decemberCareRequestedServices).services);
});

test("follow-up care reconciliation preserves earlier services, missing Women Pedicure and same-name Men/Women variants", () => {
  const earlier=reconcileDecemberRequestedServices([]).services;
  const existing=[...earlier,{id:201,audience:"Women" as const,category:"Pedicure",name:"Owner pedicure",duration:40,price:555},{id:202,audience:"Men" as const,category:"Manicure",name:"Normal Manicure",duration:10,price:1,taxRate:18,notes:"Keep metadata"}];
  const original=structuredClone(existing),result=reconcileDecemberRequestedServices(existing,[900],decemberCareRequestedServices);
  assert.deepEqual(existing,original);assert.equal(result.added,104);assert.equal(result.updated,1);assert.equal(result.removed,0);
  for(const row of existing.filter(row=>row.id!==202))assert.deepEqual(result.services.find(entry=>entry.id===row.id),row);
  assert.deepEqual(result.services.find(row=>row.id===202),{...existing.at(-1),duration:60,price:499});
  assert.ok(result.services.slice(existing.length).every(row=>row.id>900));
  const pair=result.services.filter(row=>row.category==="Manicure"&&row.name==="Normal Manicure");
  assert.deepEqual(pair.map(row=>[row.audience,row.duration,row.price]),[["Men",60,499],["Women",45,499]]);
  const repeated=reconcileDecemberRequestedServices(result.services,[900],decemberCareRequestedServices);
  assert.deepEqual(repeated,{...result,added:0,updated:0});
  assert.throws(()=>reconcileDecemberRequestedServices([...existing,{...existing.at(-1)!,id:203}],[],decemberCareRequestedServices),/Multiple existing/);
});

test("final Women list imports exactly 26 services in five categories without touching the earlier 173 rows", () => {
  const groups=new Map<string,number>();
  for(const row of decemberWomenFinishServices)groups.set(`${row.audience}|${row.category}`,(groups.get(`${row.audience}|${row.category}`)??0)+1);
  assert.deepEqual([...groups],[["Women|Pedicure",3],["Women|Oil Massage",5],["Women|Hair Coloring",9],["Women|Grooming",5],["Women|Make-Up",4]]);
  assert.equal(decemberWomenFinishServices.length,26);
  const previous=reconcileDecemberRequestedServices(reconcileDecemberRequestedServices([]).services,[],decemberCareRequestedServices).services;
  const before=structuredClone(previous),result=reconcileDecemberRequestedServices(previous,[900],decemberWomenFinishServices);
  assert.equal(previous.length,173);assert.deepEqual(previous,before);assert.equal(result.added,26);assert.equal(result.updated,0);assert.equal(result.removed,0);assert.equal(result.services.length,199);
  assert.deepEqual(result.services.slice(0,173),previous);
  assert.deepEqual(result.services.slice(173).map(({id,...row})=>{assert.ok(id>900);return row;}),decemberWomenFinishServices);
  assert.equal(new Set(result.services.map(row=>row.id)).size,199);
  validateCollection("services",result.services);
  const repeat=reconcileDecemberRequestedServices(result.services,[900],decemberWomenFinishServices);
  assert.deepEqual(repeat,{...result,added:0});
  const variants=result.services.filter(row=>row.name==="Head Wash");
  assert.ok(variants.some(row=>row.audience==="Women"&&row.duration===15&&row.price===199));
});

test("requested import is repeat-safe, corrects only supplied fields and retains IDs, metadata, other services and old Papaya alias", () => {
  const existing = [
    { ...referenceWomenComboServices[0], id: 20, price: 1, duration: 5, taxRate: 18, hsnCode: "9987", notes: "Keep owner metadata" },
    { id: 40, name: "Combo 7: Haircut+Trimming+Facial Pappaya+Streax Color+Head Wash+Basic Mnicure", audience: "Men" as const, category: "Combo", price: 100, duration: 30 },
    { id: 50, name: "Owner custom service", audience: "Women" as const, category: "Custom", price: 99, duration: 15 },
  ];
  const before=structuredClone(existing),result=reconcileDecemberRequestedServices(existing,[500]);
  assert.deepEqual(existing,before);assert.equal(result.added,66);assert.equal(result.updated,2);assert.equal(result.removed,0);
  assert.equal(result.services.find(row=>row.id===20)?.price,580);assert.equal(result.services.find(row=>row.id===20)?.taxRate,18);assert.equal(result.services.find(row=>row.id===20)?.hsnCode,"9987");
  assert.equal(result.services.find(row=>row.id===40)?.name,"Combo 7: Haircut+Trimming+Facial Papaya+Streax Color+Head Wash+Basic Mnicure");assert.deepEqual(result.services.find(row=>row.id===50),existing[2]);
  assert.ok(result.services.slice(3).every(row=>row.id>500));
  const repeat=reconcileDecemberRequestedServices(result.services,[500]);assert.equal(repeat.added,0);assert.equal(repeat.updated,0);assert.deepEqual(repeat.services,result.services);
  assert.throws(()=>reconcileDecemberRequestedServices([{...existing[0],id:1},{...existing[0],id:2}]),/Multiple existing/);
});

test("new service IDs cannot reuse invoice, draft, appointment, consumption or marketing references, and historical bills stay unchanged", () => {
  const reserved=referencedServiceIds({transactions:[{lines:[{id:"service-501"}]}],drafts:[{lines:[{id:"service-502"}]}],appointments:[{serviceId:503,items:[{serviceId:504}]}],consumption:[{serviceId:505}],rules:[{serviceIds:[506,0,-1]}],other:{id:"package-9999"}});
  assert.deepEqual(reserved.sort((a,b)=>a-b),[501,502,503,504,505,506]);
  const line={id:"service-501",name:"Historical service",price:100,original:100,category:"Grooming",duration:"30 mins",quantity:1};
  const invoice=createTransaction({idempotencyKey:"december-history",route:"/catalogue/services",checkoutType:"service",customer:null,lines:[line],discount:0,tips:0,charges:0,note:"",subtotal:100,tax:0,total:100,paid:100,method:"Cash"},1);
  const previous={"arixa-data:services":[],"arixa-checkout-transactions":[invoice],"arixa-checkout-drafts":[{id:"old-draft",lines:[line]}]},historical=JSON.stringify(previous);
  const next={...previous,"arixa-data:services":reconcileDecemberRequestedServices([],referencedServiceIds(previous)).services};
  assert.ok(next["arixa-data:services"].every(row=>row.id>501));validateSnapshot(next,previous);assert.equal(JSON.stringify(previous),historical);assert.deepEqual(next["arixa-checkout-transactions"],previous["arixa-checkout-transactions"]);
});

test("Men, Kids and General batch exactly preserves all 40 screenshot/table rows", () => {
  const expected: [string, string, [string, number, number][]][] = [
    ["Men", "Combo", [
      ["Combo 1: Haircut+Trimming+De-Tan+Head Wash", 45, 570],
      ["Combo 2: Haircut+Trimming+Scrub+Face Pack+Head Wash", 60, 770],
      ["Combo 3: Haircut+Trimming+D-tan+Gel Colour+Head Wash", 60, 870],
      ["Combo 4: Haircut+Trimming+Head massage+Facial (Pappaya)+Head Wash", 120, 1070],
      ["Combo 5: Haircut+Trimming+Basic Facial+Basic Pedicure+Head Wash", 90, 1270],
      ["Combo 6: Haircut+Trimming+Basic Pedicure+Basic Manicure+D-tan+Head Wash", 120, 1570],
      ["Combo 7: Haircut+Trimming+Facial Papaya+Streax Color+Head Wash+Basic Mnicure", 135, 1770],
      ["Combo 8: Haircut+Trimming+Fruit Facial+Gel Colour+Head Wash+Basic Pedicure", 135, 2070],
    ]],
    ["Kids", "Grooming", [["Child Hair Cut", 30, 149], ["Baby Hair Cut", 45, 249]]],
    ["General", "Additional Services", [
      ["Men Normal Hair Straightening", 20, 499], ["Women Normal Hair Straightening", 60, 999],
      ["Under Arms", 5, 69], ["Men Normal Hair Dressing", 10, 99], ["Women Hairstyling", 60, 1199],
      ["Saree Dropping", 30, 999], ["Basic Women Hairstyling", 45, 499], ["Face Oil Massage", 20, 299],
      ["Foot Massage", 20, 399], ["Vots per single", 45, 199], ["saree pre pleating", 20, 599],
      ["Massage chair 10", 10, 199], ["Massage chair 20", 20, 399], ["Massage chair 30", 30, 599],
      ["Leg massage", 15, 149], ["Tattoo per inch", 60, 499],
    ]],
    ["General", "Gun shot", [["Normal Gun Shot", 5, 399], ["Studex Gun Shot", 10, 599]]],
    ["Men", "Hair Treatment", [["Anti Dandruff", 120, 1499], ["Hair Fall Treatment", 120, 1999], ["Keratin", 180, 2599], ["Smoothing", 180, 2999], ["Botox", 180, 3499], ["Nano Plastia", 180, 4499]]],
    ["Men", "Grooming", [["Stylish / Normal Hair Cut", 30, 199], ["Shaving / Trimming", 15, 99], ["Under Arms", 15, 69], ["Hair Wash", 10, 99], ["Hair Wash with conditioner", 15, 149], ["Normal Face Wash", 45, 69]]],
  ];
  assert.deepEqual(referenceMenKidsGeneralServices, expected.flatMap(([audience, category, rows]) => rows.map(([name, duration, price]) => ({ name, duration, price, category, audience, taxRate: 0 }))));
  assert.equal(referenceMenKidsGeneralServices.length, 40);
  const existing = mergeReferenceServices([], [...screenshotHairColoringServices, ...referenceWomenComboServices, ...referenceWomenCombosServices]).services;
  const merged = mergeReferenceServices(existing, referenceMenKidsGeneralServices);
  assert.equal(merged.added, 40); assert.equal(merged.services.length, 67);
  assert.deepEqual(merged.services.slice(0, existing.length), existing);
  assert.equal(new Set(merged.services.map(service => service.id)).size, 67);
  validateCollection("services", merged.services);
  assert.deepEqual(merged.services.filter(service => service.name === "Under Arms").map(service => [service.audience, service.category, service.duration, service.price]), [["General", "Additional Services", 5, 69], ["Men", "Grooming", 15, 69]]);
  assert.equal(mergeReferenceServices(merged.services, referenceMenKidsGeneralServices).added, 0);
  const edited = merged.services.map(service => ({ ...service, price: service.price + 5 }));
  assert.deepEqual(mergeReferenceServices(edited, referenceMenKidsGeneralServices).services, edited);
  assert.equal(mergeReferenceServices([], referenceMenKidsGeneralServices).services.length, 40, "Targeted batch does not restore unrelated deleted services");
});

test("Men care batch matches all 53 supplied names, durations, prices and eight categories", () => {
  const expected: [string, [string, number, number][]][] = [
    ["De-Tan", [
      ["Face (Normal Tan)", 30, 299], ["Face & Neck (Normal Tan)", 30, 399], ["Full Hands (Normal Tan)", 30, 599],
      ["Face (O3+ Tan)", 30, 499], ["Face & Neck (O3+ Tan)", 30, 599], ["Half Hand (O3+ Tan)", 30, 899],
      ["Beard D-tan", 25, 399], ["Beard Full Hands De-Tan", 30, 1199], ["Beard De-Tan with Neck", 30, 499], ["Help Hands (Normal Tan)", 25, 399],
    ]],
    ["Beard Coloring", [["Gel", 15, 149], ["Streax", 15, 199], ["Matrix", 15, 199], ["Loreal", 15, 249], ["Inova", 15, 299], ["Beardo Colour for Beard", 15, 149], ["Mustache color", 5, 99]]],
    ["Hair Coloring", [
      ["Matrix (Natural Black)", 30, 599], ["Streax (Natural Black)", 30, 499], ["Gel (Natural Black)", 20, 399],
      ["Streak (per streak)", 20, 199], ["Full Highlights (10 streak)", 30, 1999], ["Beardo Colour for Hair", 30, 349],
      ["Loreal majirel", 45, 699], ["Loreal invoa", 45, 799], ["Revlon top speed black", 25, 399],
    ]],
    ["Oil Massage", [["Cool Oil with Head Wash", 20, 249], ["Almond Oil with Head Wash", 20, 249], ["with Steam", 25, 349], ["Oil Massage", 15, 149], ["Almond / Navratna/Premium Oil", 20, 199]]],
    ["Hair SPA", [["L'Oreal", 60, 1199], ["Matrix", 60, 999], ["Godrej", 60, 799]]],
    ["Pedicure", [["Normal pedicure", 60, 599], ["Advance Pedicure", 60, 999], ["Crystal Pedicure", 60, 1299]]],
    ["Manicure", [["Normal Manicure", 60, 499], ["Advance Manicure", 60, 899], ["Crystal Manicure", 60, 1199]]],
    ["Facial", [
      ["Face Scrub", 25, 299], ["Face Massage", 30, 299], ["Papaya Facial", 60, 799], ["Fruit Facial", 60, 1199],
      ["Gold Facial", 60, 1399], ["Diamond Facial", 60, 1499], ["VLCC Facial", 60, 1599], ["Lotus Facial", 60, 1699],
      ["O3+ Bridal Facial", 60, 1999], ["Special Hydra Facial", 60, 3999], ["Wine Facial", 60, 899], ["Face Scrub with Steam", 45, 399], ["Silver Facial", 60, 1299],
    ]],
  ];
  assert.deepEqual(referenceMenCareServices, expected.flatMap(([category, rows]) => rows.map(([name, duration, price]) => ({ name, duration, price, category, audience: "Men", taxRate: 0 }))));
  assert.equal(referenceMenCareServices.length, 53);
  assert.equal(new Set(referenceMenCareServices.map(row => `${row.category}|${row.name}`)).size, 53);
  validateCollection("services", reconcileMenCareServices([]).services);
});

test("latest Men Hair Coloring list supersedes only the old assumption and is repeat-safe", () => {
  const existing = mergeReferenceServices([], [...screenshotHairColoringServices, ...referenceWomenComboServices, ...referenceWomenCombosServices, ...referenceMenKidsGeneralServices]).services;
  const result = reconcileMenCareServices(existing);
  assert.equal(result.added, 52); assert.equal(result.updated, 1); assert.equal(result.removed, 8);
  assert.equal(result.services.length, 111);
  const oldStreak = existing.find(row => row.audience === "Men" && row.category === "Hair Coloring" && row.name === "Streak (per streak)")!;
  const newStreak = result.services.find(row => row.id === oldStreak.id)!;
  assert.equal(oldStreak.price, 349); assert.equal(newStreak.price, 199);
  assert.deepEqual(result.services.filter(row => row.category === "Hair Coloring" && row.audience === "Men").map(({ id, ...row }) => { assert.ok(id > 0); return row; }), referenceMenHairColoringServices);
  for (const old of existing.filter(row => !(row.audience === "Men" && row.category === "Hair Coloring"))) assert.deepEqual(result.services.find(row => row.id === old.id), old);
  assert.ok(result.services.filter(row => !existing.some(old => old.id === row.id)).every(row => row.id > Math.max(...existing.map(old => old.id))), "Removed IDs are never reused");
  assert.equal(new Set(result.services.map(row => row.id)).size, result.services.length);
  validateCollection("services", result.services);
  const repeat = reconcileMenCareServices(result.services);
  assert.equal(repeat.added, 0); assert.equal(repeat.updated, 0); assert.equal(repeat.removed, 0); assert.deepEqual(repeat.services, result.services);
  assert.ok(!mergeReferenceServices([]).services.some(row => row.audience === "Men" && row.name === "L'Oreal (Root Touchup)"), "All-reference import cannot restore the superseded Men rows");
});

test("Men care catalogue correction leaves old invoice prices and drafts unchanged", () => {
  const services = mergeReferenceServices([], screenshotHairColoringServices).services;
  const line = { id: "service-8", name: "Streak (per streak)", category: "Hair Coloring", price: 349, original: 349, duration: "20 mins", quantity: 1, taxRate: 0 };
  const invoice = createTransaction({ idempotencyKey: "old-streak", route: "/catalogue/services", checkoutType: "service", customer: null, lines: [line], discount: 0, tips: 0, charges: 0, note: "", subtotal: 349, tax: 0, total: 349, paid: 349, method: "Cash" }, 1);
  const before = { "arixa-data:services": services, "arixa-checkout-transactions": [invoice], "arixa-checkout-drafts": [{ id: "old-draft", lines: [line] }] };
  const after = { ...before, "arixa-data:services": reconcileMenCareServices(services).services };
  validateSnapshot(after, before);
  assert.equal(after["arixa-checkout-transactions"][0].lines[0].price, 349);
  assert.equal(after["arixa-checkout-drafts"][0].lines[0].price, 349);
});

test("Women care preserves all 56 supplied names, prices, durations and six categories", () => {
  const expected: [string, [string, number, number][]][] = [
    ["Waxing", [
      ["Full Arms (Normal Wax)", 30, 499], ["Half Legs (Normal Wax)", 30, 599], ["Full Legs (Normal Wax)", 30, 999],
      ["Under Arms (Normal Wax)", 15, 149], ["Full Face (Normal Wax)", 30, 299], ["Full Body (Normal Wax)", 60, 1999],
      ["Chin (Normal Wax)", 15, 49], ["Upper Lip (Normal Wax)", 15, 49], ["Full Arms (Rica Wax)", 30, 599],
      ["Half Legs (Rica Wax)", 30, 699], ["Full Legs (Rica Wax)", 30, 999], ["Under Arms (Rica Wax)", 15, 199],
      ["Full Face (Rica Wax)", 30, 499], ["Full Body (Rica Wax)", 60, 2999], ["Chin (Rica Wax)", 15, 99],
      ["Upper Lip (Rica Wax)", 15, 99], ["Neck wax", 45, 299],
    ]],
    ["De-Tan", [
      ["Face (Normal Tan)", 30, 399], ["Face & Neck (Normal Tan)", 30, 499], ["Full Hand (Normal Tan)", 30, 699],
      ["Under Arms (Normal Tan)", 15, 199], ["Half Legs (Normal Tan)", 30, 499], ["Full Body (Normal Tan)", 60, 1499],
      ["Face (O3+ Tan)", 30, 599], ["Face & Neck (O3+ Tan)", 30, 699], ["Full Hand (O3+ Tan)", 30, 999],
      ["Under Arms (O3+ Tan)", 20, 499], ["Half Legs (O3+ Tan)", 30, 999], ["Full Body (O3+ Tan)", 60, 1999],
      ["Beard D-tan", 25, 499], ["Beard D-tan with neck", 30, 599],
    ]],
    ["Facial", [
      ["Cleanup", 25, 499], ["Fruit Facial", 60, 1199], ["Papaya Facial", 60, 899], ["Silver Facial", 60, 1299],
      ["Gold Facial", 60, 1399], ["Diamond Facial", 60, 1499], ["VLCC Facial", 60, 1599], ["Lotus Facial", 60, 1699],
      ["O3+ Bridal Facial", 60, 1999], ["Special Hydra Facial", 45, 3999], ["Wine Facial", 60, 999],
      ["Face Scrub", 20, 399], ["Face Scrub with Steam", 25, 499],
    ]],
    ["Manicure", [["Normal Manicure", 45, 499], ["Advance Manicure", 45, 899], ["Crystal Manicure", 45, 1199]]],
    ["Threading", [["Eyebrow", 20, 79], ["Upper Lip", 10, 29], ["Chin", 10, 29], ["Forehead", 10, 29], ["Sides Lox", 10, 79], ["Full Face", 15, 249]]],
    ["Hair SPA", [["L'Oreal (According to Length)", 30, 1499], ["Matrix (According to Length)", 30, 1199], ["Godrej (According to Length)", 30, 999]]],
  ];
  assert.deepEqual(referenceWomenCareServices, expected.flatMap(([category, rows]) => rows.map(([name, duration, price]) => ({ name, duration, price, category, audience: "Women", taxRate: 0 }))));
  assert.equal(referenceWomenCareServices.length, 56);
  assert.equal(new Set(referenceWomenCareServices.map(row => `${row.category}|${row.name}`)).size, 56);
  validateCollection("services", mergeReferenceServices([], referenceWomenCareServices).services);
});

test("Women care import preserves earlier services, isolates Men variants and cannot duplicate rows", () => {
  const existing = mergeReferenceServices([], [...referenceWomenComboServices, ...referenceWomenCombosServices, ...referenceMenKidsGeneralServices, ...referenceMenCareServices]).services;
  assert.equal(existing.length, 111);
  const result = mergeReferenceServices(existing, referenceWomenCareServices);
  assert.equal(result.added, 56); assert.equal(result.services.length, 167);
  assert.deepEqual(result.services.slice(0, 111), existing);
  assert.equal(new Set(result.services.map(row => row.id)).size, 167);
  const pair = (category: string, name: string) => result.services.filter(row => row.category === category && row.name === name).map(row => [row.audience, row.duration, row.price]);
  assert.deepEqual(pair("Facial", "Papaya Facial"), [["Men", 60, 799], ["Women", 60, 899]]);
  assert.deepEqual(pair("Facial", "Special Hydra Facial"), [["Men", 60, 3999], ["Women", 45, 3999]]);
  assert.deepEqual(pair("Manicure", "Normal Manicure"), [["Men", 60, 499], ["Women", 45, 499]]);
  assert.deepEqual(pair("De-Tan", "Beard D-tan"), [["Men", 25, 399], ["Women", 25, 499]]);
  assert.equal(mergeReferenceServices(result.services, referenceWomenCareServices).added, 0);
  const edited = result.services.map(row => ({ ...row, price: row.price + 10 }));
  assert.deepEqual(mergeReferenceServices(edited, referenceWomenCareServices).services, edited);
  assert.equal(mergeReferenceServices([], referenceWomenCareServices).services.length, 56, "Targeted batch never restores unrelated removed services");
});

test("Women styling matches the 27 supplied screenshot rows without inventing Grooming data", () => {
  const expected: [string, [string, number, number][]][] = [
    ["Hair Treatment", [
      ["Anti Dandruff", 45, 1999], ["Hair Fall Treatment", 45, 2499],
      ["Keratin (Accord to Length)", 360, 3999], ["Smoothing (Accord to Length)", 360, 3999],
      ["Botox (Accord to Length)", 360, 4999], ["Nano Plastia (accord to length)", 360, 7999],
    ]],
    ["Pedicure", [["Normal Pedicure", 45, 599], ["Advance Pedicure", 60, 999], ["Crystal Pedicure", 60, 1299]]],
    ["Oil Massage", [
      ["Cool Oil with Head Wash", 30, 449], ["Almond Oil with Head Wash", 25, 499], ["With Steam", 25, 599],
      ["Coconut Oil With Head Wash", 30, 349], ["Almond /Navratna Oil / Cool / Coconut", 30, 399],
    ]],
    ["Hair Coloring", [
      ["L'Oreal (Root Touchup)", 30, 1499], ["Matrix (Root Touchup)", 30, 1299], ["Streax (Root Touchup", 30, 999],
      ["Gel (Root Touchup)", 30, 599], ["L'Oreal (Global)", 30, 2499], ["Matrix (Global)", 30, 1999],
      ["Streax (Global)", 30, 1799], ["Streak (per streak)", 20, 349], ["Full Highlights (18 streak)", 30, 2999],
    ]],
    ["Make-Up", [["Bridal Makeover (Indoor)", 150, 9999], ["Bridal Makeover (Outdoor)", 240, 14999], ["Engagement", 120, 4999], ["Party Makeup", 60, 2499]]],
  ];
  assert.deepEqual(referenceWomenStylingServices, expected.flatMap(([category, rows]) => rows.map(([name, duration, price]) => ({ name, duration, price, category, audience: "Women", taxRate: 0 }))));
  assert.equal(referenceWomenStylingServices.length, 27);
  assert.ok(!referenceWomenStylingServices.some(row => row.category === "Grooming"));
  validateCollection("services", mergeReferenceServices([], referenceWomenStylingServices).services);
});

test("Women styling is duplicate-safe and leaves all earlier services and Men variants unchanged", () => {
  const existing = mergeReferenceServices([], [...referenceWomenComboServices, ...referenceWomenCombosServices, ...referenceMenKidsGeneralServices, ...referenceMenCareServices, ...referenceWomenCareServices]).services;
  assert.equal(existing.length, 167);
  const result = mergeReferenceServices(existing, referenceWomenStylingServices);
  assert.equal(result.added, 27); assert.equal(result.services.length, 194);
  assert.deepEqual(result.services.slice(0, 167), existing);
  assert.equal(new Set(result.services.map(row => row.id)).size, 194);
  const pair = (category: string, name: string) => result.services.filter(row => row.category === category && row.name === name).map(row => [row.audience, row.duration, row.price]);
  assert.deepEqual(pair("Hair Coloring", "Streak (per streak)"), [["Men", 20, 199], ["Women", 20, 349]]);
  assert.deepEqual(pair("Hair Treatment", "Anti Dandruff"), [["Men", 120, 1499], ["Women", 45, 1999]]);
  assert.deepEqual(pair("Oil Massage", "Cool Oil with Head Wash"), [["Men", 20, 249], ["Women", 30, 449]]);
  assert.equal(mergeReferenceServices(result.services, referenceWomenStylingServices).added, 0);
  const edited = result.services.map(row => ({ ...row, price: row.price + 10 }));
  assert.deepEqual(mergeReferenceServices(edited, referenceWomenStylingServices).services, edited);
  assert.deepEqual(reconcileMenCareServices(result.services).services.filter(row => row.audience === "Women"), result.services.filter(row => row.audience === "Women"));
  assert.ok(!result.services.some(row => row.audience === "Women" && row.category === "Grooming"), "Missing screenshot must not be filled with guessed services");
});

test("Women Grooming preserves the five exact screenshot rows, earlier records and all 28 categories", () => {
  assert.deepEqual(referenceWomenGroomingServices.map(row => [row.name, row.duration, row.price]), [
    ["Basic Hair Cut (U, V, Straight)", 30, 499],
    ["Advance Haircut (Layer,Multi-Layer,Feather,Step,Split)", 60, 799],
    ["Creative Haircut (Long layer & Butterfly)", 60, 999],
    ["Head Wash", 15, 199],
    ["Head Wash with conditioner", 15, 249],
  ]);
  assert.ok(referenceWomenGroomingServices.every(row => row.audience === "Women" && row.category === "Grooming"));
  const existing = mergeReferenceServices([], [...referenceWomenComboServices, ...referenceWomenCombosServices, ...referenceMenKidsGeneralServices, ...referenceMenCareServices, ...referenceWomenCareServices, ...referenceWomenStylingServices]).services;
  assert.equal(existing.length, 194);
  const result = mergeReferenceServices(existing, referenceWomenGroomingServices);
  assert.equal(result.added, 5); assert.equal(result.services.length, 199);
  assert.deepEqual(result.services.slice(0, existing.length), existing);
  validateCollection("services", result.services);
  assert.equal(new Set(result.services.map(row => row.id)).size, 199);
  assert.equal(mergeReferenceServices(result.services, referenceWomenGroomingServices).added, 0);
  const edited = result.services.map(row => ({ ...row, price: row.price + 10 }));
  assert.deepEqual(mergeReferenceServices(edited, referenceWomenGroomingServices).services, edited);
  assert.deepEqual(new Set(result.services.map(row => serviceCategoryKey({ audience: row.audience, name: row.category }))), new Set(referenceServiceCategories.map(serviceCategoryKey)));
  assert.equal(result.services.filter(row => row.audience === "Men" && row.category === "Grooming").length, 6);
  assert.equal(result.services.filter(row => row.audience === "Kids" && row.category === "Grooming").length, 2);
});
