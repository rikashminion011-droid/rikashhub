"use client";

import { Menu, PanelLeftOpen } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { findNavItem } from "@/config/navigation";
import type { NavActions } from "@/features/navigation/actions";
import { NavCustomizer } from "@/features/navigation/components/nav-customizer";
import { titleOf, type NavLayout } from "@/features/navigation/model";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import { NAV_OPEN_COOKIE } from "./nav-cookie";
import { SidebarContent } from "./sidebar-nav";
import { UserMenu } from "./user-menu";
import { MobileFooterNav } from "./mobile-footer-nav";
import { LiveClock, ThemeModeSync, ThemeToggle } from "./header-tools";
import type { GeneralSettings } from "@/features/general/model";
import { AssistantWidget } from "@/features/assistant/components/assistant-widget";

/**
 * From tablet width up the side navigator sits beside the page: opening it narrows the page, closing it gives the width
 * back, and the choice is remembered. On a phone the menu button opens it as a drawer over the page.
 */
export function AppShell({
  user,
  navLayout,
  navOpen = true,
  blocked = [],
  navActions,
  headerExtra,
  general,
  children,
}: {
  user: { name: string | null; email: string };
  /** The side navigator as this user arranged it. */
  navLayout: NavLayout;
  /** Whether the side navigator was left open on a wide screen. */
  navOpen?: boolean;
  /** Pages outside the user's plan: not shown in the menu. */
  blocked?: readonly string[];
  navActions: NavActions;
  /** Shown in the header just before the user menu (Update Balance). */
  headerExtra?: ReactNode;
  /** Settings > General: light or dark mode, the clock's format, your logo and whether the Assistant starts on. */
  general: Pick<GeneralSettings, "theme" | "dateFormat" | "timeFormat" | "showSeconds" | "logo" | "assistantDefault" | "footerPages" | "footerPerPage">;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { mobileNavOpen, setMobileNavOpen } = useUiStore();
  const current = findNavItem(pathname);
  // The saved layout, updated the moment a change is saved in the Customize editor.
  const [layout, setLayout] = useState(navLayout);
  const [customizing, setCustomizing] = useState(false);

  const [open, setOpenState] = useState(navOpen);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    document.cookie = `${NAV_OPEN_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  };

  return (
    // On a phone the footer takes 4.5rem at the bottom: pages leave room for it (--footer-h), and full-height views subtract it.
    <div className="flex min-h-dvh [--footer-h:4.5rem] md:[--footer-h:0px]">
      {/* Tablets and wider: the navigator takes its own column, so the page beside it narrows instead of being covered */}
      <div
        data-open={open}
        className="sticky top-0 hidden h-dvh w-0 shrink-0 overflow-hidden transition-[width] duration-200 ease-out data-[open=true]:w-64 md:block"
      >
        <aside aria-label="Navigation" inert={!open} className="h-full w-64 border-r bg-sidebar text-sidebar-foreground">
          <SidebarContent logo={general.logo} layout={layout} blocked={blocked} onCustomize={() => setCustomizing(true)} onClose={() => setOpen(false)} />
        </aside>
      </div>

      {/* Closed: a small tab at the bottom of the left edge opens it again, like the button in the header */}
      {open ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Show navigation"
          title="Show navigation"
          className="fixed bottom-1.5 left-0 z-30 hidden h-8 w-7 items-center justify-center rounded-r-lg border border-l-0 bg-sidebar text-muted-foreground shadow-sm transition-colors outline-none hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-ring/50 md:flex"
        >
          <PanelLeftOpen className="size-4" aria-hidden />
        </button>
      )}

      {/* Phones: a drawer over the page */}
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="left" showCloseButton={false} className="w-72 bg-sidebar p-0 text-sidebar-foreground">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarContent
            logo={general.logo}
            blocked={blocked}
            layout={layout}
            onNavigate={() => setMobileNavOpen(false)}
            onCustomize={() => {
              setMobileNavOpen(false);
              setCustomizing(true);
            }}
          />
        </SheetContent>
      </Sheet>

      <ThemeModeSync theme={general.theme} />
      <AssistantWidget defaultShown={general.assistantDefault} />
      <NavCustomizer open={customizing} onOpenChange={setCustomizing} layout={layout} actions={navActions} onSaved={setLayout} />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-header/90 px-4 backdrop-blur sm:px-6">
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}>
            <Menu />
          </Button>
          {/* Hidden from here while the navigator is open: its own buttons close it */}
          {open ? null : (
            <Button variant="ghost" size="icon" className="hidden md:inline-flex" aria-label="Show navigation" title="Show navigation" onClick={() => setOpen(true)}>
              <PanelLeftOpen />
            </Button>
          )}
          <p className="truncate text-sm font-medium">{current ? titleOf(layout, current.href) : "My Hub"}</p>
          <div className="ml-auto flex min-w-0 items-center gap-1">
            <LiveClock format={general} />
            {headerExtra}
            <ThemeToggle theme={general.theme} />
            <UserMenu name={user.name} email={user.email} />
          </div>
        </header>

        {/* Quick Pay (Quick Entry, Transaction History, Add Bulk…) uses the full width: only a hair of space is left at the edges so boxes never touch the screen. Transaction History also ends right under its page bar. */}
        <main className={cn("w-full flex-1", (pathname.startsWith("/quick-pay") || pathname.startsWith("/bank-statement")) ? "px-1 py-3 lg:py-5" : "mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8", pathname === "/quick-pay/transactions" ? "pb-[calc(var(--footer-h)+0.5rem)] md:pb-2 lg:pb-2" : "pb-[calc(var(--footer-h)+1.25rem)] md:pb-5 lg:pb-8")}>{children}</main>
        <MobileFooterNav pages={general.footerPages} perPage={general.footerPerPage} layout={layout} blocked={blocked} />
      </div>
    </div>
  );
}
