export function displayDate(date:string) {
  if(/^\d{4}-\d{2}$/.test(date))return new Date(date+"-01T00:00:00Z").toLocaleDateString("en-GB",{month:"short",year:"numeric",timeZone:"UTC"});
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return date;
  const value=new Date(date+"T00:00:00Z");
  return Number.isFinite(value.getTime())?value.toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}):date;
}
