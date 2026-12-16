"use client";
import { useRouter } from "next/navigation";
import { call } from "./local";

export function SignOut() {
  const router = useRouter();
  return (
    <button
      onClick={() => {
        void call("/api/auth/sign-out").finally(() => {
          router.replace("/");
          router.refresh();
        });
      }}
    >
      Sign out
    </button>
  );
}
