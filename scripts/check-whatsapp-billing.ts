import { prisma } from '../lib/prisma';
import { invoiceWhatsAppEnabled } from '../lib/invoice-receipts';
import type { WorkspaceSnapshotData } from '../lib/workspace-snapshot';
import { approvedInvoiceTemplate, invoiceWhatsAppConfig } from '../services/whatsapp-invoice';

// Safe to run before activation: reads only. Never invokes the delivery worker,
// generates a bill, changes customer consent or prints credential values.
async function main() {
  const required=['WHATSAPP_ACCESS_TOKEN','WHATSAPP_PHONE_NUMBER_ID','WHATSAPP_BUSINESS_ACCOUNT_ID','WHATSAPP_WORKSPACE_BUSINESS_ID','WHATSAPP_API_VERSION','WHATSAPP_INVOICE_TEMPLATE','WHATSAPP_INVOICE_LANGUAGE','INVOICE_PUBLIC_URL','WHATSAPP_APP_SECRET','WHATSAPP_WEBHOOK_VERIFY_TOKEN','AUTH_SECRET'];
  let blocked=false;
  const check=(name:string,ok:boolean,detail='')=>{console.log(`${ok?'OK':'NEEDED'}: ${name}${detail?' — '+detail:''}`);if(!ok)blocked=true;};
  for(const name of required)check(name,Boolean(process.env[name]?.trim()));
  let businessId=process.env.WHATSAPP_WORKSPACE_BUSINESS_ID;
  if(!businessId){
    const owners=await prisma.businessUser.findMany({where:{role:'OWNER'},select:{businessId:true}});
    const ids=[...new Set(owners.map(owner=>owner.businessId))];
    if(ids.length===1){businessId=ids[0];console.log('Local workspace ID for WHATSAPP_WORKSPACE_BUSINESS_ID: '+businessId);}
    else console.log('Choose the intended owner workspace ID; this deployment binds one WhatsApp account to one workspace.');
  }
  if(businessId){
    check('Workspace exists',Boolean(await prisma.business.findUnique({where:{id:businessId},select:{id:true}})));
    const snapshot=await prisma.workspaceSnapshot.findUnique({where:{businessId},select:{data:true}});
    check('Digital Invoice / Receipt via WhatsApp enabled',invoiceWhatsAppEnabled((snapshot?.data??{}) as WorkspaceSnapshotData),'Settings → Automated messages → Client');
    const {config,error}=invoiceWhatsAppConfig(businessId);
    check('Invoice sender configuration',Boolean(config),error);
    if(config){
      const template=await approvedInvoiceTemplate(config);check('Approved UTILITY template and parameter layout',template.ok,template.ok?config.format==='document'?'PDF document attachment':'PDF download link':template.error);
      const account=process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
      if(account&&/^\d+$/.test(account)){
        try{
          const url=new URL(`https://graph.facebook.com/${config.version}/${account}/phone_numbers`);url.searchParams.set('fields','id');url.searchParams.set('limit','100');
          const response=await fetch(url,{headers:{Authorization:`Bearer ${config.accessToken}`},signal:AbortSignal.timeout(8000),redirect:'error'}),result=await response.json();
          check('Sending Phone Number ID belongs to this WhatsApp Business Account',response.ok&&Array.isArray(result.data)&&result.data.some((phone:{id?:string})=>phone.id===config.phoneId));
        }catch{check('Meta phone number lookup',false,'Check token permissions, account IDs and connectivity.');}
      }
      try{
        const response=await fetch(config.baseUrl+'/api/invoice-receipts/download/setup-check-invalid-link',{signal:AbortSignal.timeout(10000),redirect:'error'}),result=await response.json();
        check('Public billing PDF endpoint reachable',response.status===404&&result.error==='This invoice link is invalid or expired.');
      }catch{check('Public billing PDF endpoint reachable',false,'Deploy this billing app on the configured HTTPS domain. Localhost is not reachable by Meta.');}
    }
  }
  console.log('No messages were sent. Customer permission, a registered sending number, Meta account billing and a live test still need to be verified before launch.');
  if(blocked)process.exitCode=1;
}
main().catch(()=>{console.error('Setup check could not finish. Check the database connection; credentials were not printed and nothing was sent.');process.exitCode=1;}).finally(()=>prisma.$disconnect());
