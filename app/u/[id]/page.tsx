import type { Metadata } from "next";
import LiveApp from "@/components/live/LiveApp";
import { adminDb, dbResult } from "@/server/production/config";
import { publicName } from "@/server/production/feed";

export async function generateMetadata({ params }: PageProps<"/u/[id]">): Promise<Metadata> {
  const { id } = await params;
  try {
    const user = dbResult(await adminDb().from("users").select("name,bio,host_verified").eq("id", id).maybeSingle());
    if (user) {
      const title = `${publicName(user.name)}${user.host_verified ? " · Host" : ""} | Mehfil`;
      return { title, description: user.bio || "A member of Mehfil, small gatherings near you.", robots: { index: false } };
    }
  } catch { /* A generic title if the database is briefly unavailable. */ }
  return { title: "Profile | Mehfil", robots: { index: false } };
}

export default async function PersonPage({ params }: PageProps<"/u/[id]">) {
  const { id } = await params;
  return <LiveApp initialView="person" initialId={id} />;
}
