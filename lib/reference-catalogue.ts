import type { InventoryItem, ManagedPlan } from "./workspace-data";

// Owner-supplied names are intentional, including spelling and capitalization.
const products: [string, number][] = [
  ["Beardo Hair Wax",225],["Round comb",225],["Beardo Ultra Glow",325],
  ["Probio keratin serum",375],["Beardo power glow",350],["Good Vibed De tan",275],
  ["lilium vitamin c serum",400],["Powder Wax",599],["Good Vibes De tan Night Cream",290],
  ["Wellocare Hair Serum",295],["Biolage Smoothing Serum",350],["Streax Canvo Shampoo",550],
  ["Streax Canvo Conditioner",500],["Streax Vitariche Smooth Shine Shampoo",300],
  ["Lorel Glowing Serum",399],["Loreal Glowing Cleanser",329],["Loreal Glowing Cream",349],
  ["Streax D-tan skin mask",1375],["Alps goodness aloevera gel",299],["Beardo Aloe Vera",300],
  ["Streax Canvo Hair Seurm",435],["Streax Vitariche Gloss Hair Serum",340],
  ["Beardo Charcoal Face Wah",325],["Beardo Neeam Face Wash",275],["Gatsby Wax",125],
  ["Streax Vitarichecare Repair Max Masque",330],["Streax Vitarichecare Repair Max Shampoo",300],
  ["Beardo De-Tan Face Wash",300],
];
export const referenceProducts: InventoryItem[] = products.map(([name,price],index)=>({id:index+1,name,price,category:"Products list",stock:"Unlimited",sku:"",supplier:"",taxRate:0}));
const packages: [string,number,number,string,number,number][] = [
  ["Haircut Plus Beard Package",200,218,"1 month",2,2],
  ["Package 1",25000,25985,"3 months",15,3],["Package 1",12200,12235,"6 months",15,3],
  ["Men combo 6",1299,1416,"1 year",4,4],["Women Combo 8",1999,2646,"1 year",4,4],
  ["Women Combo 7",1399,1746,"1 year",4,4],["Women Combo 6",1199,1746,"1 year",4,4],
  ["Women Combo 5",1099,1646,"1 year",4,4],["Women Combo 4",999,1346,"1 year",4,4],
  ["Women Combo 3",699,876,"1 year",4,4],["Women Combo 2",599,726,"1 year",4,4],
  ["Women Combo 1",499,676,"1 year",4,4],["Men Combo 1",499,566,"1 year",4,4],
  ["Men Combo 5",1199,1616,"1 year",4,4],["Men Combo 4",899,1066,"1 year",4,4],
  ["Men Combo 3",799,865,"1 year",5,5],["Men Combo 2",699,815,"1 year",5,5],
];
export const referencePackages: ManagedPlan[] = packages.map(([name,value,originalValue,validity,sessions,services],index)=>({id:index+1,name,value,originalValue,validity,type:"Session",services:`${sessions} sessions • ${services} services`,active:true}));

// Explicit reconciliation, not a load-time migration. Existing matching IDs stay
// stable; new IDs never collide with IDs retained by historical sale snapshots.
export function reconcileReferenceCatalogue<T extends {id:number;name:string}>(current:T[], reference:T[], reserved:number[]=[], key:(record:T)=>string=record=>record.name) {
  let next=Math.max(0,...current.map(record=>record.id),...reserved)+1;
  return reference.map(record=>({...record,id:current.find(old=>key(old)===key(record))?.id??next++}));
}
