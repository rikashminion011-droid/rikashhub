import { NextResponse } from "next/server";
import { z } from "zod";
import { readFile } from "@/features/hub/server/service";
import { getCurrentUser, isSuspended } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

/** One of your own uploaded files. Nobody else can open it, even with its address. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || (await isSuspended(user.id))) return NextResponse.json({ error: "Sign in to My Hub." }, { status: 401 });
  const id = z.uuid().safeParse((await params).id);
  const file = id.success ? await readFile(getPrisma(), user.id, id.data) : null;
  if (!file) return NextResponse.json({ error: "That file no longer exists." }, { status: 404 });
  return new NextResponse(new Uint8Array(file.content), {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      // A file never changes under its address, and only this browser may keep it.
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
