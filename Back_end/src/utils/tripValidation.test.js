import { validateTripInput, validateTripPrice } from './tripValidation.js';

// الشكل الكلاسيكي: مصفوفات [lng, lat] — الشكل الأصلي للاختبارات
const validInputArrayCoords = {
	startLocation: { lat: 30, lng: 31, name: 'البداية' },
	endLocation: { lat: 29, lng: 32, name: 'الوجهة' },
	waypoints: [{ lat: 29.5, lng: 31.5 }],
	route: { coordinates: [[31, 30], [32, 29]] },
	paymentMethod: 'wallet',
	vehicleCategory: 'economy',
};

// الشكل الحقيقي من routing.controller: كائنات { latitude, longitude }
// هذا هو ما يرجعه OSRM عبر routing.controller.js بالضبط:
//   const coordinates = route.geometry.coordinates.map(([longitude, latitude]) => ({ latitude, longitude }));
const validInputObjectCoords = {
	startLocation: { lat: 31.1278, lng: 33.8, name: 'العريش' },
	endLocation: { lat: 30.8785, lng: 31.9535, name: 'القاهرة' },
	route: {
		coordinates: [
			{ latitude: 31.1278, longitude: 33.8 },
			{ latitude: 31.0, longitude: 33.0 },
			{ latitude: 30.8785, longitude: 31.9535 },
		],
	},
	paymentMethod: 'CASH',
	vehicleCategory: 'comfort',
};

// الشكل البديل: كائنات { lat, lng }
const validInputLatLngCoords = {
	startLocation: { lat: 31.1278, lng: 33.8 },
	endLocation: { lat: 30.8785, lng: 31.9535 },
	route: {
		coordinates: [
			{ lat: 31.1278, lng: 33.8 },
			{ lat: 30.9, lng: 32.5 },
			{ lat: 30.8785, lng: 31.9535 },
		],
	},
};

test('accepts valid trip fields with array coordinates and normalizes payment method', () => {
	expect(validateTripInput(validInputArrayCoords).paymentMethod).toBe('WALLET');
});

test('accepts route coordinates as { latitude, longitude } objects (routing.controller shape)', () => {
	expect(() => validateTripInput(validInputObjectCoords)).not.toThrow();
});

test('accepts route coordinates as { lat, lng } objects', () => {
	expect(() => validateTripInput(validInputLatLngCoords)).not.toThrow();
});

test('accepts mixed coordinate shapes in the same route', () => {
	const mixed = {
		...validInputArrayCoords,
		route: {
			coordinates: [
				[31.0, 30.0],
				{ latitude: 30.5, longitude: 31.5 },
				{ lat: 29.0, lng: 32.0 },
			],
		},
	};
	expect(() => validateTripInput(mixed)).not.toThrow();
});

test('accepts exactly 20000 coordinate points (new limit)', () => {
	const input = {
		...validInputArrayCoords,
		route: { coordinates: Array.from({ length: 20000 }, () => [31, 30]) },
	};
	expect(() => validateTripInput(input)).not.toThrow();
});

test('rejects 20001 coordinate points (exceeds new limit)', () => {
	const input = {
		...validInputArrayCoords,
		route: { coordinates: Array.from({ length: 20001 }, () => [31, 30]) },
	};
	expect(() => validateTripInput(input)).toThrow('مسار الرحلة غير صالح');
});

// --- Regression: RequestTrip / createTrip with routing endpoint output shape ---
test('regression: createTrip accepts a route built exactly like routing.controller output', () => {
	// يُحاكي ما ترسله التطبيقة بعد استدعاء /routing مباشرةً
	const osrmStyleRoute = {
		coordinates: Array.from({ length: 150 }, (_, i) => ({
			latitude: 31.1278 - i * 0.001,
			longitude: 33.8 - i * 0.002,
		})),
		distanceKm: 142.5,
		durationMin: 95,
	};
	const requestTripBody = {
		startLocation: { lat: 31.1278, lng: 33.8, name: 'العريش' },
		endLocation: { lat: 30.8785, lng: 31.9535, name: 'القاهرة' },
		route: osrmStyleRoute,
		paymentMethod: 'CASH',
		vehicleCategory: 'economy',
	};
	expect(() => validateTripInput(requestTripBody)).not.toThrow();
});

test('regression: updateTrip accepts a route built exactly like routing.controller output', () => {
	const osrmStyleRoute = {
		coordinates: Array.from({ length: 80 }, (_, i) => ({
			latitude: 31.0 - i * 0.005,
			longitude: 33.0 - i * 0.003,
		})),
		distanceKm: 55.3,
		durationMin: 42,
	};
	const updateTripBody = {
		startLocation: { lat: 31.0, lng: 33.0, name: 'نقطة جديدة' },
		endLocation: { lat: 30.6, lng: 32.75, name: 'وجهة جديدة' },
		route: osrmStyleRoute,
	};
	expect(() => validateTripInput(updateTripBody, { requireLocations: false })).not.toThrow();
});

test.each([
	[{ ...validInputArrayCoords, customerNote: 'م'.repeat(301) }],
	[{ ...validInputArrayCoords, startLocation: { ...validInputArrayCoords.startLocation, name: 'م'.repeat(201) } }],
	[{ ...validInputArrayCoords, waypoints: Array.from({ length: 6 }, () => ({ lat: 1, lng: 2 })) }],
	[{ ...validInputArrayCoords, waypoints: [{ lat: Infinity, lng: 2 }] }],
	[{ ...validInputArrayCoords, route: { coordinates: 'invalid' } }],
	[{ ...validInputArrayCoords, route: { coordinates: Array.from({ length: 20001 }, () => [1, 2]) } }],
	[{ ...validInputArrayCoords, route: { coordinates: [[Infinity, 30]] } }],
	[{ ...validInputArrayCoords, route: { coordinates: [{ latitude: NaN, longitude: 31 }] } }],
	[{ ...validInputArrayCoords, route: { coordinates: [{ lat: 1000, lng: 31 }] } }],
	[{ ...validInputArrayCoords, route: { coordinates: [{ lat: 30, lng: 500 }] } }],
	[{ ...validInputArrayCoords, paymentMethod: 'CARD' }],
	[{ ...validInputArrayCoords, vehicleCategory: 'truck' }],
])('rejects invalid trip fields', input => {
	expect(() => validateTripInput(input)).toThrow();
});

test.each([0, -1, 1.5, 100001])('rejects invalid trip price %s', price => {
	expect(() => validateTripPrice(price)).toThrow();
});

test.each([1, 100000])('accepts boundary trip price %s', price => {
	expect(() => validateTripPrice(price)).not.toThrow();
});
