import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';
import { sendNotification } from '../../services/notification.service.js';
import { approveRechargeRequest } from '../../services/wallet.service.js';
import { refundWithdrawalReservation } from '../../services/withdrawalReservation.js';
import { retryTransaction } from '../../utils/retryTransaction.js';

const withdrawalMethods = ['VODAFONE_CASH', 'ETISALAT_CASH', 'INSTAPAY', 'BANK_ACCOUNT'];

export const getPendingWalletRequests = catchAsync(async (req, res) => {
  const [recharges, withdrawals] = await Promise.all([
    prisma.rechargeRequest.findMany({ where: { status: 'PENDING' }, include: { user: { select: { id: true, name: true, phone: true, wallet: true } } }, orderBy: { createdAt: 'asc' } }),
    prisma.withdrawalRequest.findMany({ where: { status: 'PENDING' }, include: { user: { select: { id: true, name: true, phone: true, wallet: true } } }, orderBy: { createdAt: 'asc' } }),
  ]);
  res.status(200).json({ success: true, data: { recharges, withdrawals } });
});

export const reviewWalletRequest = catchAsync(async (req, res) => {
  const { type, id } = req.params;
  const status = req.body.status;
  if (!['APPROVED', 'REJECTED'].includes(status)) throw new ApiError(400, 'القرار لازم يكون APPROVED أو REJECTED');
  if (!['recharge', 'withdrawal'].includes(type)) throw new ApiError(400, 'نوع الطلب غير صالح');

  const updated = await retryTransaction(() => prisma.$transaction(async tx => {
    const txModel = type === 'recharge' ? tx.rechargeRequest : tx.withdrawalRequest;
    const request = await txModel.findUnique({ where: { id } });
    if (!request) throw new ApiError(404, 'الطلب غير موجود');
    if (request.status !== 'PENDING') throw new ApiError(409, 'تمت مراجعة الطلب من قبل');

    if (type === 'recharge' && status === 'APPROVED') {
      return approveRechargeRequest(tx, request.id);
    }
    const transition = await txModel.updateMany({
      where: { id, status: 'PENDING' },
      data: { status, reviewedAt: new Date() },
    });
    if (transition.count !== 1) throw new ApiError(409, 'تمت مراجعة الطلب من قبل');
    if (type === 'withdrawal' && status === 'REJECTED') {
      await refundWithdrawalReservation(tx, request);
    }
    return txModel.findUnique({ where: { id } });
  }, { isolationLevel: 'Serializable' }));

  await sendNotification({
    userId: updated.userId,
    title: status === 'APPROVED' ? 'تم قبول طلب المحفظة' : 'تم رفض طلب المحفظة',
    body: `${type === 'recharge' ? 'طلب الشحن' : 'طلب السحب'} بقيمة ${updated.amount}`,
    type: 'WALLET_REQUEST',
    data: { requestId: updated.id, requestType: type, status },
  });
  res.status(200).json({ success: true, data: updated });
});

export const getWithdrawalFeeConfig = catchAsync(async (req, res) => {
  const configs = await prisma.withdrawalFeeConfig.findMany({ orderBy: { method: 'asc' } });
  res.status(200).json({ success: true, data: configs });
});

export const updateWithdrawalFeeConfig = catchAsync(async (req, res) => {
  const { method } = req.params;
  const { feePercent, feeFixed } = req.body;
  if (!withdrawalMethods.includes(method)) throw new ApiError(400, 'طريقة السحب غير صالحة');
  if (feePercent !== undefined && (!Number.isFinite(feePercent) || feePercent < 0)) throw new ApiError(400, 'نسبة الرسوم غير صالحة');
  if (feeFixed !== undefined && (!Number.isInteger(feeFixed) || feeFixed < 0)) throw new ApiError(400, 'الرسوم الثابتة غير صالحة');
  if (feePercent === undefined && feeFixed === undefined) throw new ApiError(400, 'حدد رسومًا واحدة على الأقل للتعديل');

  const config = await prisma.withdrawalFeeConfig.upsert({
    where: { method },
    update: { ...(feePercent !== undefined ? { feePercent } : {}), ...(feeFixed !== undefined ? { feeFixed } : {}) },
    create: { method, feePercent: feePercent ?? 0, feeFixed: feeFixed ?? 0 },
  });
  res.status(200).json({ success: true, data: config });
});
