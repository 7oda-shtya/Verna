import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { THEME_LIST } from '../../../theme/themes';
import AppTextField from '../AppTextField';

const previewStores = Object.fromEntries(THEME_LIST.map(theme => [
	theme.id,
	configureStore({
		reducer: (state = { theme: { current: theme.id } }) => state,
	}),
]));

function ThemeFieldPreview({ theme }) {
	const [value, setValue] = useState('');

	return (
		<Provider store={previewStores[theme.id]}>
			<View style={{ padding: 16, gap: 12, borderRadius: 16, backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderWidth: 1 }}>
				<Text style={{ color: theme.colors.textPrimary, fontSize: 16, fontWeight: '700' }}>{theme.label}</Text>
				<AppTextField
					kind='text'
					label='AppTextField'
					value={value}
					onChangeText={setValue}
					placeholder='اكتب نصًا للتجربة'
				/>
			</View>
		</Provider>
	);
}

export default function AppTextFieldThemePreview() {
	if (!__DEV__) return null;

	return (
		<ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
			{THEME_LIST.map(theme => <ThemeFieldPreview key={theme.id} theme={theme} />)}
		</ScrollView>
	);
}
