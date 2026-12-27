import type { Viewport, Metadata } from "next";
import { archivo } from "@/components/ui/fonts";
import "./globals.css";
import "./design.css";
import "./app.css";
import "./wide.css";
import "./motion.css";

export const metadata: Metadata = {
  title: "Mehfil — Small gatherings near you",
  description: "Discover and host small meetups in your city.",
  icons: { icon: "/icons/chairs.svg", apple: "/icons/chairs-apple-180.png" },
  appleWebApp: { capable: true, title: "Mehfil", statusBarStyle: "default" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#111111",
};
