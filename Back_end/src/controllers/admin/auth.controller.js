import bcrypt from 'bcryptjs';
import { prisma } from '../../db.js';
import { catchAsync } from '../../utils/catchAsync.js';
import ApiError from '../../utils/ApiError.js';
import { generateToken } from '../../utils/auth.helpers.js';

export const loginAdmin = catchAsync(async (req, res) => {
	const { phone, password } = req.body;
	if (!phone || !password) throw new ApiError(400, 'رقم الهاتف وكلمة السر مطلوبان');

	const admin = await prisma.user.findFirst({
		where: { phone, role: 'ADMIN' },
		select: { id: true, name: true, phone: true, password: true, role: true, accountStatus: true },
	});
	if (!admin || !(await bcrypt.compare(password, admin.password))) {
		throw new ApiError(401, 'بيانات تسجيل الدخول غير صحيحة');
	}
	if (admin.accountStatus && admin.accountStatus !== 'ACTIVE') {
		throw new ApiError(403, 'الحساب غير مفعل');
	}

	res.status(200).json({
		success: true,
		data: {
			token: generateToken(admin, '8h'),
			user: { id: admin.id, name: admin.name, phone: admin.phone, role: admin.role },
		},
	});
});
