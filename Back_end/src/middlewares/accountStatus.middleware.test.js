import { jest } from '@jest/globals';
import { requireAccountStatus } from './accountStatus.middleware.js';

describe('requireAccountStatus messages', () => {
	test('explains how rejected drivers can resubmit documents', () => {
		let error;
		try {
			requireAccountStatus({ user: { accountStatus: 'REJECTED' } }, {}, jest.fn());
		} catch (caught) {
			error = caught;
		}

		expect(error).toMatchObject({
			statusCode: 403,
			message: 'تم رفض طلبك، حدّث مستنداتك وأعد الإرسال',
		});
	});

	test('keeps pending accounts blocked with the pending message', () => {
		let error;
		try {
			requireAccountStatus({ user: { accountStatus: 'PENDING' } }, {}, jest.fn());
		} catch (caught) {
			error = caught;
		}

		expect(error).toMatchObject({
			statusCode: 403,
			message: 'الحساب ده لسه متفعلش',
		});
	});
});
