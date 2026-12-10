import { validateTripInput, validateTripPrice } from './tripValidation.js';

const validInput = {
	startLocation: { lat: 30, lng: 31, name: 'البداية' },
	endLocation: { lat: 29, lng: 32, name: 'الوجهة' },
	waypoints: [{ lat: 29.5, lng: 31.5 }],
	route: { coordinates: [[31, 30], [32, 29]] },
	paymentMethod: 'wallet',
	vehicleCategory: 'economy',
};

test('accepts valid trip fields and normalizes payment method', () => {
	expect(validateTripInput(validInput).paymentMethod).toBe('WALLET');
});

test.each([
	[{ ...validInput, customerNote: 'م'.repeat(301) }],
	[{ ...validInput, startLocation: { ...validInput.startLocation, name: 'م'.repeat(201) } }],
	[{ ...validInput, waypoints: Array.from({ length: 6 }, () => ({ lat: 1, lng: 2 })) }],
	[{ ...validInput, waypoints: [{ lat: Infinity, lng: 2 }] }],
	[{ ...validInput, route: { coordinates: 'invalid' } }],
	[{ ...validInput, route: { coordinates: Array.from({ length: 5001 }, () => [1, 2]) } }],
	[{ ...validInput, paymentMethod: 'CARD' }],
	[{ ...validInput, vehicleCategory: 'truck' }],
])('rejects invalid trip fields', input => {
	expect(() => validateTripInput(input)).toThrow();
});

test.each([0, -1, 1.5, 100001])('rejects invalid trip price %s', price => {
	expect(() => validateTripPrice(price)).toThrow();
});

test.each([1, 100000])('accepts boundary trip price %s', price => {
	expect(() => validateTripPrice(price)).not.toThrow();
});
