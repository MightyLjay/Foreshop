import Link from "next/link";
import { Frame } from "@/ui/Frame";

export default function NotFound() {
  return (
    <Frame narrow>
      <section className="sign">
        <h1 className="wide-type">Nothing at this address</h1>
        <p>The link may be old, or it belongs to a shop you do not have access to.</p>
        <Link className="btn solid" href="/">
          Go to the street
        </Link>
      </section>
    </Frame>
  );
}
