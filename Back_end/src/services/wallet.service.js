import ApiError from '../utils/ApiError.js';

export async function approveRechargeRequest(tx, requestId) {
  const request = await tx.rechargeRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new ApiError(404, 'الطلب غير موجود');
  if (request.status !== 'PENDING') throw new ApiError(409, 'تمت مراجعة الطلب من قبل');
  await tx.user.update({ where: { id: request.userId }, data: { wallet: { increment: request.amount } } });
  return tx.rechargeRequest.update({ where: { id: request.id }, data: { status: 'APPROVED', reviewedAt: new Date() } });
}
