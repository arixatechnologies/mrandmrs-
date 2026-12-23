import { headers } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireSession } from "./session";
import { checkoutPath } from "@/lib/staff-access";
import { ApiError } from "@/lib/api";

export async function guardWorkspacePage(path:string) {
  if(!process.env.DATABASE_URL)return;
  await connection();
  let checkoutOnly=false;
  try {checkoutOnly=(await requireSession(await headers())).checkoutOnly;}
  catch(error){if(error instanceof ApiError&&[401,403].includes(error.status))redirect("/login");throw error;}
  if(checkoutOnly&&!checkoutPath(path))redirect("/sales/quick-sale");
}
