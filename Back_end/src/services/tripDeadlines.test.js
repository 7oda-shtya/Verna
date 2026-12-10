import {
	ASAP_TRIP_EXPIRY_MS,
	ASAP_TRIP_WARNING_MS,
	BOOKED_TRIP_GRACE_MS,
	BOOKED_ASAP_NO_START_MS,
	TRIP_TIMING_SCALE,
	SCHEDULED_TRIP_MIN_LEAD_MS,
	SCHEDULED_TRIP_MAX_LEAD_MS,
	SCHEDULED_TRIP_WARNING_LEAD_MS,
	BOOKED_TRIP_REMINDER_LEADS_MS,
	computeExpiresAt,
	getDriverReminderTimes,
	getWarningAt,
	validateScheduledTime,
} from './tripDeadlines.js';

const now = new Date('2026-01-01T12:00:00.000Z');

test('computes ASAP and scheduled expiry deadlines by status', () => {
	expect(computeExpiresAt({ status: 'PENDING', baseTime: now }).getTime()).toBe(now.getTime() + ASAP_TRIP_EXPIRY_MS);
	expect(computeExpiresAt({ status: 'PENDING', scheduledTime: new Date(now.getTime() + 3600000) }).getTime()).toBe(now.getTime() + 3600000);
	expect(computeExpiresAt({ status: 'BOOKED', scheduledTime: now }).getTime()).toBe(now.getTime() + BOOKED_TRIP_GRACE_MS);
	expect(computeExpiresAt({ status: 'BOOKED', scheduledTime: null, baseTime: now }).getTime()).toBe(now.getTime() + BOOKED_ASAP_NO_START_MS);
	expect(BOOKED_ASAP_NO_START_MS).toBe(45 * 60 * 1000 * TRIP_TIMING_SCALE);
});

test('computes pending warnings and booked-driver reminders', () => {
	expect(getWarningAt({ status: 'PENDING', baseTime: now }).getTime()).toBe(now.getTime() + ASAP_TRIP_WARNING_MS);
	expect(getWarningAt({ status: 'PENDING', scheduledTime: now }).getTime()).toBe(now.getTime() - SCHEDULED_TRIP_WARNING_LEAD_MS);
	expect(getWarningAt({ status: 'BOOKED', scheduledTime: now })).toBeNull();
	expect(getDriverReminderTimes(now).map(time => time.getTime())).toEqual(
		BOOKED_TRIP_REMINDER_LEADS_MS.map(lead => now.getTime() - lead),
	);
});

test('accepts ASAP and scheduled times inside the scaled bounds with lower-bound tolerance', () => {
	expect(validateScheduledTime(null, now)).toBeNull();
	const earliestAccepted = new Date(now.getTime() + SCHEDULED_TRIP_MIN_LEAD_MS - 60000);
	expect(validateScheduledTime(earliestAccepted, now).getTime()).toBe(earliestAccepted.getTime());
	const latestAccepted = new Date(now.getTime() + SCHEDULED_TRIP_MAX_LEAD_MS);
	expect(validateScheduledTime(latestAccepted, now).getTime()).toBe(latestAccepted.getTime());
});

test('rejects invalid and out-of-range scheduled times with Arabic messages', () => {
	expect(() => validateScheduledTime('not-a-date', now)).toThrow('موعد الرحلة غير صالح');
	expect(() => validateScheduledTime(new Date(now.getTime() + SCHEDULED_TRIP_MIN_LEAD_MS - 60001), now)).toThrow('اختار موعدًا');
	expect(() => validateScheduledTime(new Date(now.getTime() + SCHEDULED_TRIP_MAX_LEAD_MS + 1), now)).toThrow('اختار موعدًا');
});
