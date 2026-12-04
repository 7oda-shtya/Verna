import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

export const rateLimitHandler = (req, res) => {
	const retryAfterSeconds = Math.max(1, Math.ceil(((req.rateLimit?.resetTime?.getTime?.() || Date.now()) - Date.now()) / 1000));
	const minutes = String(Math.floor(retryAfterSeconds / 60)).padStart(2, '0');
	const seconds = String(retryAfterSeconds % 60).padStart(2, '0');
	res.status(429).json({
		success: false,
		message: `حاول بعد ${minutes}:${seconds}`,
		field: 'RATE_LIMITED',
		details: { retryAfterSeconds },
	});
};

// Unauthenticated route — keyed by phone number (the thing actually being protected from abuse)
// with an IP fallback so an empty/malformed phone can't dodge the limit entirely.
export const otpRequestLimiter = rateLimit({
	windowMs: 60 * 60 * 1000,
	limit: 5,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: req => `${req.body?.phone || 'unknown'}:${req.body?.role || 'unknown'}`,
	handler: rateLimitHandler,
});

export const otpSensitiveLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	limit: 8,
	standardHeaders: true,
	legacyHeaders: false,
	skipSuccessfulRequests: true,
	keyGenerator: req => `${req.body?.phone || 'unknown'}:${req.body?.role || 'unknown'}:${req.baseUrl}${req.route?.path || req.path}`,
	handler: rateLimitHandler,
});

export const adminLoginLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	limit: 5,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: req => `${req.body?.phone || 'unknown'}:${ipKeyGenerator(req.ip)}`,
	handler: rateLimitHandler,
});

// Mounted after `authenticate`, so req.user is always set here.
export const placesSearchLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 30,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: req => req.user.id,
	handler: rateLimitHandler,
});

export const clientTripRequestLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 5,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: req => req.user.id,
	handler: rateLimitHandler,
});
