"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call, moveToAccount } from "./local";
import { safePath } from "./path";

export function SignIn({
  next,
  keep,
  known = false,
}: {
  next: string | null;
  keep: boolean;
  /** Already signed in, and only here to save a shop. */ known?: boolean;
}) {
  const router = useRouter();
  const [fresh, setFresh] = useState(keep);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The account exists, but the shop is not in it yet. Trying again must not sign up a second time.
  const [inside, setInside] = useState(known);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError(null);
    try {
      await call(
        `/api/auth/${fresh ? "sign-up" : "sign-in"}`,
        "POST",
        fresh ? form : { email: form.email, password: form.password },
      );
      if (keep) setInside(true);
      await move();
    } catch (x) {
      fail(x);
    }
  };
  const move = async () => {
    router.replace((keep ? await moveToAccount() : null) ?? safePath(next));
    router.refresh();
  };
  const fail = (x: unknown) => {
    setError(x instanceof Error ? x.message : "That did not work. Try again.");
    setBusy(false);
  };
  if (inside)
    return (
      <section className="sign">
        <h1 className="wide-type">Save your shop</h1>
        <p>
          It is kept in this browser for now. Saving it to your account keeps it safe, together with the decision you
          tested.
        </p>
        {error && (
          <p className="note bad" role="alert">
            {error}
          </p>
        )}
        <button
          className="btn solid"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            move().catch(fail);
          }}
        >
          {busy ? "Saving" : "Save to my account"}
        </button>
      </section>
    );
  return (
    <section className="sign">
      <h1 className="wide-type">{fresh ? "Create an account" : "Sign in"}</h1>
      {keep && (
        <p>
          Your shop is kept in this browser for now. An account saves it, together with the decision you tested, so you
          can check the prediction against what really happens.
        </p>
      )}
      <form onSubmit={submit}>
        {fresh && (
          <label>
            Your name
            <input name="name" autoComplete="name" required maxLength={60} />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required maxLength={200} />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={fresh ? "new-password" : "current-password"}
            required
            minLength={fresh ? 10 : 1}
            maxLength={200}
            aria-describedby={fresh ? "pw" : undefined}
          />
        </label>
        {fresh && (
          <p id="pw" className="note">
            At least 10 characters. There is no password reset yet, so keep it somewhere safe.
          </p>
        )}
        {error && (
          <p className="note bad" role="alert">
            {error}
          </p>
        )}
        <button className="btn solid" disabled={busy}>
          {busy ? "One moment" : fresh ? "Create account" : "Sign in"}
        </button>
      </form>
      <p>
        {fresh ? "Already have an account?" : "New here?"}{" "}
        <button
          className="link"
          onClick={() => {
            setFresh(!fresh);
            setError(null);
          }}
        >
          {fresh ? "Sign in" : "Create an account"}
        </button>
      </p>
    </section>
  );
}
