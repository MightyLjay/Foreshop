import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Foreshop: see your decision play out before you make it",
  description: "Test a big business decision in a realistic 3D copy of your shop before you risk real money.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1d4a3c" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
