/** The house with the yellow ring, drawn as shapes so it stays sharp at every size. */
function HubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="90 66 1106 760" aria-hidden className={className}>
      <path d="M808 158h75v110l-75-58z" fill="#CBD2D8" />
      <g fill="none" stroke="#1F2937" strokeLinecap="round" strokeLinejoin="round">
        <path d="M268 388 624 118 957 378" strokeWidth="68" />
        <path d="M328 380v316M900 380v202" strokeWidth="33" />
      </g>
      <g fill="#FFC50A">
        <rect x="495" y="376" width="106" height="106" rx="26" />
        <rect x="627" y="376" width="106" height="106" rx="26" />
        <rect x="495" y="502" width="106" height="106" rx="26" />
        <rect x="627" y="502" width="106" height="106" rx="26" />
        <path d="M288 545C170 590 98 645 98 706c0 70 105 110 262 110 200 0 440-66 620-160 130-68 206-125 206-180 0-55-90-88-212-52 75-2 121 18 121 54 0 60-90 110-205 150-200 72-360 112-490 112-130 0-216-28-216-82 0-40 45-80 104-113Z" />
      </g>
    </svg>
  );
}

/** The house mark, the "My Hub" name and the tagline. */
export function BrandHeader() {
  return (
    <div className="flex flex-col items-center text-center">
      <HubMark className="h-16 w-auto xl:h-20" />
      <span className="mt-2 text-[2.75rem] leading-none font-extrabold xl:text-[3.5rem] tracking-[-0.035em] text-[#1F2937]">My Hub</span>
      <p className="mt-2 text-base font-medium text-[#1F2937]">
        Track <span aria-hidden>•</span> Manage <span aria-hidden>•</span> Achieve
      </p>
    </div>
  );
}

/** Page heading inside the card, e.g. "Welcome Back". */
export function AuthHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mt-5 text-center xl:mt-6">
      <h1 className="text-[1.75rem] leading-tight font-extrabold tracking-tight text-neutral-950">{title}</h1>
      <p className="mt-0.5 text-base text-[#5B6070]">{subtitle}</p>
    </div>
  );
}
