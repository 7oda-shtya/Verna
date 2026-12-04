import { createHmac } from 'node:crypto';
import { jest } from '@jest/globals';

const records = [];
const userFindUnique = jest.fn();
const userUpdate = jest.fn();
const sendWhatsAppMessage = jest.fn();
let sequence = 0;
let transactionTail = Promise.resolve();

function conditionMatches(value, condition) {
	if (condition === null || typeof condition !== 'object' || condition instanceof Date || Array.isArray(condition)) {
		return value instanceof Date && condition instanceof Date ? value.getTime() === condition.getTime() : value === condition;
	}
	return Object.entries(condition).every(([operator, expected]) => {
		if (operator === 'not') return value !== expected;
		if (operator === 'lt') return value < expected;
		if (operator === 'lte') return value <= expected;
		if (operator === 'gt') return value > expected;
		if (operator === 'gte') return value >= expected;
		return false;
	});
}

function matchesWhere(record, where) {
	if (where.OR && !where.OR.some(option => matchesWhere(record, option))) return false;
	return Object.entries(where).every(([key, condition]) => {
		if (key === 'OR') return true;
		return conditionMatches(record[key], condition);
	});
}

const otpCode = {
	findFirst: jest.fn(async ({ where, orderBy }) => {
		const rows = records.filter(record => matchesWhere(record, where));
		if (orderBy?.createdAt === 'desc') rows.sort((a, b) => b.createdAt - a.createdAt);
		return rows[0] || null;
	}),
	findUnique: jest.fn(async ({ where }) => records.find(record => record.id === where.id) || null),
	create: jest.fn(async ({ data }) => {
		const record = { id: `otp-${++sequence}`, attempts: 0, verifiedAt: null, createdAt: new Date(), ...data };
		records.push(record);
		return record;
	}),
	updateMany: jest.fn(async ({ where, data }) => {
		const found = records.filter(record => matchesWhere(record, where));
		found.forEach(record => {
			for (const [key, value] of Object.entries(data)) {
				record[key] = value?.increment ? record[key] + value.increment : value;
			}
		});
		return { count: found.length };
	}),
	delete: jest.fn(async ({ where }) => {
		const index = records.findIndex(record => record.id === where.id);
		if (index >= 0) records.splice(index, 1);
		return { id: where.id };
	}),
};

const transactionClient = {
	$queryRaw: jest.fn(async () => []),
	otpCode,
	user: { update: userUpdate },
};
const prisma = {
	user: { findUnique: userFindUnique },
	otpCode,
	$transaction: jest.fn((callback, options) => {
		const current = transactionTail.then(() => callback(transactionClient));
		transactionTail = current.catch(() => {});
		return current;
	}),
};

jest.unstable_mockModule('../../db.js', () => ({ prisma }));
jest.unstable_mockModule('../../services/whatsappService.js', () => ({ sendWhatsAppMessage }));

const { requestOtp, resetPassword, verifyOtp } = await import('./otp.controller.js');

async function invoke(handler, body) {
	let error = null;
	let resolveResponse;
	let rejectResponse;
	const response = {
		statusCode: 200,
		body: null,
		done: new Promise((resolve, reject) => {
			resolveResponse = resolve;
			rejectResponse = reject;
		}),
		status(code) {
			this.statusCode = code;
			return this;
		},
		json(payload) {
			this.body = payload;
			resolveResponse(this);
			return this;
		},
	};
	handler({ body }, response, caught => {
		error = caught;
		rejectResponse(caught);
	});
	try {
		return await response.done;
	} catch (caught) {
		throw error || caught;
	}
}

function latestMessageCode() {
	const [, code] = sendWhatsAppMessage.mock.calls.at(-1)[1].match(/(\d{6})$/);
	return code;
}

describe('OTP controller', () => {
	beforeEach(() => {
		records.length = 0;
		sequence = 0;
		transactionTail = Promise.resolve();
		jest.clearAllMocks();
		process.env.JWT_SECRET = 'otp-test-secret';
		userFindUnique.mockResolvedValue({ id: 'user-1' });
		userUpdate.mockResolvedValue({});
		sendWhatsAppMessage.mockResolvedValue({ success: true });
	});

	test('a repeated request within the cooldown reuses the sent code', async () => {
		const payload = { phone: '+201012345678', role: 'CLIENT', purpose: 'PASSWORD_RESET' };
		await invoke(requestOtp, payload);
		const secondResponse = await invoke(requestOtp, payload);

		expect(sendWhatsAppMessage).toHaveBeenCalledTimes(1);
		expect(secondResponse.body).toMatchObject({
			success: true,
			data: { alreadySent: true, retryAfterSeconds: expect.any(Number) },
		});
	});

	test('concurrent OTP requests send only one WhatsApp message', async () => {
		const payload = { phone: '+201012345678', role: 'CLIENT', purpose: 'PASSWORD_RESET' };
		const responses = await Promise.all([
			invoke(requestOtp, payload),
			invoke(requestOtp, payload),
		]);

		expect(sendWhatsAppMessage).toHaveBeenCalledTimes(1);
		expect(responses.map(response => response.body.data.alreadySent).sort()).toEqual([false, true]);
	});

	test('a failed send deletes the new code and leaves the older code untouched', async () => {
		const payload = { phone: '+201012345678', role: 'CLIENT', purpose: 'PASSWORD_RESET' };
		await invoke(requestOtp, payload);
		const olderOtp = records[0];
		const olderExpiresAt = olderOtp.expiresAt;
		olderOtp.createdAt = new Date(Date.now() - 61_000);
		sendWhatsAppMessage.mockRejectedValueOnce(new Error('delivery failed'));

		await expect(invoke(requestOtp, payload)).rejects.toMatchObject({ statusCode: 503 });

		expect(records).toEqual([olderOtp]);
		expect(olderOtp.expiresAt).toBe(olderExpiresAt);
	});

	test('a slow send keeps the committed code and concurrent requests reuse it', async () => {
		const payload = { phone: '+201012345678', role: 'CLIENT', purpose: 'PASSWORD_RESET' };
		let resolveDelivery;
		let markDeliveryStarted;
		const deliveryStarted = new Promise(resolve => { markDeliveryStarted = resolve; });
		sendWhatsAppMessage.mockImplementationOnce(() => {
			markDeliveryStarted();
			return new Promise(resolve => { resolveDelivery = resolve; });
		});

		const firstRequest = invoke(requestOtp, payload);
		await deliveryStarted;
		expect(records).toHaveLength(1);
		expect(prisma.$transaction).toHaveBeenLastCalledWith(expect.any(Function), { timeout: 10000 });

		const secondResponse = await invoke(requestOtp, payload);
		expect(secondResponse.body.data.alreadySent).toBe(true);
		expect(sendWhatsAppMessage).toHaveBeenCalledTimes(1);

		resolveDelivery({ success: true });
		await firstRequest;
		expect(records).toHaveLength(1);
	});

	test('four wrong verification codes do not consume the successful attempt', async () => {
		const payload = { phone: '+201012345678', role: 'CLIENT', purpose: 'PHONE_VERIFICATION' };
		await invoke(requestOtp, payload);
		const correctCode = latestMessageCode();

		for (let index = 0; index < 4; index += 1) {
			await expect(invoke(verifyOtp, { ...payload, code: '000000' })).rejects.toMatchObject({
				field: 'OTP_INVALID',
				details: { attemptsLeft: 4 - index },
			});
		}
		const result = await invoke(verifyOtp, { ...payload, code: correctCode });

		expect(result.body.data.verified).toBe(true);
		expect(records[0].attempts).toBe(4);
	});

	test('a verified password-reset code remains usable after four wrong attempts', async () => {
		const payload = { phone: '+201012345678', role: 'CLIENT', purpose: 'PASSWORD_RESET' };
		await invoke(requestOtp, payload);
		const correctCode = latestMessageCode();

		for (let index = 0; index < 4; index += 1) {
			await expect(invoke(verifyOtp, { ...payload, code: '000000' })).rejects.toMatchObject({ field: 'OTP_INVALID' });
		}
		await invoke(verifyOtp, { ...payload, code: correctCode });
		const result = await invoke(resetPassword, { ...payload, code: correctCode, newPassword: 'new-password' });

		expect(result.body.success).toBe(true);
		expect(userUpdate).toHaveBeenCalled();
		expect(records[0].verifiedAt).toBeNull();
	});
});
