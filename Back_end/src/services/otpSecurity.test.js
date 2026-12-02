import { consumeOtpData, isOtpUsable, shouldInvalidateOtp } from './otpSecurity.js';

describe('OTP security rules', () => {
  test('the fifth wrong code attempt invalidates the OTP', () => {
    const now = new Date('2026-12-01T12:00:00.000Z');
    const otp = { attempts: 0, expiresAt: new Date(now.getTime() + 60_000), verifiedAt: null };
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      otp.attempts += 1;
      if (shouldInvalidateOtp(otp.attempts)) otp.expiresAt = now;
    }

    expect(isOtpUsable(otp, now)).toBe(false);
  });

  test('a verified OTP is rejected more than ten minutes after verification', () => {
    const verifiedAt = new Date('2026-12-01T12:00:00.000Z');
    const otp = { attempts: 1, expiresAt: verifiedAt, verifiedAt };

    expect(isOtpUsable(otp, new Date(verifiedAt.getTime() + 10 * 60 * 1000 + 1), true)).toBe(false);
  });

  test('a successfully consumed OTP cannot be used again', () => {
    const now = new Date('2026-12-01T12:00:00.000Z');
    const otp = { attempts: 1, expiresAt: new Date(now.getTime() + 60_000), verifiedAt: now };
    Object.assign(otp, consumeOtpData(now));

    expect(isOtpUsable(otp, now, true)).toBe(false);
  });
});
