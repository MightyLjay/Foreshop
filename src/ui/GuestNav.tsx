import Link from "next/link";

export function GuestNav() {
  return (
    <>
      <Link href="/proof">How accurate is it?</Link>
      <Link href="/new">Build a shop</Link>
      <Link href="/sign-in">Sign in</Link>
    </>
  );
}
