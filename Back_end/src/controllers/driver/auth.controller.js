import bcrypt from 'bcryptjs';
import ApiError from '../../utils/ApiError.js';
import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import { generateToken } from '../../utils/auth.helpers.js';
import { generateReferralCode } from '../../utils/referral.js';
import { clearAutoOffline, removeDriverFromOnlineFeed } from '../../socket/index.js';
import { assertDriverCanGoOnline } from '../../services/driverStatus.js';
import { withSignedKycDocuments } from '../../utils/kycDocuments.js';

function driverUserShape(user) {
	return withSignedKycDocuments({
		id: user.id, name: user.name, phone: user.phone, email: user.email, role: user.role,
		avatar: user.avatar, homeAddress: user.homeAddress, officeAddress: user.officeAddress,
		wallet: user.wallet, username: user.username, avgRating: user.avgRating,
		referralCode: user.referralCode, accountStatus: user.accountStatus, createdAt: user.createdAt,
		isPhoneVerified: user.isPhoneVerified, isOnline: user.isOnline,
		driverLicense: user.driverLicense, nationalIdFront: user.nationalIdFront, nationalIdBack: user.nationalIdBack,
		reputationScore: user.reputationScore, reputationLabel: user.reputationLabel,
		reputationUpdatedAt: user.reputationUpdatedAt, reputationCompletedTrips: user.reputationCompletedTrips,
		reputationCancelledTrips: user.reputationCancelledTrips,
		reputationAcceptedReports: user.reputationAcceptedReports, isBanned: user.isBanned,
		banReason: user.banReason, banStartAt: user.banStartAt, banEndAt: user.banEndAt,
		reputationBanEndAt: user.reputationBanEndAt, rapidCancelBanEndAt: user.rapidCancelBanEndAt,
		car: user.car && {
			model: user.car.model, plateNumber: user.car.plateNumber, picture: user.car.picture,
			licenseDocument: user.car.licenseDocument, seats: user.car.seats,
		},
	});
}

export const register = catchAsync(async (req, res) => {
	const { name, phone, email, password, username, referralCode } = req.body;
	const cleanName = typeof name === 'string' ? name.trim() : '';
	const cleanUsername = typeof username === 'string' ? username.trim() : '';
	const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
	const cleanEmail = typeof email === 'string' ? email.trim() : null;

	if (!cleanName || !cleanPhone || !password || !cleanUsername) {
		throw new ApiError(400, 'كل الحقول المطلوبة لازم تتملى');
	}
	if (typeof password !== 'string' || password.length < 8) {
		throw new ApiError(400, 'كلمة السر لازم تكون 8 أحرف على الأقل');
	}
	if (!/^\+20(10|11|12|15)\d{8}$/.test(cleanPhone)) {
		throw new ApiError(400, 'أدخل رقم هاتف مصري صحيح');
	}

	const existingUser = await prisma.user.findFirst({
		where: { OR: [{ phone: cleanPhone, role: 'DRIVER' }, ...(cleanEmail ? [{ email: cleanEmail }] : []), { username: cleanUsername }] }
	});
	if (existingUser) {
		throw new ApiError(400, 'الرقم أو الإيميل أو اسم المستخدم ده مستخدم قبل كده');
	}

	// Not restricted by role — whoever gave the driver their code (client or driver) gets credit.
	let referredById = null;
	if (referralCode) {
		const referrer = await prisma.user.findFirst({ where: { referralCode } });
		if (referrer) referredById = referrer.id;
	}

	const hashedPassword = await bcrypt.hash(password, 10);

	const newUser = await prisma.$transaction(async (tx) => {
		const user = await tx.user.create({
			data: {
				name: cleanName,
				phone: cleanPhone,
				email: cleanEmail || null,
				password: hashedPassword,
				username: cleanUsername,
				role: 'DRIVER',
				accountStatus: 'PENDING',
				referralCode: generateReferralCode(cleanName),
				referredById,
				driverLicense: req.files?.license?.[0]?.filename || req.files?.license?.[0]?.path || null,
				nationalIdFront: req.files?.nationalIdFront?.[0]?.filename || req.files?.nationalIdFront?.[0]?.path || null,
				nationalIdBack: req.files?.nationalIdBack?.[0]?.filename || req.files?.nationalIdBack?.[0]?.path || null,
			}
		});
		await tx.car.create({
			data: {
				plateNumber: '',
				model: '',
				driverId: user.id,
				picture: req.files?.carPicture?.[0]?.path || null,
				licenseDocument: req.files?.carLicense?.[0]?.filename || req.files?.carLicense?.[0]?.path || null,
			},
		});
		return await tx.user.findUnique({
			where: { id: user.id },
			include: {
				car: true
			}
		});;
	});
	const token = generateToken(newUser);

	res.status(201).json({
		success: true,
		data: {
			token,
			user: driverUserShape(newUser)

		}
	});
});


export const login = catchAsync(async (req, res) => {
	const { phone, password } = req.body;

	if (!phone || !password) {
		throw new ApiError(400, 'الرقم وكلمة السر مطلوبين');
	}
	const user = await prisma.user.findUnique({ where: { phone_role: { phone, role: 'DRIVER' } }, include: { car: true } });
	if (!user) {
		throw new ApiError(401, 'الرقم أو كلمة السر غلط');
	}
	const isMatched = await bcrypt.compare(password, user.password);
	if (!isMatched) {
		throw new ApiError(401, 'الرقم أو كلمة السر غلط');
	}
	if (user.accountStatus === 'BANNED') {
		throw new ApiError(403, 'تم إيقاف حسابك، تواصل مع الدعم لمعرفة التفاصيل');
	}

	if (!user.car) {
		throw new ApiError(409, 'بيانات العربية مش مكتملة، تواصل مع الدعم');
	}

	const token = generateToken(user);
	res.status(200).json({
		success: true,
		data: {
			token,
			user: driverUserShape(user)
		}
	})
})

export const me = catchAsync(async (req, res) => {
	// req.user (from the shared authenticate middleware) doesn't select car/driverLicense/KYC
	// fields, so the KYC/onboarding screens need their own query to see what's already uploaded.
	const user = await prisma.user.findUnique({
		where: { id: req.user.id },
		select: {
			id: true, name: true, phone: true, email: true, role: true, avatar: true,
			homeAddress: true, officeAddress: true, wallet: true, username: true, avgRating: true,
			referralCode: true, accountStatus: true, createdAt: true, isPhoneVerified: true, isOnline: true,
			driverLicense: true, nationalIdFront: true, nationalIdBack: true,
			reputationScore: true, reputationLabel: true, reputationUpdatedAt: true,
			reputationCompletedTrips: true, reputationCancelledTrips: true, reputationAcceptedReports: true,
			isBanned: true, banReason: true, banStartAt: true, banEndAt: true,
			reputationBanEndAt: true, rapidCancelBanEndAt: true,
			car: { select: { model: true, plateNumber: true, picture: true, licenseDocument: true, seats: true } },
		},
	});
	res.status(200).json({
		success: true,
		data: { user: withSignedKycDocuments(user) }
	});
});

// New: drivers previously had no way to update their own personal info (name/email/avatar)
// — only KYC/car data via updateKyc. Mirrors client's updateProfile but scoped to just
// these fields (driver's schema shares the same User table, so the rest of the columns
// exist but aren't something the driver UI exposes for editing).
export const updateDriverProfile = catchAsync(async (req, res) => {
	const userId = req.user.id;
	const { name, email } = req.body;

	if (email) {
		const existingEmail = await prisma.user.findFirst({ where: { email, NOT: { id: userId } } });
		if (existingEmail) {
			throw new ApiError(400, 'البريد الإلكتروني ده مستخدم بالفعل', 'email');
		}
	}

	const data = {};
	if (name !== undefined && name.trim()) data.name = name.trim();
	if (email !== undefined) data.email = email || null;
	if (req.file) data.avatar = req.file.path;

	const user = await prisma.user.update({
		where: { id: userId },
		data,
		select: {
			id: true, name: true, phone: true, email: true, role: true, avatar: true, accountStatus: true,
			isOnline: true, isPhoneVerified: true,
		},
	});

	res.status(200).json({ success: true, data: { user } });
});

export const toggleDriverStatus = catchAsync(async (req, res) => {
	const current = await prisma.user.findUnique({
		where: { id: req.user.id },
		select: {
			id: true, role: true, isOnline: true, accountStatus: true, isBanned: true,
			reputationBanEndAt: true, rapidCancelBanEndAt: true,
		},
	});
	if (!current || current.role !== 'DRIVER') throw new ApiError(403, 'هذا الإجراء متاح للسائقين فقط');
	const isOnline = typeof req.body.isOnline === 'boolean' ? req.body.isOnline : !current.isOnline;
	if (isOnline) assertDriverCanGoOnline(current);
	const user = await prisma.user.update({ where: { id: current.id }, data: { isOnline }, select: { id: true, isOnline: true } });
	if (!isOnline) clearAutoOffline(current.id);
	if (!isOnline) await removeDriverFromOnlineFeed(current.id).catch(error => console.error('Failed to leave online feed:', error.message));
	res.status(200).json({ success: true, data: user });
});

export const updateKyc = catchAsync(async (req, res) => {
	const driverId = req.user.id;
	const data = {};
	if (req.files?.license?.[0]) data.driverLicense = req.files.license[0].filename || req.files.license[0].path;
	if (req.files?.nationalIdFront?.[0]) data.nationalIdFront = req.files.nationalIdFront[0].filename || req.files.nationalIdFront[0].path;
	if (req.files?.nationalIdBack?.[0]) data.nationalIdBack = req.files.nationalIdBack[0].filename || req.files.nationalIdBack[0].path;
	const carData = {};
	if (req.files?.carPicture?.[0]) carData.picture = req.files.carPicture[0].path;
	if (req.files?.carLicense?.[0]) carData.licenseDocument = req.files.carLicense[0].filename || req.files.carLicense[0].path;
	if (req.body.model) carData.model = req.body.model.trim();
	if (req.body.plateNumber) carData.plateNumber = req.body.plateNumber.trim();
	if (req.body.seats !== undefined) {
		const seats = Number(req.body.seats);
		if (!Number.isInteger(seats) || seats < 1 || seats > 8) {
			throw new ApiError(400, 'عدد المقاعد لازم يكون رقم صحيح من 1 إلى 8', 'seats');
		}
		carData.seats = seats;
	}

	const { user, car } = await prisma.$transaction(async tx => {
		const [currentUser, currentCar] = await Promise.all([
			tx.user.findUnique({
				where: { id: driverId },
				select: {
					id: true, name: true, phone: true, email: true, role: true, avatar: true, accountStatus: true,
					isOnline: true, driverLicense: true, nationalIdFront: true, nationalIdBack: true,
				},
			}),
			tx.car.findUnique({ where: { driverId }, select: { model: true, plateNumber: true, picture: true, licenseDocument: true, seats: true } }),
		]);
		const nextUser = { ...currentUser, ...data };
		const nextCar = { ...currentCar, ...carData };
		if (
			currentUser.accountStatus === 'REJECTED' &&
			nextUser.driverLicense && nextUser.nationalIdFront && nextUser.nationalIdBack &&
			nextCar.picture && nextCar.licenseDocument && String(nextCar.model || '').trim() &&
			String(nextCar.plateNumber || '').trim()
		) {
			data.accountStatus = 'PENDING';
		}
		const [updatedUser, updatedCar] = await Promise.all([
			tx.user.update({
				where: { id: driverId },
				data,
				select: {
					id: true, name: true, phone: true, email: true, role: true, avatar: true, accountStatus: true,
					isOnline: true, driverLicense: true, nationalIdFront: true, nationalIdBack: true,
				},
			}),
			tx.car.update({ where: { driverId }, data: carData, select: { model: true, plateNumber: true, picture: true, licenseDocument: true, seats: true } }),
		]);
		return { user: updatedUser, car: updatedCar };
	});
	res.status(200).json({
		success: true,
		data: {
			user: withSignedKycDocuments(user),
			car: withSignedKycDocuments({ car }).car,
		},
	});
});