import ApiError from './ApiError.js';

const VEHICLE_CATEGORIES = new Set(['economy', 'comfort', 'premium']);

const validateName = (value, label) => {
	if (value != null && (typeof value !== 'string' || value.length > 200)) {
		throw new ApiError(400, `${label} يجب ألا يتجاوز 200 حرف`);
	}
};

export function validateTripInput(input, { requireLocations = true } = {}) {
	const { startLocation, endLocation, customerNote, waypoints, route, paymentMethod, vehicleCategory } = input;
	if ((requireLocations || startLocation !== undefined || endLocation !== undefined)
		&& (![startLocation?.lat, startLocation?.lng, endLocation?.lat, endLocation?.lng].every(Number.isFinite))) {
		throw new ApiError(400, 'إحداثيات البداية والوجهة غير صالحة');
	}
	validateName(startLocation?.name, 'اسم البداية');
	validateName(endLocation?.name, 'اسم الوجهة');
	if (customerNote != null && (typeof customerNote !== 'string' || customerNote.length > 300)) {
		throw new ApiError(400, 'ملاحظات العميل يجب ألا تتجاوز 300 حرف');
	}
	if (paymentMethod != null && !['CASH', 'WALLET'].includes(String(paymentMethod).toUpperCase())) {
		throw new ApiError(400, 'طريقة الدفع غير صالحة');
	}
	if (vehicleCategory != null && !VEHICLE_CATEGORIES.has(vehicleCategory)) {
		throw new ApiError(400, 'فئة السيارة غير صالحة');
	}
	if (waypoints != null && (!Array.isArray(waypoints) || waypoints.length > 5 || waypoints.some(point =>
		!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)
		|| (point.name != null && (typeof point.name !== 'string' || point.name.length > 200))
	))) {
		throw new ApiError(400, 'نقاط التوقف غير صالحة');
	}
	if (route != null && (
		typeof route !== 'object'
		|| Array.isArray(route)
		|| !Array.isArray(route.coordinates)
		|| route.coordinates.length > 5000
		|| route.coordinates.some(point => !Array.isArray(point) || point.length < 2 || !point.slice(0, 2).every(Number.isFinite))
	)) {
		throw new ApiError(400, 'مسار الرحلة غير صالح');
	}
	return {
		paymentMethod: paymentMethod == null ? undefined : String(paymentMethod).toUpperCase(),
	};
}

export function validateTripPrice(price) {
	if (!Number.isInteger(price) || price < 1 || price > 100000) {
		throw new ApiError(400, 'السعر يجب أن يكون رقمًا صحيحًا من 1 إلى 100000');
	}
}
