import { setTimeout as pause } from "node:timers/promises";
import { prisma } from "../lib/prisma";
import { runMarketing } from "../services/advanced-marketing";

let stopping=false;process.on("SIGINT",()=>{stopping=true;});process.on("SIGTERM",()=>{stopping=true;});
async function main(){
 const businessId=process.env.WHATSAPP_WORKSPACE_BUSINESS_ID;
 if(!businessId)throw new Error("Set WHATSAPP_WORKSPACE_BUSINESS_ID to run the marketing worker.");
 do{
  const result=await runMarketing(businessId);console.log(JSON.stringify({at:new Date().toISOString(),...result}));
  if(!process.argv.includes("--watch"))break;
  for(let second=0;second<60&&!stopping;second++)await pause(1000);
 }while(!stopping);
}
main().catch(error=>{console.error(error instanceof Error?error.message:"Marketing worker failed.");process.exitCode=1;}).finally(()=>prisma.$disconnect());
