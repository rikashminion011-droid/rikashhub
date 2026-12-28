import { Figtree } from "next/font/google";
import { BrandHeader } from "@/features/auth/components/brand-header";
import { ClearPhoneAlerts } from "@/features/native-app/components/phone-alerts";

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-figtree",
});

/**
 * Login layout. Phones and tablets: the picture on top, ending in a yellow curve, with the card overlapping it.
 * Wide screens (xl): the picture on the left, the card centred in the remaining column. The picture column is
 * 62.5% wide, and wider on squarer screens (106dvh) so the tiles on its left side are not cut off.
 * The pictures are cropped from the supplied design, so the tiles and the wide screen's curve are part of the image.
 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div
      className={`theme-light scheme-light ${figtree.variable} min-h-dvh bg-[#fefefe] font-[family-name:var(--font-figtree)] text-neutral-950 xl:grid xl:grid-cols-[max(62.5%,min(106dvh,100%-27rem))_minmax(0,1fr)]`}
    >
      <ClearPhoneAlerts />
      <div className="relative xl:sticky xl:top-0 xl:h-dvh xl:overflow-hidden">
        <picture>
          <source media="(min-width: 1280px)" srcSet="/auth/login-hero-desktop.webp" />
          {/* Plain <img> inside <picture>: the files are already optimised crops and only one is downloaded. */}
          <img
            src="/auth/login-hero-mobile.webp"
            alt=""
            width={850}
            height={660}
            fetchPriority="high"
            className="block h-auto w-full object-cover sm:max-h-[56dvh] xl:h-full xl:max-h-none xl:object-right"
          />
        </picture>
        <svg viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden className="absolute inset-x-0 -bottom-0.5 h-[13vw] max-h-[9dvh] w-full xl:hidden">
          <path d="M0 0Q50 34 100 0V11.5Q50 27.5 0 11.5Z" fill="#FFCB04" />
          <path d="M0 11Q50 27 100 11V22H0Z" fill="#fefefe" />
        </svg>
      </div>

      <main className="pb-12 xl:flex xl:items-center xl:justify-center xl:py-4">
        <div className="relative mx-auto -mt-[9vw] w-[89%] max-w-[29rem] rounded-[2.25rem] bg-white px-6 pt-5 pb-8 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.28)] sm:-mt-16 sm:px-9 xl:mt-0 xl:w-[88%] xl:rounded-[2.75rem] xl:px-8.5 xl:pt-5 xl:pb-8">
          <BrandHeader />
          {children}
        </div>
      </main>
    </div>
  );
}
