import ApiError from '../utils/ApiError.js';

export function assertDriverCanGoOnline(driver, now = new Date()) {
	const temporarilyBanned = driver.isBanned ||
		(driver.reputationBanEndAt && new Date(driver.reputationBanEndAt) > now) ||
		(driver.rapidCancelBanEndAt && new Date(driver.rapidCancelBanEndAt) > now);
	if (driver.accountStatus !== 'ACTIVE' || temporarilyBanned) {
		throw new ApiError(403, 'لا يمكنك الاتصال الآن؛ يجب تفعيل حسابك وانتهاء أي إيقاف مؤقت أولًا');
	}
}
