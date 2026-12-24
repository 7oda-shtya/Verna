import { useCallback, useState } from 'react'
import { Alert, Linking } from 'react-native'
import * as Location from 'expo-location'

export default function useMyLocation() {
	const [userLocation, setUserLocation] = useState(null)
	const [locating, setLocating] = useState(false)

	const resolveLocation = useCallback(async silent => {
		setLocating(true)
		try {
			const permission = await Location.requestForegroundPermissionsAsync()
			if (permission.status !== 'granted') {
				if (!silent) {
					Alert.alert('محتاجين إذن الموقع', 'فعّل إذن الموقع من الإعدادات عشان نحدد مكانك.', [
						{ text: 'إلغاء', style: 'cancel' },
						{ text: 'فتح الإعدادات', onPress: () => Linking.openSettings() },
					])
				}
				return null
			}
			const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
			const next = { lat: position.coords.latitude, lng: position.coords.longitude }
			setUserLocation(next)
			return next
		} catch {
			if (!silent) Alert.alert('تعذر تحديد موقعك', 'تأكد من تشغيل الـ GPS')
			return null
		} finally {
			setLocating(false)
		}
	}, [])

	const locate = useCallback(() => resolveLocation(false), [resolveLocation])
	const silentLocate = useCallback(() => resolveLocation(true), [resolveLocation])

	return { locate, silentLocate, locating, userLocation }
}