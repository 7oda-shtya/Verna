import ApiError from './ApiError.js';

export async function retryTransaction(operation) {
	for (let attempt = 0; attempt < 3; attempt += 1) {
		try {
			return await operation();
		} catch (error) {
			if (error?.code !== 'P2034') throw error;
			if (attempt === 2) throw new ApiError(409, 'الطلب اتغير، حاول مرة تانية');
			await new Promise(resolve => setTimeout(resolve, 25 * (attempt + 1)));
		}
	}
}
