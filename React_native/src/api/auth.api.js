import client from './client'

const isDriverApp = process.env.APP_VARIANT === 'driver'
const base = isDriverApp ? '/driver/auth' : '/client/auth'
const accountRole = isDriverApp ? 'DRIVER' : 'CLIENT'

export const loginRequest = (identifier, password) => {
	return client.post(`${base}/login`, isDriverApp ? { phone: identifier, password } : { identifier, password })
}

export const registerRequest = data => {
	if (!isDriverApp) return client.post(`${base}/register`, data)

	const formData = data instanceof FormData ? data : new FormData()
	if (!(data instanceof FormData)) {
		Object.entries(data).forEach(([key, value]) => {
			if (value == null) return
			if ((key === 'license' || key === 'carPicture') && value.uri) {
				formData.append(key, {
					uri: value.uri,
					type: value.mimeType || value.type || 'image/jpeg',
					name: value.fileName || value.name || `${key}.jpg`,
				})
				return
			}
			formData.append(key, value)
		})
	}

	return client.post(`${base}/register`, formData, {
		headers: { 'Content-Type': 'multipart/form-data' },
	})
}

export const getMeRequest = () => {
	return client.get(`${base}/me`)
}

// Fixed: these three (updateProfileRequest, changePasswordRequest, deleteAccountRequest)
// were hardcoded to '/client/auth/...' regardless of which app was running, even though
// this file already computes `base` for exactly this purpose (and uses it everywhere
// else above). Under the driver app these were silently hitting the CLIENT's endpoints
// instead of erroring, since the routes are valid — just for the wrong role. Now they
// use `base` like the rest of the file, so calling them from the driver app correctly
// hits /driver/auth/... once those routes exist server-side.
export const updateProfileRequest = formData => {
	return client.put(`${base}/profile`, formData, {
		headers: { 'Content-Type': 'multipart/form-data' },
	})
}

export const requestOtpRequest = (phone, purpose) => {
	return client.post('/auth/otp/request', { phone, purpose, role: accountRole })
}

export const verifyOtpRequest = (phone, code, purpose) => {
	return client.post('/auth/otp/verify', { phone, code, purpose, role: accountRole })
}

export const resetPasswordRequest = (phone, code, newPassword) => {
	return client.post('/auth/password/reset', { phone, code, newPassword, role: accountRole })
}

export const changePasswordRequest = (currentPassword, newPassword) => {
	return client.patch(`${base}/password`, { currentPassword, newPassword })
}

export const deleteAccountRequest = password => {
	return client.delete(`${base}/account`, { data: { password } })
}