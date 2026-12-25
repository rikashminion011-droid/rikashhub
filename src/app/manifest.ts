import type { MetadataRoute } from "next";

/** Lets phones and computers install My Hub as an app: its name, icon and the full-screen window it opens in. */
export default function manifest(): MetadataRoute.Manifest {
  const icons = [{ src: "/app-icons/icon-192.png", sizes: "192x192", type: "image/png" }];
  return {
    id: "/",
    name: "My Hub",
    short_name: "My Hub",
    description: "Your money, food, schedule and daily life in one place.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    lang: "en-IN",
    categories: ["finance", "productivity", "lifestyle"],
    icons: [
      { ...icons[0]!, purpose: "any" },
      { src: "/app-icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // Full square with the picture inside the safe middle, for phones that cut icons into their own shape.
      { src: "/app-icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Shown when the app's icon is pressed and held.
    shortcuts: [
      { name: "Payment Entry", url: "/quick-pay", icons },
      { name: "Food Entry", url: "/food", icons },
      { name: "My Schedule", url: "/schedule", icons },
    ],
  };
}
