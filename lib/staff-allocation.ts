export type StaffAllocation = { staffId:number; staffName:string; percentage:number };
export type StaffAssignment = { staffId?:number; staffName?:string; staffAllocations?:StaffAllocation[] };
export type StaffShare = { staffId?:number; staffName:string; percentage:number };

export function validateStaffAllocation(line:StaffAssignment) {
  const items=line.staffAllocations;
  if(items===undefined)return;
  if(!Array.isArray(items)||items.length>100)throw new Error("Choose valid staff allocations.");
  const ids=new Set<number>();let total=0;
  for(const item of items){
    if(!item||!Number.isSafeInteger(item.staffId)||item.staffId<1||ids.has(item.staffId)||typeof item.staffName!=="string"||!item.staffName.trim()||item.staffName.length>200||!Number.isFinite(item.percentage)||item.percentage<=0||item.percentage>100||Math.abs(item.percentage*100-Math.round(item.percentage*100))>.00001)throw new Error("Each selected staff member needs a valid allocation greater than 0%.");
    ids.add(item.staffId);total+=Math.round(item.percentage*100);
  }
  if(items.length&&total!==10000)throw new Error("Total staff allocation must equal 100%.");
  if(line.staffId!==items[0]?.staffId||line.staffName!==items[0]?.staffName)throw new Error("Staff assignment does not match its work allocation.");
}

export function staffAssignment(items:readonly StaffAllocation[]):StaffAssignment {
  const result={staffId:items[0]?.staffId,staffName:items[0]?.staffName,staffAllocations:items.map(item=>({...item}))};
  validateStaffAllocation(result);
  return result;
}

export function equalStaffAllocation(items:readonly Pick<StaffAllocation,"staffId"|"staffName">[]):StaffAllocation[] {
  return items.map((item,index)=>({...item,percentage:(Math.round((index+1)*10000/items.length)-Math.round(index*10000/items.length))/100}));
}

/** Historical one-staff invoices remain readable; an explicit empty list means unassigned. */
export function staffShares(line:StaffAssignment,fallback?:string):StaffShare[] {
  if(line.staffAllocations!==undefined)return line.staffAllocations.length?line.staffAllocations:[{staffName:"Unassigned",percentage:100}];
  return [{staffId:line.staffId,staffName:line.staffName||(fallback&&fallback!=="—"?fallback:"")||"Unassigned",percentage:100}];
}

/** Cumulative allocation conserves every paise, including a three-way split. */
export function allocateStaffAmount(total:number,shares:readonly StaffShare[]) {
  let cumulative=0,previous=0;
  return shares.map(item=>{cumulative+=item.percentage;const next=Math.round(total*100*cumulative/100);const amount=(next-previous)/100;previous=next;return amount;});
}

export function staffAssignmentLabel(line:StaffAssignment,fallback?:string) {
  const shares=staffShares(line,fallback);
  return shares.map(item=>item.staffName+(shares.length>1?` (${item.percentage}%)`:"")).join(", ");
}
