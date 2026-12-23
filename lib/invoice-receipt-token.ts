import { SignJWT, jwtVerify } from "jose";

const issuer="arixa:invoice-receipt",audience="arixa:invoice-download";
function key(secret=process.env.AUTH_SECRET) {
  if(!secret||new TextEncoder().encode(secret).length<32)throw new Error("Configure a strong AUTH_SECRET before creating invoice links.");
  return new TextEncoder().encode(secret);
}
export async function receiptToken(receipt:{id:string;expiresAt:Date},secret?:string) {
  return new SignJWT({}).setProtectedHeader({alg:"HS256",typ:"JWT"}).setIssuer(issuer).setAudience(audience).setSubject(receipt.id).setExpirationTime(Math.floor(receipt.expiresAt.getTime()/1000)).sign(key(secret));
}
export async function verifyReceiptToken(token:string,secret?:string,now=new Date()) {
  if(token.length>1200)throw new Error("Invalid invoice link.");
  const {payload}=await jwtVerify(token,key(secret),{algorithms:["HS256"],issuer,audience,currentDate:now});
  if(typeof payload.sub!=="string"||!/^c[a-z0-9]{20,40}$/.test(payload.sub))throw new Error("Invalid invoice link.");
  return payload.sub;
}
