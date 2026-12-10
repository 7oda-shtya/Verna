import React from 'react'
import { Pressable } from 'react-native'
import { useTheme } from '../../theme/useTheme'

export default function MapControlButton({ children, onPress, accessibilityLabel, style, ...pressableProps }) {
	const { theme } = useTheme()

	return (
		<Pressable
			{...pressableProps}
			onPress={onPress}
			accessibilityRole='button'
			accessibilityLabel={accessibilityLabel}
			hitSlop={8}
			style={[
				{
					width: 44,
					height: 44,
					borderRadius: 22,
					alignItems: 'center',
					justifyContent: 'center',
					backgroundColor: theme.colors.overlay,
					...theme.shadows.floating,
				},
				style,
			]}
		>
			{children}
		</Pressable>
	)
}
