import { phoneKey, validPhone, type Client } from "./workspace-data";

/** New checkouts/payments require a real client; historical invoices stay readable. */
export function requirePaymentClient(customer:{name:string;phone:string}|null|undefined,clients:readonly Client[]) {
  if(!customer||typeof customer.name!=="string"||!customer.name.trim()||typeof customer.phone!=="string"||!validPhone(customer.phone))throw new Error("Add or select a client with a valid mobile number before recording payment.");
  if(!clients.some(client=>client.archived!==true&&phoneKey(client.phone)===phoneKey(customer.phone)))throw new Error("This client is not in your client list. Add or select a client before recording payment.");
}
