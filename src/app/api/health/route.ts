import { NextResponse } from "next/server";

/*
 * Liveness check: "is the Node.js process alive and serving requests?"
 *
 * It deliberately does NOT check MongoDB. If the database is down,
 * restarting the app pods (which is what a failed liveness probe does)
 * would not fix anything.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ status: "ok" });
}
