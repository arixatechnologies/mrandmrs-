"use client";
import { useWorkspaceData } from "./workspace-store";
import { validateOperationalSettings, type OperationalSetting } from "./operational-settings";
export function useOperationalSettings() {
  const [rows, setRows] = useWorkspaceData("operationalSettings");
  const save = (row: OperationalSetting) => {
    validateOperationalSettings([...rows.filter(item => item.id !== row.id), row]);
    if (!setRows(current => [...current.filter(item => item.id !== row.id), row])) throw new Error("Settings could not be saved. Your previous settings are unchanged.");
  };
  return [rows, save] as const;
}
