import React from 'react';
import { View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/useTheme';

export default function KeyboardStickyCard({
	children,
	style,
	cardStyle,
	offset,
	...stickyViewProps
}) {
	const { theme } = useTheme();
	const insets = useSafeAreaInsets();

	return (
		<KeyboardStickyView
			{...stickyViewProps}
			offset={offset ?? { closed: 0, opened: insets.bottom - 4 }}
			style={[style, { paddingBottom: insets.bottom + 8 }]}
		>
			<View style={[theme.components.card, { padding: 12 }, cardStyle]}>
				{children}
			</View>
		</KeyboardStickyView>
	);
}
