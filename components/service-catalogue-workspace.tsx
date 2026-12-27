"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, Edit3, GripVertical } from "lucide-react";
import { ServiceDetailsDialog } from "./service-details-dialog";
import { DataOptions } from "./data-options";
import { serviceCatalogueColumns as catalogueColumns, importCatalogue, type EntryValues } from "@/lib/management-records";
import { useWorkspaceData } from "@/lib/workspace-store";
import { nextId, type InventoryItem } from "@/lib/workspace-data";
import { referenceServiceCategories, serviceCategoriesForItems, serviceCategoryKey } from "@/lib/service-categories";
import { formatINR } from "@/lib/money";
import { serviceFromEditor } from "@/lib/service-details";

export function ServiceCatalogueWorkspace() {
  const [services, setServices] = useWorkspaceData("services");
  const [storedCategories] = useWorkspaceData("serviceCategories");
  const [selected, setSelected] = useState("All");
  const [editor, setEditor] = useState<InventoryItem | "new" | null>(null);
  const [notice, setNotice] = useState("");
  const [editorGroup, setEditorGroup] = useState("");
  // Reference categories stay visible even when they contain no services.
  const categories = serviceCategoriesForItems(storedCategories.length ? storedCategories : referenceServiceCategories, services);
  const category = categories.find(entry => serviceCategoryKey(entry) === selected);
  const shown = services.filter(service => selected === "All" || serviceCategoryKey({ audience: service.audience, name: service.category }) === selected);
  const existing = editor && editor !== "new" ? editor : undefined;
  const edit = (entry: InventoryItem | "new") => { setEditorGroup(entry === "new" ? category ? serviceCategoryKey(category) : serviceCategoryKey(categories[0]) : serviceCategoryKey({ audience: entry.audience, name: entry.category })); setEditor(entry); };
  const save = (values: EntryValues, selectedGroup: string) => {
    const group = categories.find(entry => serviceCategoryKey(entry) === selectedGroup);
    if (!group) throw new Error("Select a service category.");
    const record = serviceFromEditor(values, { ...existing, id: existing?.id ?? nextId(services), name: existing?.name ?? "", price: existing?.price ?? 0, category: group.name, audience: group.audience });
    if (!setServices(current => existing ? current.map(service => service.id === existing.id ? record : service) : [...current, record])) throw new Error("Service could not be saved. Check the name, duration and tax rate.");
    setEditor(null); setNotice("Service saved.");
  };
  return <main className="ops-page inventory-workspace services-reference-workspace">
    <header className="ops-heading"><div><Link href="/catalogue" aria-label="Back to catalogue">‹</Link><h1>Services</h1></div><div><DataOptions label="services" filename="services.csv" rows={() => [catalogueColumns, ...services.map(service => catalogueColumns.map(field => service[field as keyof InventoryItem] ?? ""))]} importHelp={catalogueColumns} onImport={rows => { if (!setServices(importCatalogue("services", rows, services))) throw new Error("Import failed. No services were changed."); }} /><button className="ops-primary" onClick={() => edit("new")}>Add New</button></div></header>
    <section className="inventory-layout"><aside aria-label="Service categories"><button className={`inventory-all ${selected === "All" ? "selected" : ""}`} onClick={() => setSelected("All")}>All Categories <b>{categories.length}</b></button>{categories.map(entry => <button className={`service-category-button ${selected === serviceCategoryKey(entry) ? "selected" : ""}`} key={serviceCategoryKey(entry)} aria-label={`${entry.audience} ${entry.name}`} onClick={() => setSelected(serviceCategoryKey(entry))}><GripVertical size={17} aria-hidden="true" /><span className="service-audience" data-audience={entry.audience}>{entry.audience}</span><span>{entry.name}</span><ChevronRight size={17} aria-hidden="true" /></button>)}</aside>
    <section className="inventory-list"><header><b>{category ? `${category.audience} — ${category.name}` : "All Services"}</b></header>
    <div className="inventory-table" tabIndex={0} role="region" aria-label="Services list"><header><span>SERVICE NAME</span><span>CATEGORY</span><span>DURATION</span><span>PRICE</span><span>ACTION</span></header>{shown.map(service => <article key={service.id}><b><GripVertical size={16} aria-hidden="true" /><span>{service.name}</span></b><span className="service-row-category">{selected === "All" && <span className="service-audience" data-audience={service.audience ?? "General"}>{service.audience ?? "General"}</span>}{service.category}</span><span>{service.duration} mins</span><strong>{formatINR(service.price)}</strong><button aria-label={`Edit ${service.name}`} onClick={() => edit(service)}><Edit3 size={18} /></button></article>)}{!shown.length && <p className="inventory-none">No services in this category. Choose Add New or import a Services Excel workbook.</p>}</div></section></section>
    {editor && <ServiceDetailsDialog service={existing} categories={categories} initialGroup={editorGroup} codes={[...new Set(services.flatMap(service => service.hsnCode ? [service.hsnCode] : []))]} onClose={() => setEditor(null)} onSave={save} onDelete={existing ? () => { if (window.confirm("Delete this service? Existing invoices and drafts retain their snapshots.") && setServices(current => current.filter(service => service.id !== existing.id))) { setEditor(null); setNotice("Service deleted."); } } : undefined} />}
    {notice && <div className="sale-toast" role="status">{notice}<button aria-label="Dismiss service message" onClick={() => setNotice("")}>×</button></div>}
  </main>;
}

