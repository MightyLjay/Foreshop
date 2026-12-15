import { signOut } from "@/server/auth";
import { route } from "@/server/http";

export const POST = route(null, signOut);
