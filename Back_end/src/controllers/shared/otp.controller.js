import bcrypt from 'bcryptjs';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';
import { sendWhatsAppMessage } from '../../services/whatsappService.js';
import { consumeOtpData, isOtpUsable, OTP_MAX_ATTEMPTS, OTP_RESEND_COOLDOWN_MS, OTP_TTL_MS, otpValidityFilter, shouldInvalidateOtp } from '../../services/otpSecurity.js';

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

function otpError(otp, allowVerified = false) {
  if (!otp) return new ApiError(400, 'الكود انتهت صلاحيته، اطلب كود جديد', 'OTP_EXPIRED');
  if (otp.attempts >= OTP_MAX_ATTEMPTS && !(allowVerified && otp.verifiedAt && isOtpUsable(otp, new Date(), true))) {
    return new ApiError(400, 'المحاولات خلصت، اطلب كود جديد', 'OTP_LOCKED');
  }
  return new ApiError(400, 'الكود انتهت صلاحيته، اطلب كود جديد', 'OTP_EXPIRED');
}

function invalidCodeError(attemptsLeft) {
  if (attemptsLeft <= 0) return new ApiError(400, 'المحاولات خلصت، اطلب كود جديد', 'OTP_LOCKED');
  return new ApiError(400, `الكود غلط، باقي ${attemptsLeft} محاولات`, 'OTP_INVALID', { attemptsLeft });
}

async function findValidOtp(phone, role, purpose, allowVerified = false) {
  const now = new Date();
  const otp = await prisma.otpCode.findFirst({
    where: {
      phone,
      role,
      purpose,
    },
    orderBy: { createdAt: 'desc' },
  });
  if (!isOtpUsable(otp, now, allowVerified)) throw otpError(otp, allowVerified);
  return otp;
}

export const requestOtp = catchAsync(async (req, res) => {
  const { phone, role, purpose = 'PHONE_VERIFICATION' } = req.body;
  if (!phone) throw new ApiError(400, 'رقم الهاتف مطلوب');
  validatePurpose(purpose);
  validateRole(role);
  const user = await prisma.user.findUnique({ where: { phone_role: { phone, role } }, select: { id: true } });
  if (!user) throw new ApiError(404, 'الحساب غير موجود');

  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${`${phone}|${role}|${purpose}`}))) AS lock_row`;
    const now = new Date();
    const latestOtp = await tx.otpCode.findFirst({
      where: { phone, role, purpose },
      orderBy: { createdAt: 'desc' },
    });
    const cooldownStartsAt = new Date(now.getTime() - OTP_RESEND_COOLDOWN_MS);
    if (
      latestOtp &&
      latestOtp.verifiedAt === null &&
      latestOtp.attempts < OTP_MAX_ATTEMPTS &&
      new Date(latestOtp.expiresAt) > now &&
      new Date(latestOtp.createdAt) >= cooldownStartsAt
    ) {
      return {
        alreadySent: true,
        retryAfterSeconds: Math.max(1, Math.ceil((new Date(latestOtp.createdAt).getTime() + OTP_RESEND_COOLDOWN_MS - now.getTime()) / 1000)),
      };
    }

    const code = String(randomInt(100000, 1000000));
    const newOtp = await tx.otpCode.create({
      data: { phone, role, purpose, codeHash: hashOtp(code), expiresAt: new Date(now.getTime() + OTP_TTL_MS) },
    });
    return { alreadySent: false, newOtp, code };
  }, { timeout: 10000 });

  if (!result.alreadySent) {
    let delivery;
    try {
      delivery = await sendWhatsAppMessage(phone, `كود التأكيد بتاعك هو: ${result.code}`);
    } catch {
      await prisma.otpCode.delete({ where: { id: result.newOtp.id } });
      throw new ApiError(503, 'تعذر إرسال رمز التحقق عبر WhatsApp، حاول مرة أخرى');
    }
    if (!delivery.success) {
      await prisma.otpCode.delete({ where: { id: result.newOtp.id } });
      throw new ApiError(503, 'تعذر إرسال رمز التحقق عبر WhatsApp، حاول مرة أخرى');
    }

    await prisma.otpCode.updateMany({
      where: { phone, role, purpose, id: { not: result.newOtp.id } },
      data: { expiresAt: new Date(), verifiedAt: null },
    });
    result.retryAfterSeconds = Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000);
  }

  res.status(200).json({
    success: true,
    ...(result.alreadySent ? {} : { message: 'تم إرسال رمز التحقق عبر WhatsApp' }),
    data: { alreadySent: result.alreadySent, retryAfterSeconds: result.retryAfterSeconds },
  });
});

export const verifyOtp = catchAsync(async (req, res) => {
  const { phone, role, code, purpose = 'PHONE_VERIFICATION' } = req.body;
  validatePurpose(purpose);
  validateRole(role);
  const otp = await findValidOtp(phone, role, purpose);
  const isMatchingCode = typeof code === 'string' && matchesOtp(otp, code);
  if (!isMatchingCode) {
    const attempt = await prisma.otpCode.updateMany({
      where: { id: otp.id, attempts: { lt: OTP_MAX_ATTEMPTS }, verifiedAt: null, expiresAt: { gt: new Date() } },
      data: { attempts: { increment: 1 } },
    });
    if (attempt.count !== 1) {
      const currentOtp = await prisma.otpCode.findUnique({ where: { id: otp.id } });
      throw otpError(currentOtp);
    }
    const attemptedOtp = await prisma.otpCode.findUnique({ where: { id: otp.id } });
    const attemptsLeft = Math.max(OTP_MAX_ATTEMPTS - attemptedOtp.attempts, 0);
    if (shouldInvalidateOtp(attemptedOtp.attempts)) {
      await prisma.otpCode.updateMany({ where: { id: otp.id, attempts: { gte: OTP_MAX_ATTEMPTS } }, data: { expiresAt: new Date() } });
    }
    throw invalidCodeError(attemptsLeft);
  }

  await prisma.$transaction(async tx => {
    const verified = await tx.otpCode.updateMany({
      where: { id: otp.id, attempts: otp.attempts, verifiedAt: null, expiresAt: { gt: new Date() } },
      data: { verifiedAt: new Date() },
    });
    if (verified.count !== 1) throw otpError(await tx.otpCode.findUnique({ where: { id: otp.id } }));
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
  const isMatchingCode = typeof code === 'string' && matchesOtp(otp, code);
  if (!isMatchingCode) {
    const attempt = await prisma.otpCode.updateMany({
      where: {
        id: otp.id,
        ...(otp.verifiedAt ? {} : { attempts: { lt: OTP_MAX_ATTEMPTS } }),
        verifiedAt: otp.verifiedAt,
        ...otpValidityFilter(new Date(), true),
      },
      data: { attempts: { increment: 1 } },
    });
    if (attempt.count !== 1) {
      const currentOtp = await prisma.otpCode.findUnique({ where: { id: otp.id } });
      throw otpError(currentOtp, true);
    }
    const attemptedOtp = await prisma.otpCode.findUnique({ where: { id: otp.id } });
    const attemptsLeft = Math.max(OTP_MAX_ATTEMPTS - attemptedOtp.attempts, 0);
    if (!otp.verifiedAt && shouldInvalidateOtp(attemptedOtp.attempts)) {
      await prisma.otpCode.updateMany({ where: { id: otp.id, attempts: { gte: OTP_MAX_ATTEMPTS } }, data: { expiresAt: new Date() } });
    }
    throw invalidCodeError(attemptsLeft);
  }

  const password = await bcrypt.hash(newPassword, 10);
  await prisma.$transaction(async tx => {
    const consumed = await tx.otpCode.updateMany({
      where: {
        id: otp.id,
        attempts: otp.attempts,
        verifiedAt: otp.verifiedAt,
        expiresAt: otp.expiresAt,
        ...otpValidityFilter(new Date(), true),
      },
      data: consumeOtpData(),
    });
    if (consumed.count !== 1) throw otpError(await tx.otpCode.findUnique({ where: { id: otp.id } }), true);
    await tx.user.update({ where: { phone_role: { phone, role } }, data: { password } });
    await tx.otpCode.updateMany({
      where: { phone, role, purpose: 'PASSWORD_RESET' },
      data: { expiresAt: new Date(), verifiedAt: null },
    });
  });
  res.status(200).json({ success: true, message: 'تم تغيير كلمة السر بنجاح' });
});
