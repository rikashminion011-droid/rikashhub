"use client";

import { Search, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ManagedUser, Role, Status } from "../server/admin";
import type { UserActionResult } from "../types";
import { CopyButton } from "./copy-button";

const ROLE_LABEL: Record<Role, string> = { ADMIN: "Admin", VIP: "VIP", USER: "User" };
const ROLE_TONE: Record<Role, string> = { ADMIN: "bg-violet-100 text-violet-800", VIP: "bg-amber-100 text-amber-800", USER: "bg-slate-100 text-slate-700" };
const ROLE_CHOICES = (["ADMIN", "VIP", "USER"] as const).map((value) => ({ value, label: ROLE_LABEL[value] }));
type Filter = "ALL" | Role | "SUSPENDED";

const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/**
 * Every account in the app, for the admin: name, email and ID, the role (Admin, VIP, User) and whether it is open or
 * suspended. Each user's own money and records stay private to them and are never shown here.
 */
export function UsersManager({ meId, initial, manage }: { meId: string; initial: ManagedUser[]; manage: (raw: { userId: string; role?: Role; status?: Status }) => Promise<UserActionResult<{ users: ManagedUser[] }>> }) {
  const [users, setUsers] = useState(initial);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [q, setQ] = useState("");
  const [confirm, setConfirm] = useState<{ user: ManagedUser; status: Status } | null>(null);

  async function run(raw: { userId: string; role?: Role; status?: Status }, done: string): Promise<string | null> {
    const r = await manage(raw);
    if (!r.ok) {
      toast.error(r.error);
      return r.error;
    }
    setUsers(r.users);
    toast.success(done);
    return null;
  }

  const count = (f: Filter) => users.filter((u) => (f === "ALL" ? true : f === "SUSPENDED" ? u.status === "SUSPENDED" : u.role === f)).length;
  const needle = q.trim().toLowerCase();
  const shown = users.filter((u) => (filter === "ALL" ? true : filter === "SUSPENDED" ? u.status === "SUSPENDED" : u.role === filter) && (!needle || [u.email, u.name ?? "", u.id].some((x) => x.toLowerCase().includes(needle))));
  const chips: { id: Filter; label: string }[] = [
    { id: "ALL", label: "All" },
    { id: "ADMIN", label: "Admin" },
    { id: "VIP", label: "VIP" },
    { id: "USER", label: "User" },
    { id: "SUSPENDED", label: "Suspended" },
  ];

  return (
    <section className="space-y-3" aria-label="Users">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto flex items-center gap-2 text-base font-semibold">
          <ShieldCheck className="size-5 text-violet-600" aria-hidden /> Users
        </h2>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or ID" aria-label="Search users" className="h-10 w-full rounded-lg border border-input bg-background pr-3 pl-9 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm" />
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {chips.map((c) => (
          <button key={c.id} type="button" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)} className={cn("h-9 rounded-full border px-3 text-sm font-medium", filter === c.id ? "border-primary bg-primary/10 text-primary" : "border-input hover:bg-muted")}>
            {c.label} <span className="tabular-nums text-muted-foreground">{count(c.id)}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Each user sees only their own banks, transactions and records. New users start with an empty account.</p>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">No users here.</p>
      ) : (
        <ul className="space-y-2">
          {shown.map((u) => {
            const me = u.id === meId;
            const suspended = u.status === "SUSPENDED";
            return (
              <li key={u.id} className={cn("rounded-xl border bg-card p-3", suspended && "border-red-200 bg-red-50/40")}>
                <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold">{u.name ?? u.email.split("@")[0]}</span>
                      <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium", ROLE_TONE[u.role])}>{ROLE_LABEL[u.role]}</span>
                      <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium", suspended ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700")}>{suspended ? "Suspended" : "Active"}</span>
                      {me ? <span className="text-xs text-muted-foreground">(you)</span> : null}
                    </div>
                    <p className="truncate text-sm text-muted-foreground">{u.email}</p>
                    <p className="mt-1 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                      <span className="shrink-0">ID</span>
                      <code className="truncate font-mono">{u.id}</code>
                      <CopyButton value={u.id} label="Copy user ID" />
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Joined {dateOf(u.joinedAt)}
                      {u.statusChangedAt ? ` · ${suspended ? "suspended" : "opened"} ${dateOf(u.statusChangedAt)}` : ""}
                    </p>
                  </div>
                  {me ? null : (
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                      <ChoiceControl label={`Role of ${u.email}`} value={u.role} choices={ROLE_CHOICES} size="sm" onChange={(role) => void run({ userId: u.id, role }, `${u.email} is now ${ROLE_LABEL[role]}.`)} />
                      <Button size="sm" variant={suspended ? "default" : "outline"} className={cn(!suspended && "text-destructive")} onClick={() => setConfirm({ user: u, status: suspended ? "ACTIVE" : "SUSPENDED" })}>
                        {suspended ? "Open account" : "Suspend"}
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.status === "SUSPENDED" ? "Suspend this account?" : "Open this account again?"}
        description={confirm ? (confirm.status === "SUSPENDED" ? `${confirm.user.email} will be shut out of the app at once. Their records are kept, and you can open the account again later.` : `${confirm.user.email} can use the app again, with all their records.`) : ""}
        confirmLabel={confirm?.status === "SUSPENDED" ? "Suspend" : "Open account"}
        onConfirm={async () => (confirm ? run({ userId: confirm.user.id, status: confirm.status }, confirm.status === "SUSPENDED" ? "Account suspended." : "Account opened.") : null)}
      />
    </section>
  );
}
