/** What a personal-page action returns. */
export type LifeResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };
