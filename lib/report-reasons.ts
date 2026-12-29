/** What someone can tap when they report a person, a message or a gathering. The server accepts only these. */
export const REPORT_REASONS = {
  person: { fake: "Fake profile", money: "Asking for money", harassment: "Harassment", unsafe: "Felt unsafe", other: "Something else" },
  gathering: { fake: "Fake gathering", money: "Problem with money", harassment: "Harassment", unsafe: "Felt unsafe", other: "Something else" },
} as const;

export type ReportAbout = keyof typeof REPORT_REASONS;
export type ReportCategory = keyof typeof REPORT_REASONS.person;
export type Report = { category: ReportCategory; reason: string };
