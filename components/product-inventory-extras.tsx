"use client";

import Link from "next/link";
import { useState } from "react";
import { useWorkspaceData } from "@/lib/workspace-store";
import { nextId, type Consumption, type Supplier } from "@/lib/workspace-data";
import { autoConsumptionEnabled, consumptionStockQuantity, measurementUnits, supplierCreatedDate, supplierProductCount, type MeasurementUnit } from "@/lib/inventory-consumption";
import { RecordEditor } from "./record-editor";

export function ProductInventoryExtras({ tab, onTabChange }: { tab: string; onTabChange: (tab: string) => void }) {
  const [suppliers, setSuppliers] = useWorkspaceData("suppliers");
  const [rules, setRules] = useWorkspaceData("consumption");
  const [settings, setSettings] = useWorkspaceData("inventorySettings");
  const [services] = useWorkspaceData("services");
  const [products] = useWorkspaceData("products");
  const [editor, setEditor] = useState<Supplier | Consumption | "new" | null>(null);
  const [notice, setNotice] = useState("");
  const isSupplier = tab === "Suppliers", enabled = autoConsumptionEnabled(settings);
  const supplier = editor && editor !== "new" && "name" in editor ? editor : null;
  const rule = editor && editor !== "new" && "serviceId" in editor ? editor : null;
  const close = () => setEditor(null);
  return <main className="ops-page inventory-workspace product-extras-workspace">
    <header className="ops-heading"><div><Link href="/catalogue" aria-label="Back to catalogue">‹</Link><h1>Products</h1></div>{isSupplier && <button className="ops-primary" onClick={() => setEditor("new")}>Add Supplier</button>}</header>
    <nav className="inventory-tabs" aria-label="Product catalogue tabs">{["Products", "Suppliers", "Auto Consumption"].map(value => <button key={value} className={tab === value ? "selected" : ""} aria-current={tab === value ? "page" : undefined} onClick={() => { close(); setNotice(""); onTabChange(value); }}>{value}</button>)}</nav>
    <section className={`product-extras-content ${isSupplier ? "supplier-content" : "consumption-content"}`}>
      {!isSupplier && <div className="consumption-toolbar"><div className="consumption-preference"><span>Product auto consumption</span><button type="button" className="consumption-switch" role="switch" aria-label="Product auto consumption" aria-checked={enabled} onClick={() => { if (setSettings([{ id: "auto-consumption", enabled: !enabled }])) setNotice(`Product auto consumption ${enabled ? "disabled" : "enabled"}. Existing invoices are unchanged.`); }}><span /></button><span>{enabled ? "Yes" : "No"}</span></div><button className="ops-primary" onClick={() => setEditor("new")} disabled={!services.length || !products.length}>Add New</button></div>}
      {!isSupplier && (!services.length || !products.length) && <p className="consumption-help">Add a {services.length ? "product" : "service"} in the catalogue before creating a consumption rule.</p>}
      <div className="product-extras-scroll" tabIndex={0} role="region" aria-label={isSupplier ? "Suppliers table" : "Auto consumption table"}>
        <table className={`product-extras-table ${isSupplier ? "supplier-table" : "consumption-table"}`}>
          <colgroup>{(isSupplier ? [25, 21, 20, 15, 19] : [26, 24, 28, 22]).map((width, index) => <col key={index} style={{ width: width + "%" }} />)}</colgroup>
          <thead><tr>{(isSupplier ? ["SUPPLIER NAME", "MOBILE", "EMAIL", "PRODUCTS", "CREATED DATE"] : ["SERVICES", "PRODUCTS", "MEASUREMENT", "ACTION"]).map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
          <tbody>{isSupplier ? suppliers.map(record => <tr key={record.id}><td><button className="supplier-name-button" aria-label={`Edit supplier ${record.name}`} onClick={() => setEditor(record)}>{record.name}</button></td><td>{record.phone || "—"}</td><td>{record.email || "—"}</td><td>{supplierProductCount(record, products)}</td><td>{supplierCreatedDate(record.createdAt)}</td></tr>) : rules.map(record => <tr key={record.id}><td>{services.find(service => service.id === record.serviceId)?.name ?? `Archived service #${record.serviceId}`}</td><td>{products.find(product => product.id === record.productId)?.name ?? `Archived product #${record.productId}`}</td><td>{record.quantity} {record.unit ?? "units"}</td><td><div className="consumption-actions"><button aria-label={`Edit consumption rule ${record.id}`} onClick={() => setEditor(record)}>edit</button><button aria-label={`Delete consumption rule ${record.id}`} onClick={() => { if (window.confirm("Delete this consumption rule? Existing invoices and stock history will be retained.") && setRules(current => current.filter(item => item.id !== record.id))) setNotice("Consumption rule deleted."); }}>delete</button></div></td></tr>)}
          {(isSupplier ? !suppliers.length : !rules.length) && <tr><td className="product-extras-empty" colSpan={isSupplier ? 5 : 4}>No {isSupplier ? "suppliers" : "consumption rules"} found.</td></tr>}</tbody>
        </table>
      </div>
      {notice && <p className="product-extras-notice" role="status">{notice}</p>}
    </section>
    {editor && <RecordEditor key={isSupplier ? `supplier-${supplier?.id ?? "new"}` : `rule-${rule?.id ?? "new"}`} title={isSupplier ? supplier ? "Edit Supplier" : "Add Supplier" : rule ? "Edit Auto Consumption" : "Add Auto Consumption"}
      initial={isSupplier ? { name: supplier?.name ?? "", phone: supplier?.phone ?? "", email: supplier?.email ?? "" } : { service: String(rule?.serviceId ?? ""), product: String(rule?.productId ?? ""), quantity: String(rule?.quantity ?? ""), unit: rule?.unit ?? "units" }}
      fields={isSupplier ? [{ name: "name", label: "Supplier name", required: true }, { name: "phone", label: "Mobile", type: "tel" }, { name: "email", label: "Email", type: "email" }] : [{ name: "service", label: "Service", required: true, options: services.map(item => ({ value: String(item.id), label: item.name })) }, { name: "product", label: "Product", required: true, options: products.map(item => ({ value: String(item.id), label: item.name })) }, { name: "quantity", label: "Measurement", type: "number", min: 0.001, step: "0.001", required: true }, { name: "unit", label: "Measurement unit", required: true, options: measurementUnits.map(unit => ({ value: unit, label: unit === "units" ? "Stock units" : unit === "g" ? "Grams (g)" : "Millilitres (ml)" })) }]}
      onClose={close} onDelete={isSupplier && supplier ? () => {
        if (supplierProductCount(supplier, products)) throw new Error("Remove this supplier from its linked products before deleting it.");
        if (window.confirm("Delete this supplier?") && setSuppliers(current => current.filter(item => item.id !== supplier.id))) { close(); setNotice("Supplier deleted."); }
      } : undefined} onSave={values => {
        if (isSupplier) {
          const name = values.name.trim();
          if (suppliers.some(item => item.id !== supplier?.id && item.name.trim().toLowerCase() === name.toLowerCase())) throw new Error("A supplier with this name already exists.");
          // Names link legacy product suppliers. Do not silently break that link on rename.
          if (supplier && supplier.name !== name && supplierProductCount(supplier, products)) throw new Error("Update this supplier's linked products before renaming it.");
          if (!setSuppliers(current => { const saved = { id: supplier?.id ?? nextId(current), name, phone: values.phone.trim(), email: values.email.trim(), ...(supplier?.createdAt ? { createdAt: supplier.createdAt } : supplier ? {} : { createdAt: new Date().toISOString() }) }; return supplier ? current.map(item => item.id === supplier.id ? saved : item) : [...current, saved]; })) return false;
        } else {
          const saved: Consumption = { id: rule?.id ?? nextId(rules), serviceId: Number(values.service), productId: Number(values.product), quantity: Number(values.quantity), unit: values.unit as MeasurementUnit };
          const product = products.find(item => item.id === saved.productId);
          if (!product || !services.some(item => item.id === saved.serviceId)) throw new Error("Choose an existing service and product.");
          if (rules.some(item => item.id !== rule?.id && item.serviceId === saved.serviceId && item.productId === saved.productId)) throw new Error("This service already has a rule for this product. Edit the existing rule.");
          consumptionStockQuantity(saved, product);
          if (!setRules(current => rule ? current.map(item => item.id === rule.id ? saved : item) : [...current, { ...saved, id: nextId(current) }])) return false;
        }
        close(); setNotice(isSupplier ? "Supplier saved." : "Consumption rule saved.");
      }} />}
  </main>;
}
