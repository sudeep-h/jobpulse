import type { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { getAuthEnv } from "@/lib/env";
import { errorResponse } from "@/lib/errors";

export async function GET(request: NextRequest) {
  try {
    getAuthEnv();
    return await handlers.GET(request);
  } catch (error) {
    return errorResponse(error, request.headers.get("x-request-id") ?? undefined);
  }
}

export async function POST(request: NextRequest) {
  try {
    getAuthEnv();
    return await handlers.POST(request);
  } catch (error) {
    return errorResponse(error, request.headers.get("x-request-id") ?? undefined);
  }
}
