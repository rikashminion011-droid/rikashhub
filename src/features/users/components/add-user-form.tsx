"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { AdminData } from "../actions";
import type { Tier } from "../server/admin";
import type { UserActionResult } from "../types";
import { EMPTY_USER, UserForm, toPayload } from "./user-form";

export function AddUserForm({ tiers, create }: { tiers: Tier[]; create: (raw: unknown) => Promise<UserActionResult<{ data: AdminData }>> }) {
  const router = useRouter();
  return (
    <UserForm
      mode="add"
      initial={EMPTY_USER}
      tiers={tiers}
      submitLabel="Save user"
      onCancel={() => router.push("/user")}
      onSubmit={async (v) => {
        const r = await create({ ...toPayload(v), loginId: v.loginId, email: v.email.trim() || null, password: v.password });
        if (!r.ok) return r.error;
        toast.success(`${v.name.trim()} added. They sign in with User ID ${v.loginId.trim().toLowerCase()}.`);
        router.push("/user");
        router.refresh();
        return null;
      }}
    />
  );
}
