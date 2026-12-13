import { cn } from "@/lib/utils";

/** The app's badge and name. `src` is a logo chosen in Settings > General, shown in place of the "R" badge. */
export function Logo({ className, inverted = false, src }: { className?: string; inverted?: boolean; src?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      {src ? (
        // A data URL from Settings, so next/image has nothing to optimise.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" aria-hidden className="size-8 rounded-lg object-cover" />
      ) : (
      <span
        aria-hidden
        className={cn(
          "flex size-8 items-center justify-center rounded-lg text-sm font-semibold tracking-tight",
          inverted ? "bg-white text-zinc-950" : "bg-primary text-primary-foreground",
        )}
      >
        R
      </span>
      )}
      <span className="text-[15px] font-semibold tracking-tight">Rikash Hub</span>
    </div>
  );
}
