"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call, clearLocal, readLocal } from "./local";

/** Only paths on this site, so a link can never send someone elsewhere after signing in. */
export const safePath = (next: string | null) => (next && /^\/(?![/\\])/.test(next) ? next : "/shops");

export function SignIn({ next, keep }: { next: string | null; keep: boolean }) {
  const router = useRouter();
  const [fresh, setFresh] = useState(keep);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setError(null);
    try {
      await call(`/api/auth/${fresh ? "sign-up" : "sign-in"}`, "POST", fresh ? form : { email: form.email, password: form.password });
      const draft = keep ? readLocal() : null;
      if (draft) {
        const { id } = await call<{ id: string }>("/api/shops", "POST", { draft });
        clearLocal();
        router.replace(`/shop/${id}`);
      } else router.replace(safePath(next));
      router.refresh();
    } catch (x) { setError(x instanceof Error ? x.message : "That did not work. Try again."); setBusy(false); }
  };
  return (
    <section className="sign">
      <h1 className="wide-type">{fresh ? "Create an account" : "Sign in"}</h1>
      {keep && <p>Your shop is kept in this browser for now. An account saves it, so you can check predictions against what really happens.</p>}
      <form onSubmit={submit}>
        {fresh && <label>Your name<input name="name" autoComplete="name" required maxLength={60} /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required maxLength={200} /></label>
        <label>Password<input name="password" type="password" autoComplete={fresh ? "new-password" : "current-password"} required minLength={fresh ? 10 : 1} maxLength={200} aria-describedby={fresh ? "pw" : undefined} /></label>
        {fresh && <p id="pw" className="note">At least 10 characters. There is no password reset yet, so keep it somewhere safe.</p>}
        {error && <p className="note bad" role="alert">{error}</p>}
        <button className="btn solid" disabled={busy}>{busy ? "One moment" : fresh ? "Create account" : "Sign in"}</button>
      </form>
      <p>{fresh ? "Already have an account?" : "New here?"} <button className="link" onClick={() => { setFresh(!fresh); setError(null); }}>{fresh ? "Sign in" : "Create an account"}</button></p>
    </section>
  );
}
