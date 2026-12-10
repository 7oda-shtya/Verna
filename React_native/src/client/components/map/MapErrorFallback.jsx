import React from 'react'
import { Pressable, Text, View } from 'react-native'
import { useTheme } from '../../../theme/useTheme'

export default function MapErrorFallback({ onRetry, onClearDraftAndRetry }) {
	const { theme } = useTheme()

	return (
		<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: theme.colors.surface }}>
			<Text style={{ color: theme.colors.textSecondary, textAlign: 'center' }}>تعذر تحميل الخريطة</Text>
			<Pressable onPress={onRetry} style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: theme.colors.primary }}>
				<Text style={{ color: theme.colors.onPrimary, fontWeight: '700' }}>إعادة المحاولة</Text>
			</Pressable>
			{onClearDraftAndRetry ? (
				<Pressable onPress={onClearDraftAndRetry} style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceElevated }}>
					<Text style={{ color: theme.colors.primary, fontWeight: '700' }}>مسح المسودة وإعادة المحاولة</Text>
				</Pressable>
			) : null}
		</View>
	)
}
