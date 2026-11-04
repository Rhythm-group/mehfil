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
