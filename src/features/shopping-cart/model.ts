import { z } from "zod";

/** The filters chosen on the Shopping Cart page, kept in the account until they are changed there. */
export const cartViewSchema = z.object({
  /** A month ("2026-11") or every month; "" until one is chosen, which is the current month. */
  month: z.union([z.literal(""), z.literal("all"), z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)]).default(""),
  /** "" is every category. */
  categoryId: z.union([z.literal(""), z.uuid()]).default(""),
});
export type CartViewFilters = z.infer<typeof cartViewSchema>;
