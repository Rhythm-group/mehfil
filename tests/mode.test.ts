import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import Home from "@/app/page";
import { generateMetadata, generateStaticParams } from "@/app/gathering/[id]/[destination]/page";

const previousMode = process.env.NEXT_PUBLIC_MEHFIL_MODE;

test("production homepage renders the live entry point without an event", () => {
  process.env.NEXT_PUBLIC_MEHFIL_MODE = "production";
  try {
    assert.match(renderToString(createElement(Home)), /Loading gatherings/);
  } finally {
    process.env.NEXT_PUBLIC_MEHFIL_MODE = previousMode;
  }
});

test("demo homepage and share pages use local seed events", async () => {
  process.env.NEXT_PUBLIC_MEHFIL_MODE = "demo";
  try {
    assert.match(renderToString(createElement(Home)), /One more round/);
    assert.ok(generateStaticParams().some((item) => item.id === "sunday-table" && item.destination === "event"));
    const metadata = await generateMetadata({ params: Promise.resolve({ id: "sunday-table", destination: "event" }) });
    assert.match(String(metadata.openGraph?.images && (metadata.openGraph.images as { url: string }[])[0]?.url), /\/share\/board-games\.jpg$/);
  } finally {
    process.env.NEXT_PUBLIC_MEHFIL_MODE = previousMode;
  }
});
