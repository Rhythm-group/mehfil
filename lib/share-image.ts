import QRCode from "qrcode";
import type { Event } from "@/types/domain";
import { LOGO } from "@/lib/logo";
import { coverPhoto } from "@/lib/cover-photos";
import { browseCategory } from "@/lib/live-categories";
import { dateLabel, timeLabel } from "@/lib/formatters";

/**
 * Images drawn on the phone: the "I'm going" / "I'm hosting" card for stories and posts (no entry
 * code, no exact address), and the private entry pass saved to the phone.
 */
export type CardFormat = "story" | "post";
export type CardKind = "going" | "hosting";

// The design system's colours and type (app/design.css), for drawing on a canvas.
const ORANGE = "#ff5c22", INK = "#141210", WHITE = "#ffffff";

/** Archivo, under the name next/font gave it. */
function family() {
  const name = getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").trim();
  return `${name || "Archivo"}, system-ui, sans-serif`;
}
const headline = (size: number) => `850 condensed ${size}px ${family()}`;
const body = (size: number, weight = 500) => `${weight} ${size}px ${family()}`;

async function fontsReady() {
  try { await Promise.all([document.fonts.load(headline(96)), document.fonts.load(body(44)), document.fonts.load(body(44, 700))]); }
  catch { /* System fonts are used instead. */ }
}

function canvas(width: number, height: number) {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  return [el, el.getContext("2d")!] as const;
}

/** Splits text into at most `maxLines` lines that fit `width`, ending with "…" if it is cut. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width || !line) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (ctx.measureText(`${last}…`).width > width && last.length) last = last.slice(0, -1).trimEnd();
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = src;
  });
}

/** The cover photo, or ours for that kind of gathering, cropped to fill the box; the category in big type if neither loads. */
async function drawArt(ctx: CanvasRenderingContext2D, event: Event, x: number, y: number, w: number, h: number, r: number, usePhoto: boolean) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  try {
    const ours = () => loadImage(coverPhoto(event).src);
    const img = usePhoto && event.photo ? await loadImage(event.photo).catch(ours) : await ours();
    const scale = Math.max(w / img.width, h / img.height);
    ctx.drawImage(img, x + (w - img.width * scale) / 2, y + (h - img.height * scale) / 2, img.width * scale, img.height * scale);
  } catch {
    const name = browseCategory(event.category);
    ctx.fillStyle = INK;
    ctx.fillRect(x, y, w, h);
    ctx.font = headline(100);
    const size = Math.min(h * .7, (100 * (w - 80)) / ctx.measureText(name).width);
    ctx.font = headline(size);
    ctx.fillStyle = ORANGE;
    ctx.fillText(name, x + 40, y + 40 + size * .72);
  }
  ctx.restore();
}

/** Draws the photo, or ours if a photo from elsewhere would make the image impossible to save. */
async function drawCover(ctx: CanvasRenderingContext2D, event: Event, x: number, y: number, w: number, h: number, r: number) {
  await drawArt(ctx, event, x, y, w, h, r, true);
  try { ctx.getImageData(0, 0, 1, 1); return true; } catch { return false; }
}

async function qrImage(text: string, size: number, dark = INK) {
  return loadImage(await QRCode.toDataURL(text, { width: size, margin: 0, color: { dark, light: "#ffffff" }, errorCorrectionLevel: "M" }));
}

/** The logo with its baseline at `y`, `height` tall. The chair is white here because the ground is orange. */
function wordmark(ctx: CanvasRenderingContext2D, x: number, y: number, height: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(height / LOGO.height, height / LOGO.height);
  ctx.fillStyle = INK;
  ctx.fill(new Path2D(LOGO.letters.join("")));
  ctx.fillStyle = WHITE;
  ctx.fill(new Path2D(LOGO.chair));
  ctx.restore();
}

/** Not toBlob: Chrome holds that back until the page is idle, up to 7 seconds on a busy phone. */
async function toFile(el: HTMLCanvasElement, name: string) {
  const data = el.toDataURL("image/png").split(",")[1];
  if (!data) throw new Error("The image couldn't be made.");
  return new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type: "image/png" });
}

const fileName = (event: Event, suffix: string) =>
  `${event.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase() || "gathering"}-${suffix}.png`;

type CardOptions = { format: CardFormat; kind: CardKind; firstName?: string; inviteUrl: string };

/**
 * The shareable card. Deliberately leaves out the entry code, the door QR and the exact address:
 * it shows what, when, the neighbourhood, and a QR to the public invite page.
 */
export async function renderShareCard(event: Event, options: CardOptions): Promise<File> {
  await fontsReady();
  const draw = async (usePhoto: boolean) => {
    const story = options.format === "story";
    const W = 1080, H = story ? 1920 : 1350, pad = 72;
    // Instagram and WhatsApp cover about 250 px at the top and bottom of a story with their own
    // controls, so a story keeps everything inside that safe area.
    const safe = story ? 250 : 0;
    const [el, ctx] = canvas(W, H);
    ctx.fillStyle = ORANGE;
    ctx.fillRect(0, 0, W, H);
    wordmark(ctx, pad, story ? safe + 60 : 124, 62);

    const artTop = story ? safe + 100 : 164, artH = story ? 520 : 470;
    if (usePhoto) { if (!await drawCover(ctx, event, pad, artTop, W - pad * 2, artH, 36)) return null; }
    else await drawArt(ctx, event, pad, artTop, W - pad * 2, artH, 36, false);

    let y = artTop + artH + 76;
    ctx.fillStyle = INK;
    ctx.font = body(44, 700);
    ctx.fillText(options.kind === "hosting" ? "I'm hosting" : options.firstName ? `${options.firstName} is going to` : "I'm going to", pad, y);
    const size = story ? 116 : 104;
    ctx.font = headline(size);
    y += size;
    for (const line of wrap(ctx, event.title, W - pad * 2, story ? 3 : 2)) { ctx.fillText(line, pad, y); y += size * .96; }
    ctx.font = body(44, 700);
    y += 4;
    ctx.fillText(`${dateLabel(event.date)}, ${timeLabel(event.time)}`, pad, y);
    ctx.font = body(44);
    y += 58;
    ctx.fillText([event.area, event.city].filter(Boolean).join(", "), pad, y);

    // The invite panel: a QR to the public gathering page.
    const panelH = 230, panelY = H - Math.max(pad, safe) - panelH;
    ctx.fillStyle = WHITE;
    roundRect(ctx, pad, panelY, W - pad * 2, panelH, 36);
    ctx.fill();
    ctx.drawImage(await qrImage(options.inviteUrl, 180), W - pad - 25 - 180, panelY + 25, 180, 180);
    ctx.fillStyle = INK;
    ctx.font = headline(64);
    ctx.fillText(options.kind === "hosting" ? "Come along" : "Join me", pad + 40, panelY + 98);
    ctx.font = body(34);
    ctx.fillText("Scan to see the gathering", pad + 40, panelY + 150);
    ctx.fillText("and ask for a place on Mehfil", pad + 40, panelY + 192);
    return el;
  };
  return toFile((await draw(true) ?? await draw(false))!, fileName(event, options.format));
}

/** The private entry pass as an image, to keep on the phone. Says plainly not to post it. */
export async function renderPassImage(event: Event, pass: { token: string; code: string; name: string }): Promise<File> {
  await fontsReady();
  const W = 1080, H = 1600, pad = 72;
  const [el, ctx] = canvas(W, H);
  ctx.fillStyle = ORANGE;
  ctx.fillRect(0, 0, W, H);
  wordmark(ctx, pad, 130, 58);
  ctx.fillStyle = INK;
  ctx.font = body(40, 700);
  ctx.textAlign = "right";
  ctx.fillText(wrap(ctx, pass.name, 520, 1)[0], W - pad, 126);
  ctx.textAlign = "left";

  let y = 290;
  ctx.font = headline(104);
  for (const line of wrap(ctx, event.title, W - pad * 2, 2)) { ctx.fillText(line, pad, y); y += 100; }
  ctx.font = body(42, 700);
  ctx.fillText(`${dateLabel(event.date)}, ${timeLabel(event.time)}–${timeLabel(event.end)} IST`, pad, y);
  ctx.font = body(42);
  y += 58;
  ctx.fillText([event.area, event.city].filter(Boolean).join(", "), pad, y);

  // The tear line between the details and the QR, with a notch at each edge.
  y += 70;
  ctx.setLineDash([18, 14]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = WHITE;
  for (const x of [0, W]) { ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill(); }

  const qrSize = 520, panel = qrSize + 80;
  y += 60;
  roundRect(ctx, (W - panel) / 2, y, panel, panel, 36);
  ctx.fill();
  ctx.drawImage(await qrImage(pass.token, qrSize), (W - qrSize) / 2, y + 40, qrSize, qrSize);
  y += panel + 90;
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = headline(92);
  ctx.letterSpacing = "4px";
  ctx.fillText(pass.code, W / 2, y);
  ctx.letterSpacing = "0px";
  ctx.font = body(34);
  ctx.fillText("Show this at the door. It's your ticket:", W / 2, y + 66);
  ctx.fillText("don't post it, or someone could take your place.", W / 2, y + 110);
  ctx.textAlign = "left";

  return toFile(el, fileName(event, "pass"));
}
