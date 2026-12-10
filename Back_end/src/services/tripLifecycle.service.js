import { prisma } from '../db.js';
import { sendNotification } from './notification.service.js';
import { cancelMissedAsapTrip, cancelMissedScheduledTrip, cancelPendingTrip } from '../jobs/tripExpiration.job.js';
import {
	ASAP_TRIP_EXPIRY_MS,
	ASAP_TRIP_WARNING_MS,
	BOOKED_TRIP_REMINDER_LEADS_MS,
	computeExpiresAt,
	getDriverReminderTimes,
	getWarningAt,
} from './tripDeadlines.js';

const MAX_TIMEOUT_MS = 2 ** 31 - 1;
const timersByTripId = new Map();
const WARNING_MINUTE_MS = 60 * 1000;

function getExpiryAt(trip) {
	return trip.expiresAt ?? computeExpiresAt({
		status: trip.status,
		scheduledTime: trip.scheduledTime,
		baseTime: trip.acceptedAt ?? trip.createdAt,
	});
}

function getPendingWarningAt(trip) {
	if (trip.scheduledTime != null) {
		return getWarningAt({ status: trip.status, scheduledTime: trip.scheduledTime });
	}
	if (trip.expiresAt != null) {
		return new Date(new Date(trip.expiresAt).getTime() - (ASAP_TRIP_EXPIRY_MS - ASAP_TRIP_WARNING_MS));
	}
	return getWarningAt({ status: trip.status, baseTime: trip.createdAt });
}

function getTimerAt(trip, kind, reminderIndex) {
	if (kind === 'warn') return getPendingWarningAt(trip);
	if (kind === 'reminder') return getDriverReminderTimes(trip.scheduledTime)[reminderIndex];
	return getExpiryAt(trip);
}

function setTimer(tripId, timerRecord, kind, index, targetAt, expectedDeadline, handler) {
	const assignTimer = timer => {
		if (kind === 'reminder') timerRecord.reminders[index] = timer;
		else timerRecord[kind] = timer;
	};
	const schedule = () => {
		const delay = Math.max(0, Math.min(targetAt.getTime() - Date.now(), MAX_TIMEOUT_MS));
		const timer = setTimeout(async () => {
			const remaining = targetAt.getTime() - Date.now();
			if (remaining > 0) {
				schedule();
				return;
			}
			assignTimer(null);
			try {
				const trip = await prisma.trip.findUnique({ where: { id: tripId } });
				if (!trip) return;
				const expectedStatus = kind === 'reminder' ? 'BOOKED' : 'PENDING';
				if (!(kind === 'expire' && trip.status === 'BOOKED') && trip.status !== expectedStatus) return;

				const currentDeadline = getExpiryAt(trip);
				if (!currentDeadline || Math.abs(currentDeadline.getTime() - expectedDeadline.getTime()) > 1000) return;
				const currentTimerAt = getTimerAt(trip, kind, index);
				if (!currentTimerAt || Math.abs(currentTimerAt.getTime() - targetAt.getTime()) > 1000) return;

				await handler(trip, expectedDeadline, index);
			} catch (error) {
				console.error(`تعذر تنفيذ مؤقت الرحلة ${tripId}:`, error);
			}
		}, delay);
		timer.unref?.();
		assignTimer(timer);
	};
	schedule();
}

async function expireTrip(trip, expectedDeadline) {
	const deadline = getExpiryAt(trip);
	if (!deadline || Math.abs(deadline.getTime() - expectedDeadline.getTime()) > 1000) return;
	if (deadline.getTime() > Date.now()) {
		scheduleTripTimers(trip);
		return;
	}

	if (trip.status === 'PENDING') {
		const cancelled = await cancelPendingTrip(trip, 'لم يتم قبول أي عرض قبل انتهاء مهلة الطلب، لذلك أُلغيت الرحلة تلقائيًا.');
		if (cancelled) clearTripTimers(trip.id);
		return;
	}
	if (trip.status === 'BOOKED') {
		const handled = trip.scheduledTime == null
			? await cancelMissedAsapTrip(trip)
			: await cancelMissedScheduledTrip(trip);
		if (handled) {
			clearTripTimers(trip.id);
			if (trip.scheduledTime == null) {
				const reopenedTrip = await prisma.trip.findUnique({ where: { id: trip.id } });
				if (reopenedTrip) scheduleTripTimers(reopenedTrip);
			}
		}
	}
}

async function warnClient(trip) {
	const deadline = getExpiryAt(trip);
	const minutesLeft = Math.max(1, Math.ceil((deadline.getTime() - Date.now()) / WARNING_MINUTE_MS));
	await sendNotification({
		userId: trip.clientId,
		title: 'تنبيه: طلب الرحلة سينتهي قريبًا',
		body: `باقي ${minutesLeft} دقيقة على انتهاء طلب الرحلة. يمكنك تعديل الطلب أو السعر قبل انتهاء المهلة.`,
		type: 'TRIP_EXPIRING_SOON',
		data: { tripId: trip.id },
	});
}

async function remindDriver(trip, _expectedDeadline, reminderIndex) {
	const minutesBefore = Math.round(BOOKED_TRIP_REMINDER_LEADS_MS[reminderIndex] / WARNING_MINUTE_MS);
	await sendNotification({
		userId: trip.driverId,
		title: 'تذكير بموعد الرحلة',
		body: `موعد الرحلة بعد ${minutesBefore} دقيقة. يرجى الاستعداد لبدئها في موعدها.`,
		type: 'BOOKED_TRIP_REMINDER',
		data: { tripId: trip.id },
	});
}

export function clearTripTimers(tripId) {
	const timerRecord = timersByTripId.get(tripId);
	if (!timerRecord) return;
	clearTimeout(timerRecord.warn);
	clearTimeout(timerRecord.expire);
	timerRecord.reminders.forEach(clearTimeout);
	timersByTripId.delete(tripId);
}

export function scheduleTripTimers(trip) {
	clearTripTimers(trip.id);
	if (!['PENDING', 'BOOKED'].includes(trip.status)) return;
	const deadline = getExpiryAt(trip);
	if (!deadline) return;
	const timerRecord = { warn: null, expire: null, reminders: [] };
	timersByTripId.set(trip.id, timerRecord);

	if (trip.status === 'PENDING') {
		const warningAt = getPendingWarningAt(trip);
		if (warningAt && warningAt.getTime() > Date.now()) {
			setTimer(trip.id, timerRecord, 'warn', null, warningAt, deadline, warnClient);
		}
	} else {
		getDriverReminderTimes(trip.scheduledTime).forEach((reminderAt, index) => {
			if (reminderAt.getTime() > Date.now()) {
				setTimer(trip.id, timerRecord, 'reminder', index, reminderAt, deadline, remindDriver);
			}
		});
	}

	setTimer(trip.id, timerRecord, 'expire', null, deadline, deadline, expireTrip);
}

export async function rehydrateTripTimers() {
	try {
		const trips = await prisma.trip.findMany({
			where: {
				OR: [
					{ status: 'PENDING' },
					{ status: 'BOOKED' },
				],
			},
		});
		for (const trip of trips) {
			const deadline = getExpiryAt(trip);
			if (!deadline) continue;
			if (deadline.getTime() <= Date.now()) {
				const freshTrip = await prisma.trip.findUnique({ where: { id: trip.id } });
				if (freshTrip) await expireTrip(freshTrip, deadline);
			} else {
				scheduleTripTimers(trip);
			}
		}
	} catch (error) {
		console.error('تعذر إعادة تحميل مؤقتات الرحلات:', error);
	}
}

// Timers are per process; multiple server instances each schedule them. Guarded DB updates keep
// cancellations safe, but warning/reminder notifications could be sent more than once.
