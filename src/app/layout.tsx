import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { Providers } from "@/components/providers";
import { choiceFromCookies, modeNow } from "@/features/general/model";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "My Hub", template: "%s · My Hub" },
  description: "Personal finance management: accounts, cards, dues, debts, savings and goals in ₹.",
  // On an iPhone: full screen from the Home Screen, with this name under the icon.
  appleWebApp: { capable: true, title: "My Hub", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Night mode, chosen with the moon button in the header or by the timer in Settings > General (remembered in cookies so the first paint is already dark).
  const jar = await cookies();
  const dark = modeNow(choiceFromCookies(jar.get("rh-theme")?.value, jar.get("rh-theme-timer")?.value), new Date()) === "dark";
  return (
    <html
      lang="en-IN"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased${dark ? " dark" : ""}`}
      style={{ colorScheme: dark ? "dark" : "light" }}
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
