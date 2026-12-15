/** Where to go after signing in. Only a plain path on this site is allowed, so a link cannot send someone elsewhere. */
export const safePath = (next: string | null) => (next && /^\/(?![/\\])[^\x00-\x1f]*$/.test(next) ? next : "/shops");
