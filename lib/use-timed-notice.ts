"use client";
import { useCallback, useEffect, useState } from "react";

export function useTimedNotice(delay=3000) {
  const [notice,setNotice]=useState({message:"",revision:0});
  const notify=useCallback((message:string)=>setNotice(current=>({message,revision:current.revision+1})),[]);
  useEffect(()=>{if(!notice.message)return;const timer=setTimeout(()=>setNotice(current=>current.revision===notice.revision?{...current,message:""}:current),delay);return()=>clearTimeout(timer);},[notice,delay]);
  return [notice.message,notify] as const;
}
