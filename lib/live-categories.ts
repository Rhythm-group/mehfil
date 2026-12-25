export const LIVE_CATEGORIES = [
  "Games", "Food", "Outdoors", "Sports", "Creative", "Music", "Tech",
  "Books", "Film", "Wellness", "Social", "Learning", "Volunteering", "Other",
] as const;

export const LEGACY_CATEGORIES = ["Board games", "Study & coding", "Chess"] as const;

export function browseCategory(category: string) {
  if (category === "Board games" || category === "Chess") return "Games";
  if (category === "Study & coding") return "Tech";
  return category;
}

/** The stored categories a browse category covers, or null for an unknown one. */
export function categoryMembers(category: string): string[] | null {
  if (!(LIVE_CATEGORIES as readonly string[]).includes(category)) return null;
  return [category, ...LEGACY_CATEGORIES.filter((legacy) => browseCategory(legacy) === category)];
}
