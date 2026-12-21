import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";

/*
 * Readiness check: "can this pod serve real traffic right now?"
 *
 * Returns 503 while MongoDB cannot be reached, so Kubernetes stops sending
 * traffic to the pod (without restarting it) until the database is back.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await dbConnect();
    await mongoose.connection.db?.admin().ping();
    return NextResponse.json({ status: "ready" });
  } catch {
    return NextResponse.json({ status: "not ready" }, { status: 503 });
  }
}
