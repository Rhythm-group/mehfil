import type { DemoProfile, DemoAuth } from "@/types";
import { validateProfile, verifyOtp, initialAuth } from "@/lib/auth";

/**
 * Authentication Service
 *
 * Backend abstraction for OTP verification, session management,
 * and user onboarding.
 */
export class AuthService {
  /**
   * Verify phone number and OTP code.
   */
  public static verifyCode(phone: string, code: string): boolean {
    return /^\d{10}$/.test(phone) && verifyOtp(code);
  }

  /**
   * Validate and update user profile.
   */
  public static updateProfile(profile: DemoProfile): void {
    validateProfile(profile);
  }

  /**
   * Return initial demo auth state.
   */
  public static getInitialAuth(): DemoAuth {
    return initialAuth;
  }
}
