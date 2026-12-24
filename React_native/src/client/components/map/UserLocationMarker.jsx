import React, { useEffect } from 'react'
import { Text, View } from 'react-native'
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { useTheme } from '../../../theme/useTheme'

const HALO = 56
const AREA = 90
const halo = { position: 'absolute', width: HALO, height: HALO, borderRadius: HALO / 2 }

export default function UserLocationMarker({ label = 'موقعي' }) {
	const { theme } = useTheme()
	const { colors } = theme
	const pulse = useSharedValue(0)

	useEffect(() => {
		pulse.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false)
		return () => cancelAnimation(pulse)
	}, [pulse])

	const ringStyle = useAnimatedStyle(() => ({
		opacity: 0.18 * (1 - pulse.value),
		transform: [{ scale: 1 + 0.6 * pulse.value }],
	}))

	return (
		<View pointerEvents='none' style={{ alignItems: 'center', paddingTop: 4 }}>
			<View style={{ width: AREA, height: AREA, alignItems: 'center', justifyContent: 'center' }}>
				<View style={{ ...halo, backgroundColor: colors.info, opacity: 0.18 }} />
				<Animated.View style={[halo, { backgroundColor: colors.info }, ringStyle]} />
				<View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: colors.info, borderWidth: 3, borderColor: '#FFFFFF', ...theme.shadows.floating }} />
			</View>
			<View style={{ marginTop: -18, height: 22, paddingHorizontal: 9, justifyContent: 'center', borderRadius: 11, backgroundColor: colors.overlay, borderColor: colors.border, borderWidth: 1 }}>
				<Text style={{ color: colors.textPrimary, fontSize: 11, fontWeight: '800' }}>{label}</Text>
			</View>
		</View>
	)
}