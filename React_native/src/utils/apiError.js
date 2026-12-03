export function getApiError(error) {
	const response = error?.response?.data;
	return {
		message: response?.message || error?.message || 'حدث خطأ، حاول مرة أخرى',
		code: response?.field || null,
		retryAfterSeconds: Number(response?.details?.retryAfterSeconds) || 0,
		attemptsLeft: Number.isInteger(response?.details?.attemptsLeft)
			? response.details.attemptsLeft
			: null,
	};
}
