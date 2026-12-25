import QRCode from "qrcode";
import type { Event } from "@/types/domain";
import { browseCategory } from "@/lib/live-categories";
import { dateLabel, timeLabel } from "@/lib/formatters";
import { hues, icons } from "@/components/live/LiveArt";

/**
 * Images drawn on the phone: the "I'm going" / "I'm hosting" card for stories and posts (no entry
 * code, no exact address), and the private entry pass saved to the phone.
 */
export type CardFormat = "story" | "post";
export type CardKind = "going" | "hosting";

const SERIF = '"Instrument Serif", Georgia, serif';
const SANS = '"Plus Jakarta Sans", system-ui, sans-serif';
const INK = "#171717";
const VIOLET = "#7130c4";

async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load(`96px ${SERIF}`),
      document.fonts.load(`600 44px ${SANS}`),
      document.fonts.load(`400 44px ${SANS}`),
    ]);
  } catch { /* System fonts are used instead. */ }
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

/** The cover photo, cropped to fill the box; or the category's line icon on its tint. */
async function drawArt(ctx: CanvasRenderingContext2D, event: Event, x: number, y: number, w: number, h: number, r: number, usePhoto: boolean) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  const category = browseCategory(event.category);
  const hue = hues[category] ?? 60;
  let drewPhoto = false;
  if (usePhoto && event.photo) {
    try {
      const img = await loadImage(event.photo);
      const scale = Math.max(w / img.width, h / img.height);
      ctx.drawImage(img, x + (w - img.width * scale) / 2, y + (h - img.height * scale) / 2, img.width * scale, img.height * scale);
      drewPhoto = true;
    } catch { /* Fall back to the category art. */ }
  }
  if (!drewPhoto) {
    ctx.fillStyle = `hsl(${hue} 70% 94%)`;
    ctx.fillRect(x, y, w, h);
    const size = Math.min(w, h) * 0.36;
    ctx.translate(x + (w - size) / 2, y + (h - size) / 2);
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = `hsl(${hue} 45% 34%)`;
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(new Path2D(icons[category] || icons.Other));
  }
  ctx.restore();
  return drewPhoto;
}

async function qrImage(text: string, size: number, dark = INK) {
  return loadImage(await QRCode.toDataURL(text, { width: size, margin: 0, color: { dark, light: "#ffffff" }, errorCorrectionLevel: "M" }));
}

function wordmark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  ctx.font = `${size}px ${SERIF}`;
  ctx.fillStyle = color;
  ctx.textBaseline = "alphabetic";
  ctx.fillText("mehfil", x, y);
  ctx.fillStyle = "#c79af7";
  ctx.fillText("✳", x + ctx.measureText("mehfil").width + size * 0.08, y);
}

const toFile = (el: HTMLCanvasElement, name: string) => new Promise<File>((resolve, reject) =>
  el.toBlob((blob) => blob ? resolve(new File([blob], name, { type: "image/png" })) : reject(new Error("The image couldn't be made.")), "image/png"));

const fileName = (event: Event, suffix: string) =>
  `${event.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase() || "gathering"}-${suffix}.png`;

type CardOptions = { format: CardFormat; kind: CardKind; firstName?: string; inviteUrl: string };

/**
 * The shareable card. Deliberately leaves out the entry code, the door QR and the exact address:
 * it shows what, when, the neighbourhood, and a QR to the public invite page.
 */
export async function renderShareCard(event: Event, options: CardOptions): Promise<File> {
  await fontsReady();
  const story = options.format === "story";
  const W = 1080, H = story ? 1920 : 1350;
  // Instagram and WhatsApp cover about 250 px at the top and bottom of a story with their own
  // controls, so a story keeps everything inside that safe area.
  const safe = story ? 250 : 0;
  const [el, ctx] = canvas(W, H);
  const pad = 72;
  ctx.fillStyle = "#1b1230";
  ctx.fillRect(0, 0, W, H);

  wordmark(ctx, pad, story ? safe + 50 : 120, 64, "#ffffff");

  const artTop = story ? safe + 100 : 170;
  const artH = story ? 480 : 470;
  // A cross-origin photo that can't be read would make the image unsavable: retry without it.
  let usePhoto = true;
  await drawArt(ctx, event, pad, artTop, W - pad * 2, artH, 40, usePhoto);
  try { ctx.getImageData(0, 0, 1, 1); } catch {
    usePhoto = false;
    ctx.fillStyle = "#1b1230";
    ctx.fillRect(pad, artTop, W - pad * 2, artH);
    await drawArt(ctx, event, pad, artTop, W - pad * 2, artH, 40, false);
  }

  let y = artTop + artH + 90;
  const kicker = options.kind === "hosting" ? "I'M HOSTING" : options.firstName ? `${options.firstName.toUpperCase()} IS GOING` : "I'M GOING";
  ctx.font = `700 34px ${SANS}`;
  ctx.fillStyle = "#c79af7";
  ctx.letterSpacing = "6px";
  ctx.fillText(kicker, pad, y);
  ctx.letterSpacing = "0px";

  ctx.font = `${story ? 92 : 88}px ${SERIF}`;
  ctx.fillStyle = "#ffffff";
  const lineH = story ? 96 : 92;
  y += story ? 112 : 104;
  for (const line of wrap(ctx, event.title, W - pad * 2, story ? 3 : 2)) { ctx.fillText(line, pad, y); y += lineH; }

  ctx.font = `600 44px ${SANS}`;
  ctx.fillStyle = "#ffffff";
  y += story ? 16 : 8;
  ctx.fillText(`${dateLabel(event.date)} · ${timeLabel(event.time)} IST`, pad, y);
  ctx.font = `400 42px ${SANS}`;
  ctx.fillStyle = "#cfc7dc";
  y += 62;
  ctx.fillText([event.area, event.city].filter(Boolean).join(", "), pad, y);

  // The invite panel: a QR to the public gathering page.
  const panelH = 230;
  const panelY = H - Math.max(pad, safe) - panelH;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, pad, panelY, W - pad * 2, panelH, 32);
  ctx.fill();
  const qr = await qrImage(options.inviteUrl, 180);
  ctx.drawImage(qr, W - pad - 25 - 180, panelY + 25, 180, 180);
  ctx.fillStyle = INK;
  ctx.font = `700 46px ${SANS}`;
  ctx.fillText(options.kind === "hosting" ? "Come along" : "Join me", pad + 44, panelY + 94);
  ctx.font = `400 34px ${SANS}`;
  ctx.fillStyle = "#5f5f66";
  ctx.fillText("Scan to see the gathering", pad + 44, panelY + 146);
  ctx.fillText("and ask for a place on Mehfil", pad + 44, panelY + 190);

  return toFile(el, fileName(event, options.format));
}

/** The private entry pass as an image, to keep on the phone. Says plainly not to post it. */
export async function renderPassImage(event: Event, pass: { token: string; code: string; name: string }): Promise<File> {
  await fontsReady();
  const W = 1080, H = 1600, pad = 64;
  const [el, ctx] = canvas(W, H);
  ctx.fillStyle = "#f4f4f5";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 48);
  ctx.fill();

  ctx.fillStyle = VIOLET;
  roundRect(ctx, pad, pad, W - pad * 2, 300, 48);
  ctx.fill();
  ctx.fillRect(pad, pad + 200, W - pad * 2, 100);
  wordmark(ctx, pad + 60, pad + 110, 56, "#ffffff");
  ctx.font = `700 30px ${SANS}`;
  ctx.fillStyle = "#e9dcfb";
  ctx.letterSpacing = "5px";
  ctx.fillText("ENTRY PASS", pad + 60, pad + 170);
  ctx.letterSpacing = "0px";
  ctx.font = `600 40px ${SANS}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(pass.name, pad + 60, pad + 240);

  let y = pad + 400;
  ctx.fillStyle = INK;
  ctx.font = `76px ${SERIF}`;
  for (const line of wrap(ctx, event.title, W - pad * 2 - 120, 2)) { ctx.fillText(line, pad + 60, y); y += 82; }
  ctx.font = `600 40px ${SANS}`;
  y += 10;
  ctx.fillText(`${dateLabel(event.date)} · ${timeLabel(event.time)}–${timeLabel(event.end)} IST`, pad + 60, y);
  ctx.font = `400 38px ${SANS}`;
  ctx.fillStyle = "#5f5f66";
  y += 56;
  ctx.fillText([event.area, event.city].filter(Boolean).join(", "), pad + 60, y);

  // A perforation between the details and the QR, like a ticket stub.
  y += 60;
  ctx.setLineDash([18, 14]);
  ctx.strokeStyle = "#d4d4d8";
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(pad + 40, y); ctx.lineTo(W - pad - 40, y); ctx.stroke();
  ctx.setLineDash([]);

  const qrSize = 560;
  const qr = await qrImage(pass.token, qrSize);
  y += 60;
  ctx.drawImage(qr, (W - qrSize) / 2, y, qrSize, qrSize);
  y += qrSize + 80;
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = `700 52px ${SANS}`;
  ctx.letterSpacing = "4px";
  ctx.fillText(pass.code, W / 2, y);
  ctx.letterSpacing = "0px";
  ctx.font = `400 32px ${SANS}`;
  ctx.fillStyle = "#5f5f66";
  ctx.fillText("Show this at the door. It's your ticket:", W / 2, y + 70);
  ctx.fillText("don't post it, or someone could take your place.", W / 2, y + 114);
  ctx.textAlign = "left";

  return toFile(el, fileName(event, "pass"));
}
