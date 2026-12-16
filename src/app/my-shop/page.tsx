import type { Metadata } from "next";
import { MyShop } from "@/ui/MyShop";

export const metadata: Metadata = { title: "My shop | Foreshop" };
export default function Page() {
  return <MyShop />;
}
