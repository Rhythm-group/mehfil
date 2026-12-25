import type { MetadataRoute } from "next";

/** Lets people add Mehfil to their home screen with its own icon, opening full-screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mehfil — Small gatherings near you",
    short_name: "Mehfil",
    description: "Discover and host small meetups in your city.",
    start_url: "/my-gatherings/",
    scope: "/",
    display: "standalone",
    background_color: "#fafafa",
    theme_color: "#7130c4",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
