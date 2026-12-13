/**
 * One look for every button on the Transaction History toolbar: compact, the icon first,
 * and its name beside it on wide screens. On narrow screens the name is in the tooltip (title) and the aria-label.
 */
export const TOOL_BUTTON =
  "relative inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-input bg-background px-2 text-sm font-medium whitespace-nowrap text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-4 [&_svg]:shrink-0";

/** The name beside a toolbar icon, shown from wide screens up. */
export const TOOL_LABEL = "hidden pr-0.5 xl:inline";

/** The little count on a toolbar button's corner. */
export const TOOL_BADGE = "absolute -top-1.5 -right-1.5 min-w-5 rounded-full px-1 text-center text-[11px] leading-5 font-semibold text-white tabular-nums";
