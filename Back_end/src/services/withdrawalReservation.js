import ApiError from '../utils/ApiError.js';

export async function reserveWithdrawalAmount(tx, userId, amount) {
	const result = await tx.user.updateMany({
		where: { id: userId, wallet: { gte: amount } },
		data: { wallet: { decrement: amount } },
	});
	if (result.count !== 1) throw new ApiError(400, 'الرصيد غير كافي');
}

export async function refundWithdrawalReservation(tx, request) {
	if (!request.reserved || request.reservedAmount <= 0) return false;
	await tx.user.update({
		where: { id: request.userId },
		data: { wallet: { increment: request.reservedAmount } },
	});
	return true;
}
