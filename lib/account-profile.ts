export type AccountProfile = { name:string; email:string; updatedAt:string };
export type AccountProfileInput = AccountProfile & { currentPassword?:string };
export const accountProfileChangedEvent='arixa-account-profile-updated';

export function accountProfileInput(value:unknown):AccountProfileInput {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Enter your account name and email.');
  const row=value as Record<string,unknown>;
  if(Object.keys(row).some(key=>!['name','email','updatedAt','currentPassword'].includes(key)))throw new Error('Only your account name and email can be edited here.');
  if(typeof row.name!=='string'||!row.name.trim()||row.name.trim().length>100||/\p{Cc}/u.test(row.name))throw new Error('Enter a name with 1–100 characters.');
  if(typeof row.email!=='string'||row.email.trim().length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email.trim()))throw new Error('Enter a valid login email address.');
  if(typeof row.updatedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(row.updatedAt)||!Number.isFinite(Date.parse(row.updatedAt)))throw new Error('Reload your profile before saving.');
  if(row.currentPassword!==undefined&&(typeof row.currentPassword!=='string'||row.currentPassword.length>128))throw new Error('Enter your current password.');
  return {name:row.name.trim(),email:row.email.trim().toLowerCase(),updatedAt:row.updatedAt,...(typeof row.currentPassword==='string'?{currentPassword:row.currentPassword}:{})};
}
