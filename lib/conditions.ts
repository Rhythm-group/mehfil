export type JoinConditions = {
  minAge?: 0 | 18 | 21;
  studentsOnly?: boolean;
  womenOnly?: boolean;
  profileRequired?: boolean;
  friendsWelcome?: boolean;
  note?: string;
};
export type JoinAnswers = {
  age?: number;
  student?: string;
  woman?: string;
  profileComplete?: boolean;
  response?: string;
};
export function conditionLabels(event: {
  adultsOnly?: boolean;
  conditions?: JoinConditions;
  capacity: number;
}) {
  const c = event.conditions || {};
  return [
    c.minAge || event.adultsOnly ? `${c.minAge || 18}+ only` : "All ages",
    c.studentsOnly ? "Students only" : "",
    c.womenOnly ? "Women only" : "",
    c.profileRequired ? "Completed profile" : "",
    c.friendsWelcome ? "Friends welcome - each person requests separately" : "",
    `Up to ${event.capacity} people`,
    c.note || "",
  ].filter(Boolean);
}
export function checkConditions(
  event: { adultsOnly?: boolean; conditions?: JoinConditions },
  answers: JoinAnswers,
) {
  const c = event.conditions || {},
    age = c.minAge || (event.adultsOnly ? 18 : 0);
  if (
    age &&
    (!Number.isInteger(answers.age) || answers.age! < age || answers.age! > 120)
  )
    throw Error(`Enter a whole-number age from ${age} to 120.`);
  if (c.studentsOnly && answers.student !== "yes")
    throw Error("This gathering is for students.");
  if (c.womenOnly && answers.woman !== "yes")
    throw Error("This gathering is for women.");
  if (c.profileRequired && !answers.profileComplete)
    throw Error("Complete your name and email in your profile first.");
  if (c.note && !answers.response?.trim())
    throw Error("Add a short response to the host's joining note.");
}
