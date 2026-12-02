import cloudinary from '../config/cloudinary.js';

function signedDocument(value) {
	if (!value) return value;
	if (/^https:\/\//i.test(value)) return value;
	return cloudinary.url(value, {
		type: 'authenticated',
		sign_url: true,
		secure: true,
	});
}

export function withSignedKycDocuments(user) {
	if (!user) return user;
	return {
		...user,
		driverLicense: signedDocument(user.driverLicense),
		nationalIdFront: signedDocument(user.nationalIdFront),
		nationalIdBack: signedDocument(user.nationalIdBack),
		car: user.car ? {
			...user.car,
			licenseDocument: signedDocument(user.car.licenseDocument),
		} : user.car,
	};
}
