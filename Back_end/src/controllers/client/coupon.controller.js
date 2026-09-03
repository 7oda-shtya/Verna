import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';

export const getAvailableCoupons = catchAsync(async (req, res) => {
  const coupons = await prisma.coupon.findMany({
    where: {
      userId: req.user.id,
      type: { in: ['FREE_RIDE', 'FIXED_AMOUNT'] },
      usedAt: null,
      OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }],
    },
    orderBy: { createdAt: 'desc' },
  });
  res.status(200).json({ success: true, data: coupons });
});
