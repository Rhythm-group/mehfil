export type DemoProfile = {
  id: string;
  name: string;
  phone: string;
  dob?: string;
  email: string;
  verified: boolean;
  hostVerified: boolean;
};

export type DemoAuth = {
  profiles: DemoProfile[];
  activeId: string | null;
};
