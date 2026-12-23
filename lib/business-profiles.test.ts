import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultBusiness, validateBusinessProfile } from "./business-profiles";
import { saveBusinessProfile } from "./business-profile-store";
import { saveBookingSettings } from "./business-settings-store";
import { initialBooking } from "./workspace-data";
import { setStorageScope, storageKey } from "./storage-scope";

test("business metadata survives validation and rejects invalid coordinates/contacts", () => {
  const profile = { ...defaultBusiness, category: "salon", businessType: "UNISEX", secondaryPhone: "+919876543210", googlePlaceId: "ChITest", latitude: "17.721", longitude: "83.301", timeFormat: "24" as const };
  assert.deepEqual(validateBusinessProfile(profile), Object.fromEntries(Object.entries(profile).filter(([key]) => !["id", "verified"].includes(key))));
  for (const invalid of [{ latitude: "91" }, { longitude: "181" }, { latitude: "" }, { latitude: "0x11" }, { secondaryPhone: "bad" }, { timeFormat: "25" }]) assert.throws(() => validateBusinessProfile({ ...profile, ...invalid } as typeof profile));
  assert.equal(validateBusinessProfile({ ...profile, latitude: "0", longitude: "0" }).latitude, "0");
});

test("business profiles require contact/location details and safe image formats", () => {
  const result = validateBusinessProfile({ ...defaultBusiness, name: "  Studio  " });
  assert.equal(result.name, "Studio");
  assert.throws(() => validateBusinessProfile({ ...defaultBusiness, name: " " }));
  assert.throws(() => validateBusinessProfile({ ...defaultBusiness, city: " " }));
  assert.throws(() => validateBusinessProfile({ ...defaultBusiness, email: "not-email" }));
  assert.throws(() => validateBusinessProfile({ ...defaultBusiness, phone: "123" }));
  assert.throws(() => validateBusinessProfile({ ...defaultBusiness, image: "data:image/svg+xml;base64,ABC=" }));
});

test("booking saves synchronize shared identity and linked locations without changing branch profiles", () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window"), storage = new Map<string,string>(), events:string[]=[];
  Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value),removeItem:(key:string)=>storage.delete(key)},dispatchEvent:(event:Event)=>{events.push(event.type);return true;}}});
  try {
    const branch={...defaultBusiness,id:"branch",name:"Branch Studio",city:"Hyderabad",verified:false};
    storage.set("arixa-business-profiles",JSON.stringify([defaultBusiness,branch]));
    storage.set("arixa-multi-location-settings",JSON.stringify({group:{name:"Group",masterLocationId:defaultBusiness.id,locations:[{id:defaultBusiness.id,name:defaultBusiness.name},{id:"branch",name:branch.name}]},membershipScope:"global",packageScope:"location",onlineBooking:true}));
    const next=saveBookingSettings({...initialBooking,name:"Arixa Salon",address:"New address",phone:"9876543210",about:"New about",hours:"10am–8pm",policies:"New policy",social:"https://example.com/social",website:"https://example.com",appearance:"#abcdef",image:"data:image/png;base64,AA=="});
    const profiles=JSON.parse(storage.get("arixa-business-profiles")!);
    assert.equal(profiles[0].name,"Arixa Salon");assert.equal(profiles[0].phone,"9876543210");assert.equal(profiles[0].address,"New address");assert.equal(profiles[0].image,next.image);assert.equal(profiles[0].verified,true);assert.deepEqual(profiles[1],branch);
    const multi=JSON.parse(storage.get("arixa-multi-location-settings")!);assert.equal(multi.group.locations[0].name,"Arixa Salon");assert.equal(multi.group.masterLocationId,defaultBusiness.id);assert.equal(multi.onlineBooking,true);
    assert.deepEqual(JSON.parse(storage.get("arixa-data:booking")!),next);assert.equal(events.length,3);
    saveBusinessProfile({...profiles[0],name:"Settings Rename",city:"Chennai"},defaultBusiness.id);
    const booking=JSON.parse(storage.get("arixa-data:booking")!);assert.equal(booking.name,"Settings Rename");assert.equal(booking.hours,"10am–8pm");assert.equal(booking.policies,"New policy");assert.equal(booking.social,next.social);
    saveBusinessProfile({...branch,name:"Updated Branch"},branch.id);assert.equal(JSON.parse(storage.get("arixa-data:booking")!).name,"Settings Rename");assert.equal(JSON.parse(storage.get("arixa-multi-location-settings")!).group.locations[1].name,"Updated Branch");
  } finally {if(originalWindow)Object.defineProperty(globalThis,"window",originalWindow);else Reflect.deleteProperty(globalThis,"window");}
});

test("invalid booking changes and interrupted multi-key saves leave shared settings unchanged", () => {
  const originalWindow=Object.getOwnPropertyDescriptor(globalThis,"window"), storage=new Map<string,string>();let failKey="",events=0;
  Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>{if(key===failKey)throw new Error("Storage full");storage.set(key,value);},removeItem:(key:string)=>storage.delete(key)},dispatchEvent:()=>{events++;return true;}}});
  try {
    saveBookingSettings(initialBooking);const before=new Map(storage);events=0;
    for(const invalid of [{phone:"bad"},{name:" "},{address:""},{social:"javascript:alert(1)"},{website:"example.com"},{appearance:"red"},{image:"data:image/svg+xml;base64,AA=="}]) {assert.throws(()=>saveBookingSettings({...initialBooking,...invalid}));assert.deepEqual(storage,before);}
    failKey="arixa-data:booking";assert.throws(()=>saveBookingSettings({...initialBooking,name:"Must roll back"}));assert.deepEqual(storage,before);assert.equal(events,0);
    failKey="";storage.clear();failKey="arixa-data:booking";assert.throws(()=>saveBookingSettings(initialBooking));assert.equal(storage.size,0,"new keys are removed on rollback");
  } finally {if(originalWindow)Object.defineProperty(globalThis,"window",originalWindow);else Reflect.deleteProperty(globalThis,"window");}
});

test("booking identity saves remain isolated to the active business storage scope", () => {
  const originalWindow=Object.getOwnPropertyDescriptor(globalThis,"window"),storage=new Map<string,string>();
  Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value),removeItem:(key:string)=>storage.delete(key)},dispatchEvent:()=>true}});
  try {setStorageScope("first");saveBookingSettings({...initialBooking,name:"First Salon"});setStorageScope("second");saveBookingSettings({...initialBooking,name:"Second Salon"});assert.equal(JSON.parse(storage.get(storageKey("arixa-business-profiles"))!)[0].name,"Second Salon");setStorageScope("first");assert.equal(JSON.parse(storage.get(storageKey("arixa-data:booking"))!).name,"First Salon");}
  finally {setStorageScope("");if(originalWindow)Object.defineProperty(globalThis,"window",originalWindow);else Reflect.deleteProperty(globalThis,"window");}
});

test("creating/editing profiles preserves verification and existing records on failed writes", () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const storage = new Map<string, string>();
  let refuseWrites = false;
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { if (refuseWrites) throw new Error("Storage full"); storage.set(key, value); } }, dispatchEvent: () => true } });
  try {
    const created = saveBusinessProfile({ ...defaultBusiness, name: "New Studio", city: "Hyderabad" });
    assert.equal(created.verified, false);
    assert.throws(() => saveBusinessProfile({ ...created, name: " new studio ", city: "hyderabad" }));
    const edited = saveBusinessProfile({ ...defaultBusiness, name: "Updated existing studio" }, defaultBusiness.id);
    assert.equal(edited.verified, true);
    const before = storage.get("arixa-business-profiles");
    refuseWrites = true;
    assert.throws(() => saveBusinessProfile({ ...created, city: "Chennai" }, created.id));
    assert.equal(storage.get("arixa-business-profiles"), before);
    refuseWrites = false;
    assert.throws(() => saveBusinessProfile(created, "missing"));
    assert.equal(JSON.parse(storage.get("arixa-business-profiles")!).length, 2);
  } finally { if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow); else Reflect.deleteProperty(globalThis, "window"); }
});
