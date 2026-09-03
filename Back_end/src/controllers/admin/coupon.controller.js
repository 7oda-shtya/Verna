import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';
import { generateCouponCode } from '../../services/coupon.service.js';
import { sendNotification } from '../../services/notification.service.js';

export const createSpecialCoupon = catchAsync(async (req, res) => {
  const { userId, type, value, description, validDays } = req.body;
  if (!userId || !['FREE_RIDE', 'FIXED_AMOUNT'].includes(type)) {
    throw new ApiError(400, 'المستخدم ونوع الكوبون مطلوبين');
  }
  if (type === 'FIXED_AMOUNT' && (!Number.isInteger(value) || value <= 0)) {
    throw new ApiError(400, 'قيمة الخصم لازم تكون رقمًا صحيحًا أكبر من صفر');
  }
  if (validDays != null && (!Number.isInteger(validDays) || validDays <= 0)) {
    throw new ApiError(400, 'مدة الصلاحية لازم تكون عدد أيام صحيح أكبر من صفر');
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw new ApiError(404, 'المستخدم مش موجود');

  const coupon = await prisma.coupon.create({
    data: {
      code: generateCouponCode(),
      userId,
      type,
      value: type === 'FIXED_AMOUNT' ? value : 0,
      description: description?.trim() || null,
      validUntil: validDays == null ? null : new Date(Date.now() + validDays * 24 * 60 * 60 * 1000),
    },
  });
  await sendNotification({
    userId,
    title: 'كوبون خاص جديد',
    body: type === 'FREE_RIDE' ? 'تمت إضافة كوبون رحلة مجانية إلى حسابك' : `تمت إضافة كوبون خصم بقيمة ${value} ج.م إلى حسابك`,
    type: 'COUPON',
    data: { couponId: coupon.id },
  });
  res.status(201).json({ success: true, data: coupon });
});

export const getAllSpecialCoupons = catchAsync(async (req, res) => {
  const coupons = await prisma.coupon.findMany({
    where: { type: { in: ['FREE_RIDE', 'FIXED_AMOUNT'] } },
    include: { user: { select: { id: true, name: true, phone: true } } },
    orderBy: { createdAt: 'desc' },
  });
  res.status(200).json({ success: true, data: coupons });
});
