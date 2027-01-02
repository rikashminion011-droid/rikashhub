import { phoneFullScreen } from "@/features/native-app/phone";

type Turn = ScreenOrientation & { lock?: (way: "landscape") => Promise<void> };

/** Fills the whole screen, turned sideways on a phone for a wide game. Call it from a press: browsers allow it only then. An iPhone's browser can do neither; there the game covers the page. */
export async function fillScreen(wide: boolean): Promise<void> {
  try {
    if (await phoneFullScreen(true, wide)) return;
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
    if (wide && matchMedia("(pointer: coarse)").matches) await (screen.orientation as Turn | undefined)?.lock?.("landscape");
  } catch {
    // The game covers the page all the same.
  }
}

export async function leaveFullScreen(): Promise<void> {
  try {
    if (await phoneFullScreen(false, false)) return;
    // Leaving also lets the phone turn freely again.
    if (document.fullscreenElement) await document.exitFullscreen();
  } catch {
    // Already left.
  }
}
