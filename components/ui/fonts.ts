import { Archivo } from "next/font/google";

/** The one typeface. The width axis gives headlines their narrow, heavy cut. Self-hosted by Next. */
export const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], display: "swap", variable: "--font-archivo" });
