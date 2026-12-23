import assert from "node:assert/strict";
import { test } from "node:test";
import { automationKind, buildAutomation, validateAutomation, type AutomationInput } from "./automation-rules";
import { validateSnapshot } from "./workspace-snapshot";
import { validateCollection, type Automation, type InventoryItem, type WhatsAppTemplate } from "./workspace-data";

const date="2026-12-03T09:00:00.000Z",services:InventoryItem[]=[{id:1,name:"Haircut",category:"Hair",duration:30,price:100}];
const templates:WhatsAppTemplate[]=[{id:1,name:"Reminder template",message:"Hello [CUSTOMER_NAME], book your next visit.",notification:"Service Reminders",category:"Marketing",status:"Draft",createdAt:date,updatedAt:date}];
const reminder:AutomationInput={kind:"Service Reminder",name:" Haircut reminder ",channel:"WhatsApp",message:templates[0].message,templateName:templates[0].name,templateId:1,serviceIds:[1],days:30,reminderCount:2,greetingType:"",segment:""};
test("multiple reminder and greeting configurations retain independent IDs and immutable creation dates",()=>{
  const first=buildAutomation(reminder,services,templates,undefined,date,"reminder-1");
  const second=buildAutomation({...reminder,channel:"SMS",templateId:undefined},services,templates,undefined,date,"reminder-2");
  const edited=buildAutomation({...reminder,name:"Updated",reminderCount:3},services,templates,first,"2026-12-04T09:00:00.000Z");
  assert.equal(first.name,"Haircut reminder");assert.equal(first.enabled,false);assert.equal(edited.id,first.id);assert.equal(edited.createdAt,date);assert.equal(edited.reminderCount,3);
  const greeting=buildAutomation({...reminder,kind:"Greeting",channel:"SMS",templateId:undefined,greetingType:"Birthday",segment:"Active clients"},services,templates,undefined,date,"greeting-1");
  assert.deepEqual(greeting.serviceIds,[]);assert.equal(greeting.days,0);assert.equal(greeting.greetingType,"Birthday");
  validateCollection("automations",[first,second,greeting]);
  assert.equal(automationKind(first),"Service Reminder");assert.equal(automationKind({id:"greetings"} as Automation),"Greeting");assert.equal(automationKind({id:"unrelated"} as Automation),null);
});
test("configuration validation rejects missing names/services/templates, invalid intervals/counts and invented activation",()=>{
  for(const patch of [{name:""},{serviceIds:[]},{serviceIds:[1,1]},{serviceIds:[99]},{days:0},{days:1.5},{days:3651},{reminderCount:0},{reminderCount:11},{templateId:99},{templateName:""}])assert.throws(()=>buildAutomation({...reminder,...patch},services,templates));
  const valid=buildAutomation(reminder,services,templates,undefined,date,"valid");
  assert.throws(()=>validateAutomation({...valid,enabled:true}));
  assert.throws(()=>validateAutomation({...valid,channel:"SMS"}));
  assert.throws(()=>buildAutomation({...reminder,kind:"Greeting",channel:"SMS",templateId:undefined,greetingType:"Other",segment:"All clients"},services,templates));
  assert.throws(()=>buildAutomation({...reminder,kind:"Greeting",channel:"SMS",templateId:undefined,greetingType:"Birthday",segment:"Unknown"},services,templates));
});
test("WhatsApp templates match the reminder/greeting type and keep their actual message snapshot",()=>{
  const birthday={...templates[0],id:2,notification:"Birthday" as const,name:"Birthday template",message:"Happy birthday!"};
  assert.throws(()=>buildAutomation({...reminder,templateId:2},services,[birthday]));
  const record=buildAutomation({...reminder,kind:"Greeting",greetingType:"Birthday",segment:"All clients",templateId:2},services,[birthday]);assert.equal(record.message,birthday.message);assert.equal(record.templateName,birthday.name);
  assert.throws(()=>buildAutomation({...reminder,kind:"Greeting",greetingType:"Anniversary",segment:"All clients",templateId:2},services,[birthday]));
});
test("server validates changed rule references while archived and legacy configurations remain readable",()=>{
  const rule=buildAutomation(reminder,services,templates,undefined,date,"valid"),legacy={id:"reminders",days:30,channel:"SMS",message:"Old draft",enabled:false};
  const data={"arixa-data:automations":[rule,legacy],"arixa-data:services":services,"arixa-data:whatsappTemplates":templates};
  validateSnapshot(data,{"arixa-data:automations":[]});
  assert.throws(()=>validateSnapshot({...data,"arixa-data:services":[]},{"arixa-data:automations":[]}));
  validateSnapshot({...data,"arixa-data:services":[],"arixa-data:whatsappTemplates":[]},data);
  validateSnapshot({...data,"arixa-data:services":[],"arixa-data:whatsappTemplates":[]});
  assert.deepEqual(JSON.parse(JSON.stringify(data))["arixa-data:automations"],[rule,legacy]);
});
