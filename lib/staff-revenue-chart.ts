import type { ChartDatum } from "./dashboard-charts";

export const staffRevenueColors = ["#1B274A", "#F58C2B", "#387F80", "#82715A", "#5D708F"];
export type StaffRevenueDatum = ChartDatum & { tips?: number };

export function staffChartTips(item: StaffRevenueDatum) {
  return Number.isFinite(item.tips) && (item.tips ?? 0) > 0 ? item.tips! : 0;
}

export function staffChartTotal(item: StaffRevenueDatum) {
  return Math.round((item.value + staffChartTips(item)) * 100) / 100;
}

export function staffRevenueData(source:readonly StaffRevenueDatum[]):StaffRevenueDatum[] {
  return source.filter(item=>Number.isFinite(item.value)&&item.value>=0).map(item=>({...item})).sort((a,b)=>b.value-a.value||a.label.localeCompare(b.label)).slice(0,5);
}

export function staffRevenueScale(data:readonly StaffRevenueDatum[]) {
  const peak=Math.max(0,...data.map(staffChartTotal));
  if(!peak)return {maximum:1000,ticks:[1000,800,600,400,200,0]};
  const desired=peak*1.25,power=10**Math.floor(Math.log10(desired));
  const multiplier=[1,2,2.5,5,10].find(value=>value*power>=desired)??10;
  const maximum=multiplier*power;
  return {maximum,ticks:Array.from({length:6},(_,index)=>Number((maximum*(5-index)/5).toPrecision(12)))};
}

export function staffRevenueTick(value:number) {
  const unit=value>=10_000_000?{amount:10_000_000,label:"Cr"}:value>=100_000?{amount:100_000,label:"L"}:value>=1000?{amount:1000,label:"k"}:{amount:1,label:""};
  return "₹"+(value/unit.amount).toLocaleString("en-IN",{maximumFractionDigits:2})+unit.label;
}
