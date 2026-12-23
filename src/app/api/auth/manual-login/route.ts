import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientIp } from "@/lib/rate-limit";
import { checkCredentials } from "@/lib/auth/credentials";
import { isAndroidWebView } from "@/lib/android-webview";
import { getMaintenanceState } from "@/lib/maintenance";
import {
  ADMIN_MAINTENANCE_BYPASS_COOKIE,
  MANUAL_SESSION_COOKIE,
  MANUAL_SESSION_MAX_AGE_SECONDS,
  manualSessionCookieOptions
} from "@/lib/manual-session";

const ADMIN_ROLES = new Set(["ADMIN", "SUPER_ADMIN"]);

function base64Url(bytes: ArrayBuffer) {
  return Buffer.from(bytes)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

async function signAdminMaintenanceBypass(userId: string, expires: Date) {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) return null;

  const payload = `${userId}.${expires.getTime()}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${payload}.${base64Url(signature)}`;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const identifier = typeof body.identifier === "string" ? body.identifier.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    const result = await checkCredentials(identifier, password, clientIp(request.headers));
    if (!result.user) {
      if (result.code === "RATE_LIMITED") {
        return NextResponse.json({ error: "Muitas tentativas. Aguarde alguns minutos e tente de novo.", code: result.code }, { status: 429 });
      }
      if (result.code === "BLOCKED_STATUS") {
        return NextResponse.json({ error: "Acesso negado. Conta suspensa ou rejeitada.", code: result.code }, { status: 403 });
      }
      return NextResponse.json({ error: "Email ou senha invalidos.", code: result.code }, { status: 401 });
    }
    const { user } = result;

    const maintenance = getMaintenanceState();
    if (maintenance.active && !ADMIN_ROLES.has(user.role)) {
      return NextResponse.json(
        {
          error: maintenance.message ?? "A Liga Zikachu esta em manutencao. Tente novamente mais tarde.",
          code: "MAINTENANCE",
          until: maintenance.until?.toISOString() ?? null,
        },
        {
          status: 503,
          headers: { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" },
        },
      );
    }

    const expires = new Date(Date.now() + MANUAL_SESSION_MAX_AGE_SECONDS * 1000);
    const sessionToken = crypto.randomUUID();
    await prisma.session.create({
      data: {
        sessionToken,
        userId: user.id,
        expires
      }
    });

    const response = NextResponse.json({
      success: true,
      ...(isAndroidWebView(request.headers.get("user-agent")) ? { sessionToken } : {}),
    });
    const secure = new URL(request.url).protocol === "https:";
    response.cookies.set(
      MANUAL_SESSION_COOKIE,
      sessionToken,
      manualSessionCookieOptions(secure)
    );

    if (ADMIN_ROLES.has(user.role)) {
      const bypassToken = await signAdminMaintenanceBypass(user.id, expires);
      if (bypassToken) {
        response.cookies.set(ADMIN_MAINTENANCE_BYPASS_COOKIE, bypassToken, {
          ...manualSessionCookieOptions(secure),
          maxAge: MANUAL_SESSION_MAX_AGE_SECONDS,
        });
      }
    }

    return response;
  } catch (error) {
    console.error("[ManualLogin] erro inesperado", error);
    return NextResponse.json({ error: "Erro interno no login manual.", code: "INTERNAL_ERROR" }, { status: 500 });
  }
}
