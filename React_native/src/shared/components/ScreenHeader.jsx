import React from 'react'
import { Pressable, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import BackIcon from './BackIcon'
import { useTheme } from '../../theme/useTheme'

export default function ScreenHeader({ title, right }) {
	const insets = useSafeAreaInsets()
	const navigation = useNavigation()
	const { theme } = useTheme()
	const { colors } = theme

	return (
		<View style={{ height: 56 + insets.top, paddingTop: insets.top, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
			<Pressable
				onPress={() => navigation.goBack()}
				hitSlop={8}
				accessibilityRole='button'
				accessibilityLabel='رجوع'
				style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
				<BackIcon size={24} color={colors.textPrimary} />
			</Pressable>
			<View style={{ flex: 1, alignItems: 'flex-start' }}>
				<Text numberOfLines={1} style={{ ...theme.typography.title, color: colors.textPrimary }}>{title}</Text>
			</View>
			{right}
		</View>
	)
}