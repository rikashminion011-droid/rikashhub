"use client";

import { PanelLeftClose, Pencil } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/shared/logo";
import { ALL_NAV_ITEMS, findNavItem } from "@/config/navigation";
import { visibleSections, type NavLayout } from "@/features/navigation/model";
import { cn } from "@/lib/utils";
import { AssistantToggle } from "@/features/assistant/components/assistant-toggle";

const BY_HREF = new Map(ALL_NAV_ITEMS.map((i) => [i.href, i]));

function NavLink({ id, title, pathname, onNavigate }: { id: string; title: string; pathname: string; onNavigate?: () => void }) {
  const item = BY_HREF.get(id);
  if (!item) return null;
  const Icon = item.icon;
  // Only the most specific item is highlighted (Transaction History, not Quick Entry as well).
  const active = findNavItem(pathname)?.href === id;
  return (
    <li>
      <Link
        href={id}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
        )}
      >
        <Icon className={cn("size-4 shrink-0", active && "text-primary")} aria-hidden />
        <span className="min-w-0 truncate">{title}</span>
      </Link>
    </li>
  );
}

/**
 * The logo with a pencil beside it (opens Customize), and the pages under their headings as the user arranged them: names,
 * order and hidden pages. Used in the desktop sidebar and the mobile drawer.
 */
export function SidebarContent({
  layout,
  blocked = [],
  onNavigate,
  onCustomize,
  onClose,
  logo,
}: {
  /** A logo chosen in Settings > General. */
  logo?: string;
  layout: NavLayout;
  blocked?: readonly string[];
  onNavigate?: () => void;
  onCustomize: () => void;
  /** Hides the navigator (a button beside the pencil). Left out where there is nothing to hide. */
  onClose?: () => void;
}) {
  const pathname = usePathname();
  // Pages outside this user's plan are left out, on top of the ones they hid themselves.
  const sections = visibleSections(blocked.length ? { ...layout, hidden: [...layout.hidden, ...blocked] } : layout);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-2 pr-3 pl-5">
        <Link href="/" onClick={onNavigate} aria-label="Rikash Hub home">
          <Logo src={logo || undefined} />
        </Link>
        <button
          type="button"
          onClick={onCustomize}
          aria-label="Customize side navigator"
          title="Customize"
          className="ml-auto flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Pencil className="size-4" aria-hidden />
        </button>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Hide navigation"
            title="Hide navigation"
            className="-ml-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <PanelLeftClose className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {sections.map((section, index) => (
          <div key={section.id} className={index > 0 ? "mt-5" : undefined}>
            {section.title ? <p className="mb-1 px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">{section.title}</p> : null}
            <ul className="space-y-0.5">
              {section.items.map((item) => (
                <NavLink key={item.id} id={item.id} title={item.title} pathname={pathname} onNavigate={onNavigate} />
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 px-3 pb-2">
        <AssistantToggle onDone={onNavigate} />
      </div>
      <div className="shrink-0 border-t px-5 py-3 text-xs text-muted-foreground">Amounts in ₹ (INR)</div>
    </div>
  );
}
