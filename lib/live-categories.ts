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
