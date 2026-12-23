let scope="";
export function storageKey(key:string) {return scope?`arixa-business:${scope}:${key}`:key;}
export function setStorageScope(businessId:string) {scope=businessId;}
