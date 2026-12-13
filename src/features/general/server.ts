import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { DEFAULT_SETTINGS } from "@/features/quick-pay/settings-model";
import type { GeneralSettings } from "./model";

/** The cookie that remembers light or dark mode, so the very first paint is already in the right mode. */
export const THEME_COOKIE = "rh-theme";

/** The General settings, or the built-in ones when they cannot be read (the app always opens). */
export async function getGeneral(db: PrismaClient, userId: string): Promise<GeneralSettings> {
  try {
    return (await getSettings(db, userId)).general;
  } catch (error) {
    console.error("[general] could not read the settings", error);
    return DEFAULT_SETTINGS.general;
  }
}

export interface ProfileData {
  fullName: string;
  phone: string;
  dob: string;
}

export async function getProfile(db: PrismaClient, userId: string, fallbackName: string | null): Promise<ProfileData> {
  const [profile, general] = await Promise.all([db.userProfile.findUnique({ where: { userId }, select: { fullName: true, phone: true } }), getGeneral(db, userId)]);
  return { fullName: profile?.fullName ?? fallbackName ?? "", phone: profile?.phone ?? "", dob: general.dob };
}
