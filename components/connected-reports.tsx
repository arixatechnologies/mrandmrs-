"use client";

import { useState } from "react";
import { useTransactionLoadError, useTransactions } from "@/lib/transaction-store";
import { useToday } from "@/lib/workspace-store";
import { filterTransactions, indiaDate, type TransactionRange } from "@/lib/transactions";
import { reportSections, reportSlug } from "@/lib/report-imports";
import { TaxSummaryReport } from "./tax-summary-report";
import { ReferenceReports } from "./reference-reports";
import { ClientOperationalReports, clientOperationalSections, type ClientOperationalSection } from "./client-operational-reports";
import { SalesAppointmentReports } from "./sales-appointment-reports";
import { ReportNavigationScrollProvider } from "./report-navigation";

import { emptyReportWindow, reportPeriod } from "@/lib/report-period";

export function ConnectedReports({ initialSection }: { initialSection?: string }) {
  const records=useTransactions(),transactionError=useTransactionLoadError(),today=useToday();
  const [section,setSection]=useState<string>(reportSections.find(name=>reportSlug(name)===initialSection)??"Sales");
  const [range,setRange]=useState<TransactionRange>("today"),[anchor,setAnchor]=useState<string|null>(null),[end,setEnd]=useState<string|null>(null);
  const date=anchor??today,customEnd=end??today,period=reportPeriod(range,date,customEnd),windowRange=period.window??emptyReportWindow;
  const chooseSection=(name:string)=>{if(name!==section){setRange("today");setAnchor(today);setEnd(today);}setSection(name);};
  const changeRange=(value:string)=>{setRange(value as TransactionRange);setAnchor(current=>current||indiaDate(new Date().toISOString()));};
  let content;
  if(section==="Tax report")content=<TaxSummaryReport records={filterTransactions(records,{query:"",method:"all",paymentStatus:"all",...windowRange})} sections={reportSections} onSection={chooseSection} range={range} onRange={changeRange} date={date} onDate={setAnchor} end={customEnd} onEnd={setEnd} error={period.error} today={today} windowRange={windowRange}/>;
  else if(section==="Cash Registry"||section==="Staffs"||section==="Product")content=<ReferenceReports key={section} section={section} onSection={chooseSection} range={range} onRange={changeRange} date={date} onDate={setAnchor} end={customEnd} onEnd={setEnd}/>;
  else if(clientOperationalSections.includes(section as ClientOperationalSection))content=<ClientOperationalReports key={section} section={section as ClientOperationalSection} onSection={chooseSection}/>;
  else content=<SalesAppointmentReports key={section} section={section==="Appointments"?"Appointments":"Sales"} onSection={chooseSection}/>;
  return <ReportNavigationScrollProvider>{transactionError&&<div role="alert" className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm font-semibold text-red-800">{transactionError} Sales and payment figures may be incomplete until the data can be loaded.</div>}{content}</ReportNavigationScrollProvider>;
}
