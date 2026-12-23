"use client";
import { useState } from "react";
import Link from "next/link";
import { EntryDialog } from "./entry-dialog";
import { useWorkspaceData } from "@/lib/workspace-store";
import { nextId } from "@/lib/workspace-data";
import { validateStaffTimeOff } from "@/lib/staff-schedule";

export function BlockedTimeDialog({ date, staffId, onClose, onSaved }: { date: string; staffId: string; onClose: () => void; onSaved: () => void }) {
  const [category, setCategory] = useState<"Leave" | "Permission">("Leave"), [staff] = useWorkspaceData("staff"), [settings, setSettings] = useWorkspaceData("staffSettings");
  const types = settings.filter(row => row.kind === "Time off type" && (row.timeOffType?.category ?? "Leave") === category);
  const selectedMember=staff.find(row=>String(row.id)===staffId);
  const staffOptions=staff.filter(row=>row.active||String(row.id)===staffId).map(row=>({value:String(row.id),label:row.name+(!row.active?" (Inactive)":"")}));
  if(staffId!=="all"&&!selectedMember)staffOptions.push({value:staffId,label:"Archived staff #"+staffId});
  return <EntryDialog key={category} title="Add blocked time" variant="blocked-time-dialog" submitLabel="Save blocked time" initial={{ staffId: staffId === "all" ? "" : staffId, type: "", startDate: date, endDate: date, reason: "" }} beforeSections={<fieldset className="blocked-category"><legend className="sr-only">Blocked time category</legend>{(["Leave", "Permission"] as const).map(value => <label key={value}><input type="radio" name="blocked-category" checked={category === value} onChange={() => setCategory(value)}/>{value}</label>)}</fieldset>} sections={[{ fields: [
    { key: "staffId", label: "Staff member", required: true, placeholder: "Select Staff", options: staffOptions },
    { key: "type", label: category + " type", required: true, placeholder: "Select schedule type", options: [{ value: "general", label: "General " + category.toLowerCase() }, ...types.map(row => ({ value: String(row.id), label: row.name }))] },
    { key: "startDate", label: "Start date", type: "date", required: true }, { key: "endDate", label: "End date", type: "date", required: true },
    { key: "reason", label: "Description", type: "textarea", full: true, placeholder: "Add description or note" },
  ] }]} onClose={onClose} onSave={values => {
    const member = staff.find(row => String(row.id) === values.staffId && row.active), type = types.find(row => String(row.id) === values.type);
    if (!member || !values.type || values.type !== "general" && !type) throw new Error("Select a staff member and leave type.");
    const input = { staffId: member.id, startDate: String(values.startDate), endDate: String(values.endDate), reason: String(values.reason ?? ""), category, ...(type ? { typeId: type.id, typeName: type.name } : {}) };
    validateStaffTimeOff(input, settings);
    if (!setSettings(current => [{ id: nextId(current), kind: "Time off", name: member.name + " — " + category, value: input.reason, timeOff: validateStaffTimeOff(input, current) }, ...current])) throw new Error("Blocked time could not be saved.");
    onSaved();
  }}>
    <p className="blocked-help">Blocks the full selected dates. Existing appointments are kept; review them separately. <Link href="/staff/time-off-type">Manage leave types</Link></p>
  </EntryDialog>;
}
