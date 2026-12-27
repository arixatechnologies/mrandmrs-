import type { ReportEntry } from './report-entries';
import { clientListRows } from './client-list';
import { phoneKey, roundMoney, type Appointment, type Client } from './workspace-data';
import type { Transaction } from './transactions';
import { clientRecord, type EntryValues } from './management-records';

export type ClientAssetKind='Memberships'|'Prepaid sales'|'Package sales'|'Gift Cards';
export function clientProfileActivity(client:Client,transactions:Transaction[],appointments:Appointment[],entries:ReportEntry[],clients:Client[]=[client]) {
  const phone=phoneKey(client.phone),bills=transactions.filter(row=>row.customer&&phoneKey(row.customer.phone)===phone).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const visits=bills.filter(row=>row.lines.some(line=>!line.prepaid&&!line.giftCard&&!['gift-cards','Gift Card'].includes(line.category)));
  const name=client.name.trim().toLowerCase(),uniqueName=clients.filter(row=>row.name.trim().toLowerCase()===name).length===1;
  const bookings=appointments.filter(row=>row.clientId!==undefined?row.clientId===client.id:uniqueName&&row.client.trim().toLowerCase()===name);
  const reports=entries.filter(row=>row.kind!=='Attendance'&&phoneKey(row.phone)===phone);
  const assets=bills.flatMap(bill=>bill.lines.flatMap((line,index)=>{
    const kind:ClientAssetKind|undefined=line.prepaid?'Prepaid sales':line.giftCard||['gift-cards','Gift Card'].includes(line.category)?'Gift Cards':line.id.startsWith('membership-')||['memberships','Membership'].includes(line.category)?'Memberships':line.id.startsWith('package-')||['packages','Package'].includes(line.category)?'Package sales':undefined;
    return kind?[{id:bill.id+':'+index,kind,name:line.name,quantity:line.quantity,date:bill.createdAt,invoice:bill.invoice,amount:roundMoney(line.price*line.quantity),status:bill.paymentStatus,validity:line.duration,credit:line.prepaid?.credit}]:[];
  }));
  const row=clientListRows([client],transactions)[0];
  return {bills,assets,rewards:reports.filter(row=>row.kind==='Reward Points').sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id),
    stats:{totalSales:row.totalSales,lastVisit:row.lastVisit,totalVisits:row.totalVisits,completed:visits.filter(row=>row.status==='Completed').length,cancelled:bookings.filter(row=>row.status==='Cancelled').length,noShow:bookings.filter(row=>row.status==='No show').length,feedback:reports.filter(row=>row.kind==='Feedback').length},
    points:reports.filter(row=>row.kind==='Reward Points').reduce((sum,row)=>sum+(row.points??0),0),
    counts:Object.fromEntries((['Memberships','Prepaid sales','Package sales','Gift Cards'] as const).map(kind=>[kind,assets.filter(row=>row.kind===kind&&row.status==='Paid').reduce((sum,row)=>sum+row.quantity,0)])) as Record<ClientAssetKind,number>};
}

export function updateClientProfile(current:Client[],id:number,values:EntryValues) {
  const original=current.find(row=>row.id===id&&row.archived!==true);
  if(!original)throw new Error('This client is no longer available. Close the profile and refresh the client list.');
  const updated=clientRecord({...values,createdAt:original.createdAt??''},id,original.lastVisit,{allowUnverifiedPhone:original.importedPhoneUnverified===true&&String(values.phone??'').trim()===original.phone});
  const record={...original,...updated,...(original.importedPhoneUnverified?{importedPhoneUnverified:updated.importedPhoneUnverified===true}:{})};
  if(current.some(row=>row.id!==id&&phoneKey(row.phone)===phoneKey(record.phone)))throw new Error('A client with this mobile number already exists.');
  return current.map(row=>row.id===id?record:row);
}
// Keep IDs and historical relationships; remove eligibility for new sales and messages.
export function archiveClientProfile(current:Client[],id:number) {
  return archiveClientProfiles(current,[id]);
}
export function archiveClientProfiles(current:Client[],ids:readonly number[]) {
  const selected=new Set(ids), active=new Set(current.filter(row=>row.archived!==true).map(row=>row.id));
  if(!selected.size||selected.size!==ids.length||ids.some(id=>!Number.isSafeInteger(id)||id<1||!active.has(id)))throw new Error('A selected client has already been deleted or is unavailable. Refresh the client list.');
  return current.map(row=>!selected.has(row.id)?row:{...row,archived:true,appointmentNotification:false,appointmentWhatsAppNotification:false,appointmentEmailNotification:false,marketingNotification:false,marketingWhatsAppNotification:false,marketingEmailNotification:false,invoiceWhatsAppNotification:false});
}
