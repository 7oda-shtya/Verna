import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';
import { getAppSettings } from '../../services/settings.service.js';
import { reserveWithdrawalAmount } from '../../services/withdrawalReservation.js';

function requestData(req) {
  const amount = Number(req.body.amount);
  const proof = req.body.proof?.trim();
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError(400, 'المبلغ لازم يكون رقم صحيح أكبر من صفر');
  if (!proof) throw new ApiError(400, 'مرجع التحويل مطلوب');
  return { amount, proof, userId: req.user.id };
}

export const submitRecharge = catchAsync(async (req, res) => {
  const settings = await getAppSettings();
  if (!settings.walletRechargeEnabled) throw new ApiError(403, 'الشحن متوقف مؤقتًا للصيانة');
  const request = await prisma.rechargeRequest.create({ data: requestData(req) });
  res.status(201).json({ success: true, data: request });
});

export const submitWithdrawal = catchAsync(async (req, res) => {
  const amount = Number(req.body.amount);
  const method = req.body.method;
  const destinationDetails = req.body.destinationDetails?.trim();
  if (!Number.isInteger(amount) || amount <= 0) throw new ApiError(400, 'المبلغ لازم يكون رقم صحيح أكبر من صفر');
  if (!['VODAFONE_CASH', 'ETISALAT_CASH', 'INSTAPAY', 'BANK_ACCOUNT'].includes(method)) throw new ApiError(400, 'طريقة السحب غير صالحة');
  if (!destinationDetails) throw new ApiError(400, 'بيانات التحويل مطلوبة');
  const feeConfig = await prisma.withdrawalFeeConfig.findUnique({ where: { method } });
  const feeAmount = Math.round((feeConfig?.feeFixed || 0) + (amount * (feeConfig?.feePercent || 0) / 100));
  const netAmount = Math.max(amount - feeAmount, 0);
  const request = await prisma.$transaction(async tx => {
    await reserveWithdrawalAmount(tx, req.user.id, amount);
    return tx.withdrawalRequest.create({
      data: { userId: req.user.id, amount, reserved: true, reservedAmount: amount, method, destinationDetails, feeAmount, netAmount },
    });
  });
  res.status(201).json({ success: true, data: request });
});

export const getMyWalletRequests = catchAsync(async (req, res) => {
  const [recharges, withdrawals] = await Promise.all([
    prisma.rechargeRequest.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' } }),
    prisma.withdrawalRequest.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' } }),
  ]);
  res.status(200).json({ success: true, data: { recharges, withdrawals } });
});
