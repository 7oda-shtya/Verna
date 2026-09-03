import { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { approveRechargeRequest } from '../../services/wallet.service.js';
import { sendNotification } from '../../services/notification.service.js';

export const handleWalletPaymentWebhook = async (req, res) => {
  if (!process.env.MACRODROID_WEBHOOK_SECRET || req.headers['x-webhook-secret'] !== process.env.MACRODROID_WEBHOOK_SECRET) {
    return res.status(401).json({ success: false, message: 'غير مصرح' });
  }

  const amount = Number(req.body?.amount);
  const reference = req.body?.reference?.trim();
  if (!Number.isFinite(amount) || amount <= 0 || !reference) {
    return res.status(400).json({ success: false, message: 'بيانات الدفع غير صالحة' });
  }

  const match = await prisma.rechargeRequest.findFirst({
    where: { status: 'PENDING', amount, proof: reference },
  });
  const matchCount = match
    ? await prisma.rechargeRequest.count({ where: { status: 'PENDING', amount, proof: reference } })
    : 0;
  if (matchCount !== 1) {
    console.log(`MacroDroid wallet payment not applied: ${matchCount ? 'ambiguous' : 'no match'} for ${reference}`);
    return res.status(200).json({ success: true, data: { applied: false } });
  }

  try {
    const updated = await prisma.$transaction(
      tx => approveRechargeRequest(tx, match.id),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await sendNotification({
      userId: updated.userId,
      title: 'تم قبول طلب المحفظة',
      body: `طلب الشحن بقيمة ${updated.amount}`,
      type: 'WALLET_REQUEST',
      data: { requestId: updated.id, requestType: 'recharge', status: 'APPROVED' },
    });
    console.log(`MacroDroid wallet payment applied for recharge ${updated.id}`);
    return res.status(200).json({ success: true, data: { applied: true } });
  } catch (error) {
    console.error('MacroDroid wallet payment was not applied:', error.message);
    return res.status(200).json({ success: true, data: { applied: false } });
  }
};
