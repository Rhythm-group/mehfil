export type Gender = "male" | "female" | "non_binary" | "prefer_not_to_say";

export type JoinConditions = {
  minAge?: 0 | 18 | 21;
  studentsOnly?: boolean;
  womenOnly?: boolean;
  profileRequired?: boolean;
  friendsWelcome?: boolean;
  note?: string;
};

export type JoinAnswers = {
  gender?: Gender;
  age?: number;
  student?: string;
  woman?: string;
  profileComplete?: boolean;
  response?: string;
};
