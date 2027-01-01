"use client";

import { Download, Loader2, LogOut, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logout } from "@/features/auth/actions";
import { APP_FILE, deviceOf, useInstalled } from "@/features/install-app/install";
import { InstallHelp } from "@/features/install-app/install-help";

function initialsOf(name: string | null, email: string) {
  const source = (name ?? email).trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const letters = (parts[0]?.[0] ?? "?") + (parts.length > 1 ? (parts[1]?.[0] ?? "") : "");
  return letters.toUpperCase();
}

export function UserMenu({ name, email }: { name: string | null; email: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const inApp = useInstalled();
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className="rounded-full" aria-label="Account menu" />}
      >
        <Avatar className="size-8">
          <AvatarFallback className="text-xs font-medium">{initialsOf(name, email)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="sr-only">Signed in as</DropdownMenuLabel>
          {/* Clicking your name opens your own account: details, plan and password. */}
          <DropdownMenuItem className="items-start py-1.5" onClick={() => router.push("/user/account")}>
            <UserRound className="mt-0.5" />
            <span className="min-w-0 space-y-0.5">
              <span className="block truncate text-sm font-medium text-foreground">{name || "Your account"}</span>
              <span className="block truncate text-xs font-normal text-muted-foreground">{email}</span>
            </span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {/* Gone once My Hub is open as an app. */}
        {inApp ? null : (
          <DropdownMenuItem
            onClick={async () => {
              // An iPhone cannot open an Android app file: it gets the steps for the home screen.
              if (deviceOf(navigator.userAgent, navigator.maxTouchPoints) === "ios") return setHelpOpen(true);
              const link = document.createElement("a");
              link.href = APP_FILE;
              link.download = "My-Hub.apk";
              link.click();
              toast.success("The app file is downloading.", { description: "Open it on an Android phone and press Install." });
            }}
          >
            <Download />
            Install app
          </DropdownMenuItem>
        )}
        <DropdownMenuItem disabled={pending} onClick={() => startTransition(() => logout())}>
          {pending ? <Loader2 className="animate-spin" /> : <LogOut />}
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <InstallHelp open={helpOpen} onOpenChange={setHelpOpen} />
    </>
  );
}
