"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { formatCompactINR } from "@/lib/money";
import { staffChartTips, staffChartTotal, staffRevenueColors, staffRevenueData, staffRevenueScale, staffRevenueTick, type StaffRevenueDatum } from "@/lib/staff-revenue-chart";

export function StaffRevenueChart({data:source}:{data:StaffRevenueDatum[]}) {
  const data=staffRevenueData(source),{maximum,ticks}=staffRevenueScale(data);
  const root=useRef<HTMLDivElement>(null),id=useId();
  const [width,setWidth]=useState(860),[hovered,setHovered]=useState<string|null>(null),[focused,setFocused]=useState<string|null>(null),[selected,setSelected]=useState<string|null>(null);
  useEffect(()=>{
    if(!root.current)return;
    const observer=new ResizeObserver(entries=>{const measured=Math.floor(entries[0].contentRect.width);if(measured>0)setWidth(Math.max(300,measured));});
    observer.observe(root.current);return()=>observer.disconnect();
  },[]);
  const left=60,right=width-16,top=50,bottom=330,slot=(right-left)/Math.max(1,data.length),barWidth=Math.min(56,slot*.48);
  const key=(item:StaffRevenueDatum)=>item.id??item.label;
  const activeKey=hovered??focused??selected,activeIndex=data.findIndex(item=>key(item)===activeKey),active=data[activeIndex];
  const center=(index:number)=>left+slot*(index+.5);
  const y=(value:number)=>bottom-value/maximum*(bottom-top);
  const hasActivity=data.some(item=>staffChartTotal(item)>0);
  const roundedBar=(x:number,barTop:number,barBottom:number,rounded=true)=>{
    const radius=rounded?Math.min(10,barWidth/2,barBottom-barTop):0;
    return `M${x-barWidth/2},${barBottom}V${barTop+radius}Q${x-barWidth/2},${barTop} ${x-barWidth/2+radius},${barTop}H${x+barWidth/2-radius}Q${x+barWidth/2},${barTop} ${x+barWidth/2},${barTop+radius}V${barBottom}Z`;
  };
  return <div className="staff-revenue-chart" data-chart="staff-revenue" role="group" aria-label="Top 5 staff by revenue, with staff tips">
    <div className="staff-revenue-legend" aria-label="Chart legend"><span><i className="staff-revenue-legend-sales"/>Revenue (staff colours)</span><span><i className="staff-revenue-legend-tips"/>Staff tips</span><small>Bar total = revenue + tips</small></div>
    <div className="staff-revenue-plot" ref={root} onPointerLeave={()=>setHovered(null)} onKeyDown={event=>{if(event.key==="Escape"){setSelected(null);setHovered(null);setFocused(null);}}}>
      <svg viewBox={`0 0 ${width} 410`} aria-labelledby={`${id}-title`}>
        <title id={`${id}-title`}>Staff revenue and tips in rupees, ranked by revenue. {data.map(item=>`${item.label}: revenue ${formatCompactINR(item.value)}, tips ${formatCompactINR(staffChartTips(item))}, total ${formatCompactINR(staffChartTotal(item))}`).join(". ")}{!hasActivity?". No recorded revenue or staff tips in this selection.":""}</title>
        <defs><pattern id={`${id}-tips`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#E7D7BA"/><line x1="0" x2="0" y1="0" y2="6" stroke="#82715A" strokeWidth="2"/></pattern></defs>
        {ticks.map((value,index)=>{const row=top+(bottom-top)*index/5;return <g key={value} className="staff-revenue-grid"><line x1={left} x2={right} y1={row} y2={row}/><text x={left-12} y={row+5} textAnchor="end">{staffRevenueTick(value)}</text></g>;})}
        {data.map((item,index)=>{
          const itemKey=key(item),x=center(index),tips=staffChartTips(item),total=staffChartTotal(item),barTop=y(total),revenueTop=y(item.value),active=activeKey===itemKey;
          const fullName=item.label,labelLimit=Math.max(5,Math.floor(slot/7)),label=fullName.length>labelLimit?fullName.slice(0,labelLimit-1)+"…":fullName;
          return <g className={`staff-revenue-column${active?" is-active":""}`} key={itemKey} role="button" tabIndex={0} aria-label={`${fullName}, Revenue: ${formatCompactINR(item.value)}, Tips: ${formatCompactINR(tips)}, Revenue + tips: ${formatCompactINR(total)}`} aria-pressed={selected===itemKey} aria-describedby={active?`${id}-tooltip`:undefined} onPointerEnter={()=>setHovered(itemKey)} onPointerLeave={()=>setHovered(null)} onFocus={()=>setFocused(itemKey)} onBlur={()=>setFocused(null)} onClick={()=>setSelected(current=>current===itemKey?null:itemKey)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setSelected(current=>current===itemKey?null:itemKey);}}}>
            <rect className="staff-revenue-highlight" x={x-barWidth/2-5} y={top} width={barWidth+10} height={bottom-top} rx="4"/>
            <g className="staff-revenue-stack" style={{"--staff-bar-delay":`${index*55}ms`} as CSSProperties}>
              {item.value>0&&<path className="staff-revenue-bar" d={roundedBar(x,revenueTop,bottom,tips===0)} fill={staffRevenueColors[index]}/>}
              {tips>0&&<path className="staff-revenue-tips-bar" data-tips={tips} d={roundedBar(x,barTop,revenueTop)} fill={`url(#${id}-tips)`}/>}
            </g>
            <text className="staff-revenue-value" x={x} y={barTop-13} textAnchor="middle">{formatCompactINR(total)}</text>
            <line className="staff-revenue-tick" x1={x} x2={x} y1={bottom} y2={bottom+7}/>
            <text className="staff-revenue-name" x={x} y={bottom+30} textAnchor="middle">{label}</text>
            <text className="staff-revenue-tip-value" x={x} y={bottom+50} textAnchor="middle"><tspan className="staff-revenue-tip-prefix">Tips </tspan>{formatCompactINR(tips)}</text>
            <rect className="staff-revenue-hit" x={left+slot*index} y={top-30} width={slot} height={bottom-top+92} fill="transparent"/>
          </g>;
        })}
      </svg>
      {active&&<div key={key(active)} id={`${id}-tooltip`} className="staff-revenue-tooltip" role="tooltip" style={{left:Math.max(4,Math.min(width-228,center(activeIndex)+14)),top:Math.max(top+10,Math.min(bottom-170,y(staffChartTotal(active))-8))}}><div>{active.label}</div><p><span style={{backgroundColor:staffRevenueColors[activeIndex]}}/>Revenue: <strong>{formatCompactINR(active.value)}</strong></p><p><span className="staff-revenue-legend-tips"/>Staff tips: <strong>{formatCompactINR(staffChartTips(active))}</strong></p><p className="staff-revenue-tooltip-total">Revenue + tips: <strong>{formatCompactINR(staffChartTotal(active))}</strong></p></div>}
    </div>
    <p className="staff-revenue-note">Tips use the staff allocations saved on each bill.</p>
    {!hasActivity&&<p className="staff-revenue-empty">No recorded revenue or staff tips in this selection.</p>}
  </div>;
}
