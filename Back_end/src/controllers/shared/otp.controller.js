import bcrypt from 'bcryptjs';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';
import { sendWhatsAppMessage } from '../../services/whatsappService.js';
import { consumeOtpData, isOtpUsable, OTP_MAX_ATTEMPTS, OTP_TTL_MS, otpValidityFilter, shouldInvalidateOtp } from '../../services/otpSecurity.js';

const PURPOSES = ['PHONE_VERIFICATION', 'PASSWORD_RESET'];
const ACCOUNT_ROLES = ['CLIENT', 'DRIVER'];
function validatePurpose(purpose) {
  if (!PURPOSES.includes(purpose)) throw new ApiError(400, 'غرض رمز التحقق غير صالح');
}

function validateRole(role) {
  if (!ACCOUNT_ROLES.includes(role)) throw new ApiError(400, 'نوع الحساب غير صالح');
}

function hashOtp(code) {
  return createHmac('sha256', process.env.JWT_SECRET).update(code).digest('hex');
}

function matchesOtp(otp, code) {
  const expected = Buffer.from(otp.codeHash, 'hex');
  const actual = Buffer.from(hashOtp(code), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function findValidOtp(phone, role, purpose, allowVerified = false) {
  const now = new Date();
  const otp = await prisma.otpCode.findFirst({
    where: {
      phone,
      role,
      purpose,
      attempts: { lt: OTP_MAX_ATTEMPTS },
      ...otpValidityFilter(now, allowVerified),
    },
    orderBy: { createdAt: 'desc' },
  });
  return isOtpUsable(otp, now, allowVerified) ? otp : null;
}

export const requestOtp = catchAsync(async (req, res) => {
  const { phone, role, purpose = 'PHONE_VERIFICATION' } = req.body;
  if (!phone) throw new ApiError(400, 'رقم الهاتف مطلوب');
  validatePurpose(purpose);
  validateRole(role);
  const user = await prisma.user.findUnique({ where: { phone_role: { phone, role } }, select: { id: true } });
  if (!user) throw new ApiError(404, 'الحساب غير موجود');

  await prisma.otpCode.updateMany({
    where: { phone, role, purpose },
    data: { expiresAt: new Date(), verifiedAt: null },
  });
  const code = String(randomInt(100000, 1000000));
  await prisma.otpCode.create({
    data: { phone, role, purpose, codeHash: hashOtp(code), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
  });
  const delivery = await sendWhatsAppMessage(phone, `كود التأكيد بتاعك هو: ${code}`);
  if (!delivery.success) throw new ApiError(503, 'تعذر إرسال رمز التحقق عبر WhatsApp، حاول مرة أخرى');
  res.status(200).json({ success: true, message: 'تم إرسال رمز التحقق عبر WhatsApp' });
});

export const verifyOtp = catchAsync(async (req, res) => {
  const { phone, role, code, purpose = 'PHONE_VERIFICATION' } = req.body;
  validatePurpose(purpose);
  validateRole(role);
  const otp = await findValidOtp(phone, role, purpose);
  if (!otp) throw new ApiError(400, 'رمز التحقق غير صحيح أو منتهي');

  const attempt = await prisma.otpCode.updateMany({
    where: { id: otp.id, attempts: { lt: OTP_MAX_ATTEMPTS }, verifiedAt: null, expiresAt: { gt: new Date() } },
    data: { attempts: { increment: 1 } },
  });
  if (attempt.count !== 1) throw new ApiError(400, 'رمز التحقق غير صحيح أو منتهي');
  const attemptedOtp = await prisma.otpCode.findUnique({ where: { id: otp.id } });
  if (typeof code !== 'string' || !matchesOtp(attemptedOtp, code)) {
    if (shouldInvalidateOtp(attemptedOtp.attempts)) {
      await prisma.otpCode.updateMany({ where: { id: otp.id, attempts: { gte: OTP_MAX_ATTEMPTS } }, data: { expiresAt: new Date() } });
    }
    throw new ApiError(400, 'رمز التحقق غير صحيح أو منتهي');
  }

  await prisma.$transaction(async tx => {
    const verified = await tx.otpCode.updateMany({
      where: { id: otp.id, attempts: attemptedOtp.attempts, verifiedAt: null, expiresAt: { gt: new Date() } },
      data: { verifiedAt: new Date() },
    });
    if (verified.count !== 1) throw new ApiError(400, 'رمز التحقق غير صحيح أو منتهي');
    if (purpose === 'PHONE_VERIFICATION') {
      await tx.user.update({ where: { phone_role: { phone, role } }, data: { isPhoneVerified: true } });
    }
  });
  res.status(200).json({ success: true, data: { verified: true, purpose } });
});

export const resetPassword = catchAsync(async (req, res) => {
  const { phone, role, code, newPassword } = req.body;
  if (!newPassword || newPassword.length < 8) throw new ApiError(400, 'كلمة السر لازم تكون 8 أحرف على الأقل');
  validateRole(role);
  // The new client flow verifies the OTP before arriving here, while older
  // clients still submit the valid code directly to the reset endpoint.
  const otp = await findValidOtp(phone, role, 'PASSWORD_RESET', true);
  if (!otp) throw new ApiError(400, 'رمز التحقق غير صحيح أو منتهي');
  const attempt = await prisma.otpCode.updateMany({
    where: {
      id: otp.id,
      attempts: { lt: OTP_MAX_ATTEMPTS },
      ...otpValidityFilter(new Date(), true),
    },
    data: { attempts: { increment: 1 } },
  });
  if (attempt.count !== 1) throw new ApiError(400, 'رمز التحقق غير صحيح أو منتهي');
  const attemptedOtp = await prisma.otpCode.findUnique({ where: { id: otp.id } });
  if (typeof code !== 'string' || !matchesOtp(attemptedOtp, code)) {
    if (shouldInvalidateOtp(attemptedOtp.attempts)) {
      await prisma.otpCode.updateMany({ where: { id: otp.id, attempts: { gte: OTP_MAX_ATTEMPTS } }, data: { expiresAt: new Date() } });
    }
    throw new ApiError(400, 'رمز التحقق غير صحيح أو منتهي');
  }

  const password = await bcrypt.hash(newPassword, 10);
  await prisma.$transaction(async tx => {
    const consumed = await tx.otpCode.updateMany({
      where: {
        id: otp.id,
        attempts: attemptedOtp.attempts,
        verifiedAt: otp.verifiedAt,
        expiresAt: otp.expiresAt,
        ...otpValidityFilter(new Date(), true),
      },
      data: consumeOtpData(),
    });
    if (consumed.count !== 1) throw new ApiError(400, 'رمز التحقق غير صحيح أو منتهي');
    await tx.user.update({ where: { phone_role: { phone, role } }, data: { password } });
  });
  res.status(200).json({ success: true, message: 'تم تغيير كلمة السر بنجاح' });
});
