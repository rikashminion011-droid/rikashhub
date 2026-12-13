import { redirect } from "next/navigation";

/** Food Profiles is part of Monthly Food Tracking now (its profile dropdown): old links land there. */
export default async function FoodProfilesPage({ searchParams }: PageProps<"/food-profiles">) {
  const params = await searchParams;
  const profile = typeof params.profile === "string" && /^[0-9a-f-]{36}$/i.test(params.profile) ? params.profile : null;
  redirect(profile ? `/food?profile=${profile}` : "/food");
}
