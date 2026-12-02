import { jest } from '@jest/globals';

const userFindUnique = jest.fn();
const sendNotification = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({
	prisma: { user: { findUnique: userFindUnique } },
}));
jest.unstable_mockModule('../../services/notification.service.js', () => ({
	sendNotification,
}));

const { reviewDriver } = await import('./driver.controller.js');
const { default: driverRoutes } = await import('../../routes/admin/driver.routes.js');

describe('admin driver review', () => {
	test('the pending list route requires the ADMIN role', () => {
		const pendingRoute = driverRoutes.stack.find(layer => layer.route?.path === '/pending')?.route;
		expect(pendingRoute).toBeDefined();
		const requireAdmin = pendingRoute.stack[1].handle;

		let denied;
		requireAdmin({ user: { role: 'DRIVER' } }, {}, error => { denied = error; });
		expect(denied).toMatchObject({ statusCode: 403 });

		let allowed = false;
		requireAdmin({ user: { role: 'ADMIN' } }, {}, () => { allowed = true; });
		expect(allowed).toBe(true);
	});

	test('rejects an invalid decision before querying the driver', async () => {
		const result = await new Promise(resolve => {
			reviewDriver(
				{ params: { id: 'driver-1' }, body: { decision: 'NOPE' } },
				{},
				error => resolve(error),
			);
		});

		expect(result).toMatchObject({ statusCode: 400 });
		expect(userFindUnique).not.toHaveBeenCalled();
	});
});
