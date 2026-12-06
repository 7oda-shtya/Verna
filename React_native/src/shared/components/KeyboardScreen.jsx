import React from 'react';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

export default function KeyboardScreen({
	children,
	scrollRef,
	style,
	contentContainerStyle,
	bottomOffset = 24,
	keyboardShouldPersistTaps = 'handled',
	keyboardDismissMode = 'on-drag',
	...scrollViewProps
}) {
	const insets = useSafeAreaInsets();
	const callerContentStyle = StyleSheet.flatten(contentContainerStyle) || {};
	const requestedPaddingBottom = typeof callerContentStyle.paddingBottom === 'number'
		? callerContentStyle.paddingBottom
		: 0;
	const paddingBottom = Math.max(insets.bottom + 24, requestedPaddingBottom);

	return (
		<KeyboardAwareScrollView
			ref={scrollRef}
			{...scrollViewProps}
			style={[{ flex: 1 }, style]}
			contentContainerStyle={[{ flexGrow: 1 }, callerContentStyle, { paddingBottom }]}
			bottomOffset={bottomOffset}
			keyboardShouldPersistTaps={keyboardShouldPersistTaps}
			keyboardDismissMode={keyboardDismissMode}
		>
			{children}
		</KeyboardAwareScrollView>
	);
}
