/**
 * Mehfil Authentication Service
 *
 * Handles phone OTP generation, verification, user registration,
 * and role-based session resolution.
 */

import { store } from "@/server/db/store";
import { verifyOtp, validateProfile } from "@/lib/auth";
import type { DemoProfile, UserRole } from "@/types/auth";

export class AuthService {
  /**
   * Request an OTP for phone number login/signup.
   */
  public static sendOtp(phone: string): { success: boolean; message: string } {
    const cleanPhone = phone.replace(/\D/g, "");
    if (!/^\d{10}$/.test(cleanPhone)) {
      return { success: false, message: "Enter a valid 10-digit mobile number." };
    }
    // In production, dispatch via WhatsApp Cloud API / Twilio SMS
    return {
      success: true,
      message: `OTP sent to +91 ${cleanPhone} (Use demo code: 123456).`,
    };
  }

  /**
   * Verify OTP and return authenticated profile.
   */
  public static verifyOtpAndLogin(
    phone: string,
    code: string,
    name?: string,
    email?: string,
    role: UserRole = "guest",
  ): { success: boolean; profile?: DemoProfile; isNewUser?: boolean; error?: string } {
    const cleanPhone = phone.replace(/\D/g, "");
    if (!verifyOtp(code)) {
      return { success: false, error: "Invalid OTP. Use demo code 123456." };
    }

    let profile = store.getProfileByPhone(cleanPhone);
    let isNewUser = false;

    if (!profile) {
      if (!name || !email) {
        return {
          success: true,
          isNewUser: true,
          error: "Profile information required for new user registration.",
        };
      }
      isNewUser = true;
      profile = {
        id: crypto.randomUUID(),
        phone: cleanPhone,
        name: name.trim(),
        email: email.trim(),
        role,
        verified: true,
        hostVerified: false,
        kycStatus: "unverified",
      };
      validateProfile(profile);
      store.saveProfile(profile);
    }

    return {
      success: true,
      profile,
      isNewUser,
    };
  }

  /**
   * Retrieve profile by ID.
   */
  public static getProfile(id: string): DemoProfile | undefined {
    return store.getProfile(id);
  }

  /**
   * Update profile fields.
   */
  public static updateProfile(id: string, updates: Partial<DemoProfile>): DemoProfile | undefined {
    const profile = store.getProfile(id);
    if (!profile) return undefined;

    const updated = { ...profile, ...updates };
    validateProfile(updated);
    store.saveProfile(updated);
    return updated;
  }
}
