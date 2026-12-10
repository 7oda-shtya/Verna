const configuredScale = Number(process.env.TRIP_TIMING_SCALE ?? 1);
// TRIP_TIMING_SCALE is for development/testing only and must never be set in production.
export const TRIP_TIMING_SCALE = Number.isFinite(configuredScale) && configuredScale > 0 ? configuredScale : 1;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
export const ASAP_TRIP_EXPIRY_MS = 30 * MINUTE_MS * TRIP_TIMING_SCALE;
export const ASAP_TRIP_WARNING_MS = 20 * MINUTE_MS * TRIP_TIMING_SCALE;
export const SCHEDULED_TRIP_MIN_LEAD_MS = 45 * MINUTE_MS * TRIP_TIMING_SCALE;
export const SCHEDULED_TRIP_MAX_LEAD_MS = 12 * HOUR_MS * TRIP_TIMING_SCALE;
export const SCHEDULED_TRIP_WARNING_LEAD_MS = 30 * MINUTE_MS * TRIP_TIMING_SCALE;
export const BOOKED_TRIP_GRACE_MS = 20 * MINUTE_MS * TRIP_TIMING_SCALE;
export const BOOKED_ASAP_NO_START_MS = 45 * MINUTE_MS * TRIP_TIMING_SCALE;
export const BOOKED_TRIP_REMINDER_LEADS_MS = [30, 10].map(minutes => minutes * MINUTE_MS * TRIP_TIMING_SCALE);
const SCHEDULED_TIME_TOLERANCE_MS = MINUTE_MS;

export function computeExpiresAt({ status, scheduledTime, baseTime, now = new Date() }) {
	if (status === 'PENDING') {
		if (scheduledTime != null) return new Date(scheduledTime);
		return new Date(new Date(baseTime ?? now).getTime() + ASAP_TRIP_EXPIRY_MS);
	}
	if (status === 'BOOKED') {
		if (scheduledTime != null) return new Date(new Date(scheduledTime).getTime() + BOOKED_TRIP_GRACE_MS);
		return new Date(new Date(baseTime ?? now).getTime() + BOOKED_ASAP_NO_START_MS);
	}
	return null;
}

export function getWarningAt({ status, scheduledTime, baseTime, now = new Date() }) {
	if (status !== 'PENDING') return null;
	if (scheduledTime != null) {
		return new Date(new Date(scheduledTime).getTime() - SCHEDULED_TRIP_WARNING_LEAD_MS);
	}
	return new Date(new Date(baseTime ?? now).getTime() + ASAP_TRIP_WARNING_MS);
}

export function getDriverReminderTimes(scheduledTime) {
	const scheduledAt = new Date(scheduledTime);
	return BOOKED_TRIP_REMINDER_LEADS_MS.map(leadMs => new Date(scheduledAt.getTime() - leadMs));
}

export function validateScheduledTime(value, now = new Date()) {
	if (value == null) return null;
	const scheduledAt = new Date(value);
	if (Number.isNaN(scheduledAt.getTime())) throw new Error('موعد الرحلة غير صالح');
	const nowAt = new Date(now).getTime();
	if (
		scheduledAt.getTime() < nowAt + SCHEDULED_TRIP_MIN_LEAD_MS - SCHEDULED_TIME_TOLERANCE_MS ||
		scheduledAt.getTime() > nowAt + SCHEDULED_TRIP_MAX_LEAD_MS
	) {
		throw new Error('اختار موعدًا بعد 45 دقيقة من الآن على الأقل وحتى 12 ساعة قادمة، أو اختار «أقرب وقت».');
	}
	return scheduledAt;
}
