import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';
import { sendNotification } from '../../services/notification.service.js';
import { withSignedKycDocuments } from '../../utils/kycDocuments.js';

const completeKycWhere = {
	driverLicense: { not: null },
	nationalIdFront: { not: null },
	nationalIdBack: { not: null },
	car: {
		is: {
			picture: { not: null },
			licenseDocument: { not: null },
			model: { not: '' },
			plateNumber: { not: '' },
		},
	},
};

export function isDriverKycComplete(user) {
	if (!user) return false;
	const car = user.car;
	return Boolean(
		user.driverLicense &&
		user.nationalIdFront &&
		user.nationalIdBack &&
		car?.picture &&
		car?.licenseDocument &&
		String(car.model || '').trim() &&
		String(car.plateNumber || '').trim(),
	);
}

export const getPendingDrivers = catchAsync(async (req, res) => {
	const drivers = await prisma.user.findMany({
		where: { role: 'DRIVER', accountStatus: 'PENDING', ...completeKycWhere },
		include: { car: true },
		orderBy: { createdAt: 'asc' },
	});
	res.status(200).json({ success: true, data: drivers.map(withSignedKycDocuments) });
});

export const reviewDriver = catchAsync(async (req, res) => {
	const { id } = req.params;
	const { decision } = req.body;
	if (!['ACTIVE', 'REJECTED', 'BANNED'].includes(decision)) {
		throw new ApiError(400, 'القرار لازم يكون ACTIVE أو REJECTED أو BANNED');
	}

	const driver = await prisma.user.findUnique({ where: { id }, include: { car: true } });
	if (!driver || driver.role !== 'DRIVER') {
		throw new ApiError(404, 'السواق مش موجود');
	}
	if (driver.accountStatus !== 'PENDING') {
		throw new ApiError(400, 'الحساب ده اتراجع قبل كده');
	}
	if (!isDriverKycComplete(driver)) {
		throw new ApiError(400, 'ملف السائق غير مكتمل ولا يمكن مراجعته بعد');
	}

	const updated = await prisma.user.update({
		where: { id },
		data: { accountStatus: decision, ...(decision === 'ACTIVE' ? {} : { isOnline: false }) },
	});
	await sendNotification({
		userId: id,
		title: decision === 'ACTIVE' ? 'تم قبول حسابك' : decision === 'REJECTED' ? 'تم رفض طلبك' : 'تم إيقاف حسابك',
		body: decision === 'ACTIVE'
			? 'تمت الموافقة على حسابك ويمكنك الآن استخدام التطبيق.'
			: decision === 'REJECTED'
				? 'تم رفض طلبك، حدّث مستنداتك وأعد الإرسال'
				: 'تم إيقاف حسابك نهائيًا، تواصل مع الدعم لمعرفة التفاصيل.',
		type: 'ACCOUNT_REVIEW',
		data: { accountStatus: decision },
	});

	res.status(200).json({ success: true, data: updated });
});
