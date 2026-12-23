import type { Client } from "./workspace-data";

export type WishType="birthday"|"anniversary";
export type WishDuration="today"|"tomorrow"|"7"|"30"|"month";
const iso=(date:Date)=>date.toISOString().slice(0,10);
const day=(value:string)=>new Date(value+"T00:00:00Z");
export function upcomingClientWishes(clients:readonly Client[],today:string,type:WishType,duration:WishDuration) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(today)||!Number.isFinite(day(today).getTime())||iso(day(today))!==today)throw new Error("Choose a valid current date.");
  if(!["birthday","anniversary"].includes(type)||!["today","tomorrow","7","30","month"].includes(duration))throw new Error("Choose a wish type and duration.");
  const start=day(today),end=day(today);
  if(duration==="tomorrow"){start.setUTCDate(start.getUTCDate()+1);end.setUTCDate(end.getUTCDate()+1);}
  else if(duration==="month")end.setUTCMonth(end.getUTCMonth()+1,0);
  else if(duration!=="today")end.setUTCDate(end.getUTCDate()+Number(duration)-1);
  return clients.flatMap(client=>{
    const source=client[type];if(!source||!/^\d{4}-\d{2}-\d{2}$/.test(source)||!Number.isFinite(day(source).getTime())||iso(day(source))!==source)return [];
    for(let year=Math.max(start.getUTCFullYear(),Number(source.slice(0,4)));year<=end.getUTCFullYear();year++){
      const occurrence=year+source.slice(4),date=day(occurrence);
      // A leap-day wish remains on 29 February, never silently moves to 1 March.
      if(iso(date)===occurrence&&date>=start&&date<=end)return [{client,date:occurrence,type}];
    }
    return [];
  }).sort((a,b)=>a.date.localeCompare(b.date)||a.client.name.localeCompare(b.client.name)||a.client.id-b.client.id);
}
