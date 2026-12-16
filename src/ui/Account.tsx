"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "./local";

/** Your name, your password, and the way out. */
export function Account({ name, email }: { name: string; email: string }) {
  return (
    <section className="sign account">
      <h1 className="wide-type">Account</h1>
      <p>
        Signed in as <b>{name}</b>, {email}.
      </p>
      <Password email={email} />
      <Close />
    </section>
  );
}

const reason = (e: unknown) => (e instanceof Error ? e.message : "That did not work. Try again.");

function Password({ email }: { email: string }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget,
      data = Object.fromEntries(new FormData(form)) as { current: string; next: string };
    setBusy(true);
    setNote(null);
    try {
      await call("/api/account", "PUT", data);
      form.reset();
      setNote({ text: "Your password is changed. Every other device has been signed out.", bad: false });
    } catch (x) {
      setNote({ text: reason(x), bad: true });
    }
    setBusy(false);
  };
  return (
    <form onSubmit={submit}>
      <h2>Change your password</h2>
      {/* Password managers need to know whose password this is. */}
      <input type="email" name="email" value={email} autoComplete="username" readOnly hidden />
      <label>
        Current password
        <input name="current" type="password" autoComplete="current-password" required maxLength={200} />
      </label>
      <label>
        New password
        <input
          name="next"
          type="password"
          autoComplete="new-password"
          required
          minLength={10}
          maxLength={200}
          aria-describedby="new-note"
        />
      </label>
      <p id="new-note" className="note">
        At least 10 characters.
      </p>
      {note && (
        <p className={`note ${note.bad ? "bad" : ""}`} role={note.bad ? "alert" : "status"}>
          {note.text}
        </p>
      )}
      <button className="btn solid" disabled={busy}>
        {busy ? "Changing" : "Change password"}
      </button>
    </form>
  );
}

function Close() {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { current } = Object.fromEntries(new FormData(e.currentTarget)) as { current: string };
    setBusy(true);
    setError(null);
    try {
      await call("/api/account", "DELETE", { current });
      router.replace("/");
      router.refresh();
    } catch (x) {
      setError(reason(x));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit}>
      <h2>Delete your account</h2>
      <p>
        This removes your account, your shops and their decisions at once. Shops that have another owner stay with them.
        It cannot be undone.
      </p>
      {sure ? (
        <>
          <label>
            Your password
            <input name="current" type="password" autoComplete="current-password" required maxLength={200} />
          </label>
          {error && (
            <p className="note bad" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button className="btn danger" disabled={busy}>
              {busy ? "Deleting" : "Delete everything"}
            </button>
            <button type="button" className="btn plain" onClick={() => setSure(false)}>
              Keep my account
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="btn plain" onClick={() => setSure(true)}>
          Delete my account
        </button>
      )}
    </form>
  );
}
