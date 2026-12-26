import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

/** Paths reachable without a session (/play is the Break games with no records in it, kept for when there is no internet). Cron endpoints authenticate themselves with CRON_SECRET; /api/app checks the session itself, so the phone widgets get an answer they can read instead of the sign-in page. */
const PUBLIC_PATHS = ["/login", "/signup", "/forgot-password", "/auth", "/api/cron", "/api/app", "/play"];
const AUTH_PAGES = ["/login", "/signup"];

function matches(pathname: string, paths: readonly string[]) {
  return paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function proxy(request: NextRequest) {
  const { response, isAuthenticated } = await updateSession(request);
  const { pathname, search } = request.nextUrl;

  const redirectTo = (path: string, params?: Record<string, string>) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    for (const [key, value] of Object.entries(params ?? {})) url.searchParams.set(key, value);
    const redirect = NextResponse.redirect(url);
    // Carry over any refreshed session cookies.
    for (const cookie of response().cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  };

  if (!isAuthenticated && !matches(pathname, PUBLIC_PATHS)) {
    return redirectTo("/login", pathname === "/" ? undefined : { next: `${pathname}${search}` });
  }
  if (isAuthenticated && matches(pathname, AUTH_PAGES)) {
    return redirectTo("/");
  }
  return response();
}

export const config = {
  // The files that make this an installable app are public too: phones fetch them without signing in.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest$|sw\\.js$|offline\\.html$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
