import { redirect } from "next/navigation";
import { ALL_NAV_ITEMS } from "@/config/navigation";
import { getGeneral } from "@/features/general/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

// The proxy sends signed-out visitors to /login before they get here. Signed in, you land on the page chosen in Settings > General.
export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { landingPage } = await getGeneral(getPrisma(), user.id);
  redirect(ALL_NAV_ITEMS.some((i) => i.href === landingPage) ? landingPage : "/quick-pay");
}
