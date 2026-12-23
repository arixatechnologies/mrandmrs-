"use client";
import Link from "next/link";
import { useState } from "react";
import { useWorkspaceData } from "@/lib/workspace-store";
import { nextId } from "@/lib/workspace-data";

export function StaffCommissionAssignments() {
 const [staff]=useWorkspaceData("staff"),[records,setRecords]=useWorkspaceData("staffSettings"),[notice,setNotice]=useState("");
 const profiles=records.filter(record=>record.kind==="Commission Profile");
 return <section className="staff-assigned-profiles"><h2>Assigned Profiles</h2><div className="staff-assignment-scroll"><table><thead><tr><th>STAFF NAME</th><th>COMMISSION PROFILE NAME</th></tr></thead><tbody>{staff.length?staff.map(member=>{
  const assigned=records.find(record=>record.kind==="Staff Commission"&&record.name===String(member.id));
  return <tr key={member.id}><td>{member.name}</td><td><select aria-label={`Commission profile for ${member.name}`} value={assigned?.value??""} onChange={event=>{const value=event.target.value;if(setRecords(current=>{const rest=current.filter(record=>record.id!==assigned?.id);return value?[...rest,{id:assigned?.id??nextId(current),kind:"Staff Commission",name:String(member.id),value}]:rest;}))setNotice("Commission profile assignment saved.");}}><option value="">Not assigned</option>{profiles.map(profile=><option key={profile.id} value={String(profile.id)}>{profile.name}</option>)}{assigned&&!profiles.some(profile=>String(profile.id)===assigned.value)&&<option value={assigned.value}>Unavailable profile</option>}</select></td></tr>;
 }):<tr><td colSpan={2}>No staff members found.</td></tr>}</tbody></table></div>{!profiles.length&&<p><Link href="/staff/commission-profile">Create a commission profile</Link> to assign it to staff.</p>}{notice&&<p role="status">{notice}</p>}</section>;
}
