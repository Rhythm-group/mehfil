/** A message split into plain text and the web links in it. Links keep their full address, so nobody is misled about where one goes. */
export function linkParts(text: string): Array<{ text: string; href?: string }> {
  const parts: Array<{ text: string; href?: string }> = [];
  let end = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    let link = match[0].replace(/[.,!?;:'*_]+$/, "");
    // "(see https://example.com)" ends before the bracket; "…/Chai_(drink)" keeps it.
    while (link.endsWith(")") && link.split(")").length > link.split("(").length) link = link.slice(0, -1).replace(/[.,!?;:'*_]+$/, "");
    try { new URL(link); } catch { continue; }
    if (match.index > end) parts.push({ text: text.slice(end, match.index) });
    parts.push({ text: link, href: link });
    end = match.index + link.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end) });
  return parts;
}

/** Why a room can't be used any more, in plain words, or null when the problem may pass. */
export function roomClosedReason(message: string): string | null {
  if (/messages have been deleted/i.test(message)) return "This room's messages have been deleted.";
  if (/closed|cancelled/i.test(message)) return "The gathering was cancelled, so its room is closed.";
  if (/forbidden/i.test(message)) return "You no longer have a place at this gathering, so its room is closed to you.";
  if (/not found/i.test(message)) return "This gathering no longer exists.";
  return null;
}
