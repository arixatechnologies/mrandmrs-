"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { ChartDatum } from "@/lib/dashboard-charts";
import { formatCompactINR } from "@/lib/money";
import { staffRevenueColors, staffRevenueData, staffRevenueScale, staffRevenueTick } from "@/lib/staff-revenue-chart";

export function StaffRevenueChart({data:source}:{data:ChartDatum[]}) {
  const data=staffRevenueData(source),{maximum,ticks}=staffRevenueScale(data);
  const root=useRef<HTMLDivElement>(null),id=useId();
  const [width,setWidth]=useState(860),[hovered,setHovered]=useState<string|null>(null),[focused,setFocused]=useState<string|null>(null),[selected,setSelected]=useState<string|null>(null);
  useEffect(()=>{
    if(!root.current)return;
    const observer=new ResizeObserver(entries=>{const measured=Math.floor(entries[0].contentRect.width);if(measured>0)setWidth(Math.max(300,measured));});
    observer.observe(root.current);return()=>observer.disconnect();
  },[]);
  const left=60,right=width-16,top=50,bottom=330,slot=(right-left)/Math.max(1,data.length),barWidth=Math.min(56,slot*.48);
  const key=(item:ChartDatum)=>item.id??item.label;
  const activeKey=hovered??focused??selected,activeIndex=data.findIndex(item=>key(item)===activeKey),active=data[activeIndex];
  const center=(index:number)=>left+slot*(index+.5);
  const y=(value:number)=>bottom-value/maximum*(bottom-top);
  const hasRevenue=data.some(item=>item.value>0);
  return <div className="staff-revenue-chart" data-chart="staff-revenue" role="group" aria-label="Top 5 staff by revenue">
    <div className="staff-revenue-plot" ref={root} onPointerLeave={()=>setHovered(null)} onKeyDown={event=>{if(event.key==="Escape"){setSelected(null);setHovered(null);setFocused(null);}}}>
      <svg viewBox={`0 0 ${width} 390`} aria-labelledby={`${id}-title`}>
        <title id={`${id}-title`}>Staff revenue in rupees. {data.map(item=>`${item.label}: ${formatCompactINR(item.value)}`).join(". ")}{!hasRevenue?". No recorded revenue in this selection.":""}</title>
        {ticks.map((value,index)=>{const row=top+(bottom-top)*index/5;return <g key={value} className="staff-revenue-grid"><line x1={left} x2={right} y1={row} y2={row}/><text x={left-12} y={row+5} textAnchor="end">{staffRevenueTick(value)}</text></g>;})}
        {data.map((item,index)=>{
          const itemKey=key(item),x=center(index),barTop=y(item.value),height=bottom-barTop,radius=Math.min(10,barWidth/2,height),active=activeKey===itemKey;
          const fullName=item.label,labelLimit=Math.max(5,Math.floor(slot/7)),label=fullName.length>labelLimit?fullName.slice(0,labelLimit-1)+"…":fullName;
          const shape=`M${x-barWidth/2},${bottom}V${barTop+radius}Q${x-barWidth/2},${barTop} ${x-barWidth/2+radius},${barTop}H${x+barWidth/2-radius}Q${x+barWidth/2},${barTop} ${x+barWidth/2},${barTop+radius}V${bottom}Z`;
          return <g className={`staff-revenue-column${active?" is-active":""}`} key={itemKey} role="button" tabIndex={0} aria-label={`${fullName}, Revenue: ${formatCompactINR(item.value)}`} aria-pressed={selected===itemKey} aria-describedby={active?`${id}-tooltip`:undefined} onPointerEnter={()=>setHovered(itemKey)} onPointerLeave={()=>setHovered(null)} onFocus={()=>setFocused(itemKey)} onBlur={()=>setFocused(null)} onClick={()=>setSelected(current=>current===itemKey?null:itemKey)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setSelected(current=>current===itemKey?null:itemKey);}}}>
            <rect className="staff-revenue-highlight" x={x-barWidth/2-5} y={top} width={barWidth+10} height={bottom-top} rx="4"/>
            {item.value>0&&<path className="staff-revenue-bar" d={shape} fill={staffRevenueColors[index]} style={{"--staff-bar-delay":`${index*55}ms`} as CSSProperties}/>}
            <text className="staff-revenue-value" x={x} y={barTop-13} textAnchor="middle">{formatCompactINR(item.value)}</text>
            <line className="staff-revenue-tick" x1={x} x2={x} y1={bottom} y2={bottom+7}/>
            <text className="staff-revenue-name" x={x} y={bottom+30} textAnchor="middle">{label}</text>
            <rect className="staff-revenue-hit" x={left+slot*index} y={top-30} width={slot} height={bottom-top+72} fill="transparent"/>
          </g>;
        })}
      </svg>
      {active&&<div key={key(active)} id={`${id}-tooltip`} className="staff-revenue-tooltip" role="tooltip" style={{left:Math.max(4,Math.min(width-198,center(activeIndex)+14)),top:Math.max(top+10,Math.min(bottom-92,y(active.value)-8))}}><div>{active.label}</div><p><span style={{backgroundColor:staffRevenueColors[activeIndex]}}/>Revenue: <strong>{formatCompactINR(active.value)}</strong></p></div>}
    </div>
    {!hasRevenue&&<p className="staff-revenue-empty">No recorded revenue in this selection.</p>}
  </div>;
}
