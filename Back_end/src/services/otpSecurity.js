export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

export function isOtpUsable(otp, now = new Date(), allowVerified = false) {
	if (!otp) return false;
	if (allowVerified && otp.verifiedAt) {
		return new Date(otp.verifiedAt) >= new Date(now.getTime() - OTP_TTL_MS);
	}
	return Boolean(
		otp.attempts < OTP_MAX_ATTEMPTS &&
		!otp.verifiedAt &&
		new Date(otp.expiresAt) > now,
	);
}

export function otpValidityFilter(now, allowVerified) {
	return allowVerified
		? {
			OR: [
				{ verifiedAt: null, expiresAt: { gt: now } },
				{ verifiedAt: { gte: new Date(now.getTime() - OTP_TTL_MS) } },
			],
		}
		: { verifiedAt: null, expiresAt: { gt: now } };
}

export function shouldInvalidateOtp(attempts) {
	return attempts >= OTP_MAX_ATTEMPTS;
}

export function consumeOtpData(now = new Date()) {
	return { verifiedAt: null, expiresAt: now };
}
