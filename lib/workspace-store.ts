"use client";

import { storageKey } from "./storage-scope";

import { useCallback, useSyncExternalStore, type SetStateAction } from "react";
import { initialCollections, validateCollection, type WorkspaceCollections } from "./workspace-data";
import { indiaDate } from "./transactions";

const eventName="arixa-workspace-change";
const cache=new Map<string,{raw:string|null;value:unknown}>();
export function workspaceError(error:unknown) {window.dispatchEvent(new CustomEvent("arixa-workspace-error",{detail:error instanceof Error?error.message:"Could not save changes. Your previous data is unchanged."}));}
export function readCollection<K extends keyof WorkspaceCollections>(key:K):WorkspaceCollections[K] {
  if(typeof window==="undefined")return initialCollections[key];
  const raw=window.localStorage.getItem(storageKey(`arixa-data:${key}`));
  if(cache.get(key)?.raw===raw)return cache.get(key)!.value as WorkspaceCollections[K];
  const value=raw?JSON.parse(raw):initialCollections[key];
  validateCollection(key,value);
  cache.set(key,{raw,value});
  return value;
}
export function writeCollection<K extends keyof WorkspaceCollections>(key:K,action:SetStateAction<WorkspaceCollections[K]>) {
  const current=readCollection(key);
  const next=typeof action==="function"?(action as (value:WorkspaceCollections[K])=>WorkspaceCollections[K])(current):action;
  validateCollection(key,next);
  const raw=JSON.stringify(next);
  window.localStorage.setItem(storageKey(`arixa-data:${key}`),raw);
  cache.set(key,{raw,value:JSON.parse(raw)});
  window.dispatchEvent(new Event(eventName));
}
function subscribe(listener:()=>void) {
  window.addEventListener(eventName,listener);window.addEventListener("storage",listener);
  return ()=>{window.removeEventListener(eventName,listener);window.removeEventListener("storage",listener);};
}
export function useWorkspaceData<K extends keyof WorkspaceCollections>(key:K) {
  const snapshot=useCallback(()=>{try{return readCollection(key);}catch{return initialCollections[key];}},[key]);
  const server=useCallback(()=>initialCollections[key],[key]);
  const value=useSyncExternalStore(subscribe,snapshot,server);
  const setValue=useCallback((action:SetStateAction<WorkspaceCollections[K]>)=>{try{writeCollection(key,action);return true;}catch(error){workspaceError(error);return false;}},[key]);
  return [value,setValue] as const;
}
function subscribeDate(listener:()=>void) {queueMicrotask(listener);const timer=window.setInterval(listener,60_000);return()=>window.clearInterval(timer);}
export function useToday() {return useSyncExternalStore(subscribeDate,()=>indiaDate(new Date().toISOString()),()=>"");}
