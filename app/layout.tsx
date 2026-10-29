import type { Viewport, Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  description: "Find small gatherings in your city.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#5934be",
};
