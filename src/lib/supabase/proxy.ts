import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicEnv } from "@/lib/env";
import { SESSION_ONLY_COOKIE, applySessionPreference } from "./session-cookies";

/** The page being opened, passed to the server so it can check the user's plan allows it. */
export const PATH_HEADER = "x-rikash-path";

/**
 * Refreshes the Supabase session cookie on every request and reports whether the visitor
 * holds a valid session. This is an optimistic check for redirects only: authorisation
 * decisions are made again on the server with `getCurrentUser()` (which verifies with Supabase).
 */
export async function updateSession(request: NextRequest) {
  // Built fresh each time so refreshed session cookies (written onto the request) are passed on too.
  const next = () => {
    const headers = new Headers(request.headers);
    headers.set(PATH_HEADER, request.nextUrl.pathname);
    return NextResponse.next({ request: { headers } });
  };
  let response = next();
  const { supabaseUrl, supabaseKey } = getPublicEnv();
  const sessionOnly = request.cookies.get(SESSION_ONLY_COOKIE)?.value === "1";

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = next();
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, applySessionPreference(value, options, sessionOnly));
        }
      },
    },
  });

  let isAuthenticated = false;
  try {
    const { data } = await supabase.auth.getClaims();
    isAuthenticated = Boolean(data?.claims);
  } catch {
    isAuthenticated = false;
  }

  return { response: () => response, isAuthenticated };
}
