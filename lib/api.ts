import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { databaseFailure } from "./database-errors";
import { isSerializationFailure } from "./transaction-retry";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function errorResponse(error: unknown) {
  if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  if(error instanceof SyntaxError)return NextResponse.json({error:"Invalid JSON request."},{status:400});
  if(error instanceof ZodError)return NextResponse.json({error:"Invalid input. Check the required fields."},{status:422});
  if(isSerializationFailure(error))return NextResponse.json({error:"Another request changed the data. Retry the operation; your previous data was not overwritten.",code:"DATABASE_WRITE_CONFLICT"},{status:409,headers:{"Cache-Control":"no-store"}});
  const database = databaseFailure(error, process.env.DATABASE_URL);
  if (database) {
    if (database.code === "DATABASE_BUSY") console.warn("Database request deferred:", database.code);
    else console.error("Database request failed:", database.code);
    return NextResponse.json({ error: database.message, code: database.code }, { status: database.status, headers: { "Cache-Control": "no-store", ...(database.retryAfter ? { "Retry-After": String(database.retryAfter) } : {}) } });
  }
  console.error(error);
  return NextResponse.json({ error: "An unexpected error occurred." }, { status: 500 });
}
