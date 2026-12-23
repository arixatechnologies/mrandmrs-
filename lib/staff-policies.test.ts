import assert from "node:assert/strict";
import { test } from "node:test";
import { businessClosureOnDate, commissionItemAmount, commissionItemBase, reorderTimeOffTypes, validateClosedDates, validateCommissionProfile, validateTimeOffType, type CommissionProfile } from "./staff-policies";
import { validateCollection, type Appointment, type StaffSetting } from "./workspace-data";
import { emptyScheduleDays, scheduleTotalLabel, staffWorkingDaysForWeek, validateStaffTimeOff } from "./staff-schedule";
import { validateBusinessBookingDate } from "./appointments";
import { validateSnapshot } from "./workspace-snapshot";

const closed: StaffSetting = { id: 1, kind: "Business Closed Dates", name: "Holiday", value: "", closedDates: { startDate: "2026-11-26", endDate: "2026-11-27", description: "Holiday" } };
const type: StaffSetting = { id: 2, kind: "Time off type", name: "Leave", value: "Leave", timeOffType: { name: "Leave" } };
const profile: CommissionProfile = { name: "Standard", mode: "item", includingTax: false, rates: [{ category: "services", itemId: 1, type: "percent", value: 10 }, { category: "products", itemId: 1, type: "fixed", value: 25 }] };

test("closed dates validate real inclusive ranges, descriptions and overlaps", () => {
  assert.deepEqual(validateClosedDates({ startDate: "2026-11-26", endDate: "2026-11-27", description: " Holiday " }), closed.closedDates);
  assert.equal(businessClosureOnDate([closed], "2026-11-26"), closed);
  assert.equal(businessClosureOnDate([closed], "2026-11-27"), closed);
  assert.equal(businessClosureOnDate([closed], "2026-11-28"), undefined);
  for (const input of [{ ...closed.closedDates!, startDate: "" }, { ...closed.closedDates!, endDate: "2026-02-30" }, { ...closed.closedDates!, endDate: "2026-11-25" }, { ...closed.closedDates!, description: " " }]) assert.throws(() => validateClosedDates(input));
  assert.throws(() => validateClosedDates({ ...closed.closedDates!, startDate: "2026-11-27", endDate: "2026-11-28" }, [closed]), /overlap/);
  validateClosedDates(closed.closedDates!, [closed], 1);
});
test("business closures remove working hours without overwriting regular schedules", () => {
  const regular: StaffSetting = { id: 3, kind: "Schedule", name: "Staff", value: "", schedule: { staffId: 1, weekStart: "2026-11-23", repeat: true, days: emptyScheduleDays().map(() => ({ working: true, startTime: "09:00", endTime: "17:30" })) } };
  assert.equal(scheduleTotalLabel(staffWorkingDaysForWeek([regular, closed], 1, "2026-11-23")), "42 hrs : 30 mins");
  assert.equal(scheduleTotalLabel(regular.schedule!.days), "59 hrs : 30 mins");
  assert.equal(scheduleTotalLabel(staffWorkingDaysForWeek([regular], 1, "2026-11-23")), "59 hrs : 30 mins");
});
test("commission previews handle percentage, fixed amounts, tax and rounding", () => {
  const item = { id: 1, name: "Product", category: "Retail", price: 250, taxRate: 18 };
  assert.equal(commissionItemBase(item, true), 295);
  assert.equal(commissionItemAmount(item, { itemId: 1, category: "products", type: "percent", value: 10 }, false), 25);
  assert.equal(commissionItemAmount(item, { itemId: 1, category: "products", type: "percent", value: 10 }, true), 29.5);
  assert.equal(commissionItemAmount(item, { itemId: 1, category: "products", type: "fixed", value: 25 }, true), 25);
  assert.equal(commissionItemAmount({ ...item, price: 99 }, { itemId: 1, category: "products", type: "percent", value: 7.5 }, false), 7.43);
});
test("commission profile validation preserves category-specific rules and validates targets", () => {
  assert.deepEqual(validateCommissionProfile(profile), profile);
  const existing: StaffSetting = { id: 4, kind: "Commission Profile", name: profile.name, value: "", commissionProfile: profile };
  assert.throws(() => validateCommissionProfile({ ...profile, name: " standard " }, [existing]), /already exists/);
  validateCommissionProfile(profile, [existing], 4);
  for (const input of [{ ...profile, name: "" }, { ...profile, rates: [profile.rates[0], profile.rates[0]] }, { ...profile, rates: [{ ...profile.rates[0], value: 101 }] }, { ...profile, rates: [{ ...profile.rates[0], value: NaN }] }, { ...profile, rates: [{ ...profile.rates[0], value: 1.001 }] }]) assert.throws(() => validateCommissionProfile(input));
  assert.throws(() => validateCommissionProfile({ ...profile, mode: "target" }));
  const target = validateCommissionProfile({ ...profile, mode: "target", target: { amount: 10000, category: "all", type: "percent", value: 5 } });
  assert.equal(target.target!.amount, 10000);
});
test("time-off types validate uniqueness, preserve other settings when reordered and link to saved leave", () => {
  const other: StaffSetting = { id: 3, kind: "Time off type", name: "Permission", value: "", timeOffType: { name: "Permission" } };
  assert.throws(() => validateTimeOffType({ name: " leave " }, [type]), /already exists/);
  assert.throws(() => validateTimeOffType({ name: "" }));
  assert.deepEqual(validateTimeOffType({ name: " Family errand ", category: "Permission" }), { name: "Family errand", category: "Permission" });
  assert.throws(() => validateTimeOffType({ name: "Other", category: "Other" as "Leave" }));
  validateTimeOffType({ name: "Leave" }, [type], 2);
  assert.deepEqual(reorderTimeOffTypes([type, closed, other], 3, 2), [other, closed, type]);
  const timeOff = { staffId: 1, startDate: "2026-11-28", endDate: "2026-11-28", reason: "Family", typeId: 2, typeName: "Leave" };
  assert.equal(validateStaffTimeOff(timeOff, [type]).typeId, 2);
  assert.throws(() => validateStaffTimeOff(timeOff, []), /available/);
});
test("snapshot validation rejects malformed staff policies while retaining legacy notes", () => {
  validateCollection("staffSettings", [closed, type, { id: 4, kind: "Commission Profile", name: profile.name, value: "", commissionProfile: profile }, { id: 5, kind: "Business Closed Dates", name: "Legacy", value: "Old note" }]);
  for (const record of [{ ...closed, closedDates: null }, { ...type, timeOffType: { name: "Mismatch" } }, { id: 4, kind: "Commission Profile", name: "Wrong name", value: "", commissionProfile: profile }]) assert.throws(() => validateCollection("staffSettings", [record]));
  const timeOff: StaffSetting = { id: 8, kind: "Time off", name: "Staff", value: "", timeOff: { staffId: 1, startDate: "2026-11-28", endDate: "2026-11-28", reason: "", typeId: 2, typeName: "Leave" } };
  validateCollection("staffSettings", [type, timeOff]);
  assert.throws(() => validateCollection("staffSettings", [timeOff]));
});
test("closures block new or rescheduled bookings without retroactively cancelling existing appointments", () => {
  const appointment: Appointment = { id: 1, date: "2026-11-26", staffId: "1", time: "09:00", client: "Client", service: "Service", duration: 30, status: "Booked" };
  assert.throws(() => validateBusinessBookingDate(appointment, [closed]), /business is closed/);
  validateBusinessBookingDate(appointment, [closed], appointment);
  assert.throws(() => validateBusinessBookingDate({ ...appointment, time: "10:00" }, [closed], appointment));
  validateBusinessBookingDate({ ...appointment, status: "Cancelled" }, [closed], appointment);
  const previous = { "arixa-data:appointments": [appointment], "arixa-data:staffSettings": [] };
  validateSnapshot({ ...previous, "arixa-data:staffSettings": [closed] }, previous);
  assert.doesNotThrow(()=>validateSnapshot({...previous,"arixa-data:staffSettings":[closed]}),"Persisted appointments remain readable after a closure is added");
  assert.throws(()=>validateSnapshot({...previous,"arixa-data:staffSettings":[closed]}, {}, true),/business is closed/,"A new write cannot bypass booking policies");
  assert.throws(() => validateSnapshot({ ...previous, "arixa-data:staffSettings": [closed], "arixa-data:appointments": [{ ...appointment, time: "10:00" }] }, previous));
});

test("workspace bootstrap and polling preserve existing bookings after staff leave without permitting new or moved bookings",()=>{
 const appointment:Appointment={id:1,date:"2026-12-21",staffId:"1",time:"09:00",client:"Client",service:"Haircut",duration:30,status:"Booked"};
 const previous={"arixa-data:appointments":[appointment],"arixa-data:staffSettings":[]};
 const leave:StaffSetting={id:1,kind:"Time off",name:"Leave",value:"",timeOff:{staffId:1,startDate:appointment.date,endDate:appointment.date,reason:"Leave"}};
 const saved={...previous,"arixa-data:staffSettings":[leave]},before=structuredClone(saved);
 assert.doesNotThrow(()=>validateSnapshot(saved,previous));
 assert.doesNotThrow(()=>validateSnapshot(saved));assert.deepEqual(saved,before,"Loading never rewrites booked appointments");
 assert.doesNotThrow(()=>validateSnapshot(saved,saved,true),"Unrelated saves preserve the old booking");
 assert.throws(()=>validateSnapshot({...saved,"arixa-data:appointments":[{...appointment,id:2}]},{"arixa-data:appointments":[],"arixa-data:staffSettings":[leave]},true),/blocked time/);
 assert.throws(()=>validateSnapshot({...saved,"arixa-data:appointments":[{...appointment,time:"10:00"}]},saved,true),/blocked time/);
});
