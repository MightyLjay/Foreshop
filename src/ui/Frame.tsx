import Link from "next/link";
import { GuestNav } from "./GuestNav";

/** Header and margins of ordinary pages. It never looks at who is signed in, so pages using it alone can be prebuilt. */
export function Frame({
  children,
  narrow = false,
  nav = <GuestNav />,
}: {
  children: React.ReactNode;
  narrow?: boolean;
  nav?: React.ReactNode;
}) {
  return (
    <div className="paper">
      <header className="masthead">
        <Link href="/" className="logo">
          Foreshop
        </Link>
        <nav aria-label="Main">{nav}</nav>
      </header>
      <main className={`page ${narrow ? "narrow" : ""}`}>{children}</main>
    </div>
  );
}
