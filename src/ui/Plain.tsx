import Link from "next/link";
import { currentUser } from "@/server/auth";
import { Frame } from "./Frame";
import { SignOut } from "./SignOut";

/** An ordinary page that shows the signed-in person's links. */
export async function Plain({ children, narrow }: { children: React.ReactNode; narrow?: boolean }) {
  const user = await currentUser();
  return (
    <Frame
      narrow={narrow}
      nav={
        user ? (
          <>
            <Link href="/proof">How accurate is it?</Link>
            <Link href="/shops">My shops</Link>
            <Link href="/account">Account</Link>
            <SignOut />
          </>
        ) : undefined
      }
    >
      {children}
    </Frame>
  );
}
