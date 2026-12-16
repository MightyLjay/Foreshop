import { SAMPLES } from "@/engine";
import { STYLES } from "@/insight/style";
import { Experience } from "@/ui/Experience";
import { GuestNav } from "@/ui/GuestNav";

const cafe = SAMPLES.cafe!;
const shop = { id: null, name: cafe.name, business: cafe, style: STYLES.cafe!, role: "guest" as const };

export default function Home() {
  return <Experience shop={shop} intro nav={<GuestNav />} />;
}
