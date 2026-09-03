import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';
import { getAppSettings } from '../../services/settings.service.js';
import { prisma } from '../../db.js';

export const getSettings = catchAsync(async (req, res) => {
  res.status(200).json({ success: true, data: await getAppSettings() });
});

export const updateSettings = catchAsync(async (req, res) => {
  const { walletRechargeEnabled } = req.body;
  if (typeof walletRechargeEnabled !== 'boolean') throw new ApiError(400, 'حالة الشحن مطلوبة ويجب أن تكون صحيحة أو خاطئة');
  const settings = await prisma.appSettings.upsert({
    where: { id: 'singleton' },
    update: { walletRechargeEnabled },
    create: { id: 'singleton', walletRechargeEnabled },
  });
  res.status(200).json({ success: true, data: settings });
});
