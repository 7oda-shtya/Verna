import React, { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { requestOtpRequest } from '../../api/auth.api';
import { getApiError } from '../../utils/apiError';
import { toLatinDigits } from '../../utils/text';
import useCountdown from '../../hooks/useCountdown';
import AppTextField from '../components/AppTextField';
import { useTheme } from '../../theme/useTheme';
import AuthBackdrop from '../components/AuthBackdrop';

function normalizeEgyptianPhone(value) {
	const digits = toLatinDigits(value).replace(/\D/g, '');
	const local = digits.startsWith('20') ? digits.slice(2) : digits.startsWith('0') ? digits.slice(1) : digits;
	return /^(10|11|12|15)\d{8}$/.test(local) ? `+20${local}` : null;
}

export default function ForgotPasswordScreen({ navigation, route }) {
	const { theme } = useTheme();
	const accountPhone = useSelector(state => state.auth.phone);
	const accountMode = Boolean(route?.params?.accountMode);
	const { colors } = theme;
	const [phoneInput, setPhoneInput] = useState(route?.params?.phone || (accountMode ? accountPhone || '' : ''));
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState('');
	const [rateLimited, setRateLimited] = useState(false);
	const requestLock = useRef(false);
	const countdown = useCountdown();

	const requestCode = async () => {
		if (requestLock.current) return;
		const phone = normalizeEgyptianPhone(phoneInput);
		if (!phone) {
			setError('أدخل رقم هاتف مصري صحيح');
			return;
		}
		requestLock.current = true;
		setLoading(true);
		setError('');
		setRateLimited(false);
		try {
			const response = await requestOtpRequest(phone, 'PASSWORD_RESET');
			const cooldownSeconds = Number(response.data?.data?.retryAfterSeconds) || 60;
			navigation.navigate('OtpVerification', {
				phone,
				purpose: 'PASSWORD_RESET',
				accountMode,
				cooldownSeconds,
			});
		} catch (requestError) {
			const apiError = getApiError(requestError);
			setError(apiError.code === 'RATE_LIMITED' ? '' : apiError.message);
			if (apiError.code === 'RATE_LIMITED') {
				setRateLimited(true);
				countdown.start(apiError.retryAfterSeconds);
			}
		} finally {
			requestLock.current = false;
			setLoading(false);
		}
	};

	return (
		<SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
			<AuthBackdrop>
				<KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
					<ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }} keyboardShouldPersistTaps='handled' keyboardDismissMode='on-drag'>
						<View style={{ ...theme.components.card, width: '100%', maxWidth: 448, alignSelf: 'center', padding: 22, gap: 16, backgroundColor: colors.overlay, borderRadius: 20 }}>
							<Pressable onPress={() => navigation.goBack()} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
								<Ionicons name='arrow-back' size={24} color={colors.textPrimary} />
							</Pressable>
							<Text style={{ color: colors.textPrimary, fontSize: 25, fontWeight: '800', textAlign: 'center' }}>استعادة كلمة السر</Text>
							<Text style={{ color: colors.textSecondary, textAlign: 'center' }}>اكتب رقم الهاتف المسجل بحسابك</Text>
							<AppTextField kind='phone' label='رقم الهاتف' value={phoneInput} onChangeText={value => { setPhoneInput(value); setError(''); setRateLimited(false); }} placeholder='01xxxxxxxxx' error={error} />
							{rateLimited ? <Text style={{ color: colors.warning, textAlign: 'center' }}>حاول بعد {countdown.formatted}</Text> : null}
							<Pressable
								disabled={loading || countdown.seconds > 0}
								onPress={requestCode}
								style={{ ...theme.components.primaryButton, minHeight: 48, padding: 14, alignItems: 'center', justifyContent: 'center', opacity: loading || countdown.seconds > 0 ? 0.65 : 1 }}
							>
								{loading ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ ...theme.components.primaryButtonText, textAlign: 'center' }}>{countdown.seconds > 0 ? `حاول بعد ${countdown.formatted}` : 'إرسال رمز الاستعادة'}</Text>}
							</Pressable>
						</View>
					</ScrollView>
				</KeyboardAvoidingView>
			</AuthBackdrop>
		</SafeAreaView>
	);
}
