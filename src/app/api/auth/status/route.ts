import { NextResponse } from "next/server";
import { isAuthEnabled, isRequestAuthenticated } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return NextResponse.json(
    {
      authEnabled: isAuthEnabled(),
      authenticated: isRequestAuthenticated(request),
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
