export type UserRole = "guest" | "host" | "admin";
export type KycDocumentType = "aadhaar" | "pan";
export type KycStatus = "unverified" | "pending" | "verified" | "rejected";

export type DemoProfile = {
  id: string;
  name: string;
  phone: string;
  dob?: string;
  email: string;
  role?: UserRole;
  verified: boolean;
  hostVerified: boolean;
  kycStatus?: KycStatus;
  kycDocumentType?: KycDocumentType;
  kycIdMasked?: string;
  kycVerifiedAt?: string;
  avatar?: string;
};

export type DemoAuth = {
  profiles: DemoProfile[];
  activeId: string | null;
};

export type Profile = DemoProfile;
