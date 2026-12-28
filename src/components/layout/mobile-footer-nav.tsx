"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ALL_NAV_ITEMS, findNavItem } from "@/config/navigation";
import { footerGroups } from "@/features/general/model";
import { titleOf, type NavLayout } from "@/features/navigation/model";
import { cn } from "@/lib/utils";

/** The pages in the footer when none are chosen in Settings › General. */
export const DEFAULT_FOOTER_PAGES = ["/quick-pay", "/dashboard", "/calendar", "/quick-pay/transactions", "/food", "/reminders", "/todo", "/notes", "/habits", "/sleep"];

/**
 * The phone footer: the pages chosen in Settings › General (or a few useful ones), as many at a time as chosen there. Those
 * shown share the width evenly, however few they are. Swipe left or right for the next ones; tap to open. Hidden from tablet width up, where the side navigator is.
 */
export function MobileFooterNav({ pages, perPage, layout, blocked }: { pages: readonly string[]; perPage: number; layout: NavLayout; blocked: readonly string[] }) {
  const pathname = usePathname();
  const known = new Map(ALL_NAV_ITEMS.map((i) => [i.href, i]));
  const items = (pages.length ? pages : DEFAULT_FOOTER_PAGES).filter((href) => known.has(href) && !blocked.includes(href)).map((href) => known.get(href)!);
  const sets = footerGroups(items, perPage);
  const current = findNavItem(pathname)?.href;
  const [set, setSet] = useState(() => Math.max(0, sets.findIndex((s) => s.some((i) => i.href === current))));
  const scroller = useRef<HTMLDivElement>(null);
  // Opens on the group that holds the page you are on.
  const startSet = useRef(set);
  useEffect(() => {
    const el = scroller.current;
    if (el && startSet.current > 0) el.scrollLeft = startSet.current * el.clientWidth;
  }, []);
  if (items.length === 0) return null;

  return (
    <nav aria-label="Page shortcuts" data-footer-nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-header/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <div
        ref={scroller}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={(e) => {
          const el = e.currentTarget;
          setSet(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
      >
        {sets.map((group, i) => (
          <ul key={i} className="flex w-full shrink-0 snap-start" aria-label={`Pages ${i * perPage + 1} to ${i * perPage + group.length}`}>
            {group.map((item) => {
              const Icon = item.icon;
              const active = item.href === current;
              return (
                <li key={item.href} className="min-w-0 flex-1">
                  <Link href={item.href} prefetch={item.href === "/quick-pay" ? true : undefined /* fetched in full ahead of time, so it opens at once */} aria-current={active ? "page" : undefined} className={cn("flex h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium", active ? "text-primary" : "text-muted-foreground")}>
                    <span className={cn("flex h-7 w-11 items-center justify-center rounded-full transition-colors", active && "bg-primary/15")}>
                      <Icon className="size-5" />
                    </span>
                    <span className="w-full truncate text-center">{titleOf(layout, item.href)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ))}
      </div>
      {sets.length > 1 ? (
        <div className="flex justify-center gap-1 pb-1" aria-hidden>
          {sets.map((_, i) => (
            <button
              key={i}
              type="button"
              tabIndex={-1}
              onClick={() => scroller.current?.scrollTo({ left: i * scroller.current.clientWidth, behavior: "smooth" })}
              className={cn("h-1.5 rounded-full transition-all", i === set ? "w-4 bg-primary" : "w-1.5 bg-muted-foreground/40")}
            />
          ))}
        </div>
      ) : null}
    </nav>
  );
}
