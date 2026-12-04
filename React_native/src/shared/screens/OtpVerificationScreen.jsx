import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, InteractionManager, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { requestOtpRequest, verifyOtpRequest } from '../../api/auth.api';
import { getApiError } from '../../utils/apiError';
import { toLatinDigits } from '../../utils/text';
import useCountdown from '../../hooks/useCountdown';
import AppTextField from '../components/AppTextField';
import { useTheme } from '../../theme/useTheme';
import AuthBackdrop from '../components/AuthBackdrop';

const CODE_LENGTH = 6;
const PHONE_VERIFICATION = 'PHONE_VERIFICATION';

/**
 * @param {import('@react-navigation/native').NativeStackScreenProps<any, any> & {
 *   phone?: string;
 *   purpose?: string;
 *   onVerified?: (code: string) => void;
 * }} [props]
 */
export default function OtpVerificationScreen({ navigation, route, phone: phoneProp, purpose: purposeProp, onVerified } = {}) {
	const { theme } = useTheme();
	const { colors } = theme;
	const phone = phoneProp || route?.params?.phone;
	const purpose = purposeProp || route?.params?.purpose || PHONE_VERIFICATION;
	const accountMode = Boolean(route?.params?.accountMode);
	const shouldRequestOnMount = purpose === PHONE_VERIFICATION;
	const inputRefs = useRef([]);
	const digitsRef = useRef(Array(CODE_LENGTH).fill(''));
	const requestedOnMount = useRef(false);
	const resendLock = useRef(false);
	const verifying = useRef(false);
	const cooldown = useCountdown(shouldRequestOnMount ? 0 : route?.params?.cooldownSeconds ?? 60);
	const [digits, setDigits] = useState(Array(CODE_LENGTH).fill(''));
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState('');
	const [errorCode, setErrorCode] = useState(null);
	const [attemptsLeft, setAttemptsLeft] = useState(null);
	const [notice, setNotice] = useState('');

	const focusIndex = index => inputRefs.current[index]?.focus();
	const updateDigits = next => {
		digitsRef.current = next;
		setDigits(next);
	};

	const requestCode = useCallback(async () => {
		if (!phone) {
			setError('رقم الهاتف غير متاح، سجّل الدخول مرة أخرى وحاول من جديد');
			return;
		}
		if (resendLock.current || cooldown.seconds > 0) return;
		resendLock.current = true;
		setLoading(true);
		setError('');
		setErrorCode(null);
		try {
			const response = await requestOtpRequest(phone, purpose);
			cooldown.start(Number(response.data?.data?.retryAfterSeconds) || 60);
			setNotice(response.data?.data?.alreadySent ? 'رمز التحقق ما زال صالحًا وتم إرساله بالفعل' : 'تم إرسال رمز تحقق جديد إلى رقم هاتفك');
			requestAnimationFrame(() => focusIndex(0));
		} catch (requestError) {
			const apiError = getApiError(requestError);
			setErrorCode(apiError.code);
			setError(apiError.code === 'RATE_LIMITED' ? '' : apiError.message);
			if (apiError.code === 'RATE_LIMITED') cooldown.start(apiError.retryAfterSeconds);
		} finally {
			resendLock.current = false;
			setLoading(false);
		}
	}, [cooldown, phone, purpose]);

	const verifyCode = useCallback(async value => {
		if (verifying.current || value.length !== CODE_LENGTH) return;
		verifying.current = true;
		setLoading(true);
		setError('');
		setErrorCode(null);
		setAttemptsLeft(null);
		try {
			await verifyOtpRequest(phone, value, purpose);
			if (onVerified) {
				onVerified(value);
				return;
			}
			navigation?.replace('NewPassword', { phone, code: value, accountMode });
		} catch (verifyError) {
			const apiError = getApiError(verifyError);
			const clearedDigits = Array(CODE_LENGTH).fill('');
			digitsRef.current = clearedDigits;
			setDigits(clearedDigits);
			setError(apiError.message);
			setErrorCode(apiError.code);
			setAttemptsLeft(apiError.attemptsLeft);
			requestAnimationFrame(() => focusIndex(0));
		} finally {
			verifying.current = false;
			setLoading(false);
		}
	}, [accountMode, navigation, onVerified, phone, purpose]);

	useEffect(() => {
		const interaction = InteractionManager.runAfterInteractions(() => focusIndex(0));
		return () => interaction.cancel();
	}, []);

	useEffect(() => {
		if (!shouldRequestOnMount || requestedOnMount.current) return;
		requestedOnMount.current = true;
		requestCode();
	}, [requestCode, shouldRequestOnMount]);

	const handleChangeAt = (index, value) => {
		if (verifying.current || loading || (errorCode === 'RATE_LIMITED' && cooldown.seconds > 0)) return;
		const digitsOnly = toLatinDigits(value).replace(/\D/g, '');
		const next = [...digitsRef.current];
		if (!digitsOnly) {
			next[index] = '';
			updateDigits(next);
			return;
		}
		if (digitsOnly.length > 1) {
			for (let offset = 0; offset < digitsOnly.length && index + offset < CODE_LENGTH; offset += 1) {
				next[index + offset] = digitsOnly[offset];
			}
		} else {
			next[index] = digitsOnly[0];
		}
		updateDigits(next);
		setError('');
		setErrorCode(null);
		setAttemptsLeft(null);
		setNotice('');
		const joined = next.join('');
		if (next.every(Boolean)) {
			verifyCode(joined);
			return;
		}
		const target = digitsOnly.length > 1 ? Math.min(index + digitsOnly.length, CODE_LENGTH - 1) : index + 1;
		if (target < CODE_LENGTH) requestAnimationFrame(() => focusIndex(target));
	};

	const handleKeyPressAt = (index, key) => {
		if (key === 'Backspace' && !digits[index] && index > 0) requestAnimationFrame(() => focusIndex(index - 1));
	};

	const isPhoneVerification = purpose === PHONE_VERIFICATION;
	const rateLimited = errorCode === 'RATE_LIMITED' && cooldown.seconds > 0;
	const canRequestCode = cooldown.seconds === 0 && !loading;

	return (
		<SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
			<AuthBackdrop>
				<KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
					<ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 28 }} keyboardShouldPersistTaps='handled' keyboardDismissMode='on-drag'>
						<View style={{ alignItems: 'center', marginBottom: 24 }}>
							<Text style={{ color: colors.textPrimary, fontSize: 28, fontWeight: '800' }}>التحقق من الرمز</Text>
						</View>
						<View style={{ width: '100%', maxWidth: 460, alignSelf: 'center', borderRadius: 22, borderWidth: 1, paddingHorizontal: 20, paddingVertical: 26, gap: 18, borderColor: colors.border, backgroundColor: colors.surface, ...theme.shadows.card }}>
							{navigation?.canGoBack?.() && !isPhoneVerification ? (
								<Pressable onPress={() => navigation.goBack()} hitSlop={12} style={{ minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' }}>
									<Ionicons name='arrow-back' size={24} color={colors.textPrimary} />
								</Pressable>
							) : null}
							<Text style={{ color: colors.textPrimary, fontSize: 22, fontWeight: '800', textAlign: 'center' }}>{isPhoneVerification ? 'تأكيد رقم الهاتف' : 'تأكيد الرمز'}</Text>
							<Text style={{ color: colors.textSecondary, fontSize: 15, textAlign: 'center', lineHeight: 22 }}>أدخل رمز التحقق المكون من 6 أرقام المرسل إلى</Text>
							<Text style={{ color: colors.textPrimary, fontSize: 15, textAlign: 'center', fontWeight: '700', writingDirection: 'ltr' }}>{phone || 'رقم هاتفك'}</Text>

							<View style={{ direction: 'ltr', flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
								{digits.map((digit, index) => {
									const active = digit === '' && digits.slice(0, index).every(Boolean);
									return (
										<AppTextField
											key={index}
											kind='otp'
											containerStyle={{ flex: 1 }}
											inputRef={ref => { inputRefs.current[index] = ref; }}
											value={digit}
											onChangeText={value => handleChangeAt(index, value)}
											onKeyPress={({ nativeEvent }) => handleKeyPressAt(index, nativeEvent.key)}
											autoComplete={index === 0 ? 'sms-otp' : 'off'}
											textContentType={index === 0 ? 'oneTimeCode' : 'none'}
											maxLength={CODE_LENGTH}
											editable={!loading && !rateLimited}
											selectTextOnFocus
											invalid={errorCode === 'OTP_INVALID'}
											fieldStyle={{
												height: 54,
												minHeight: 54,
												borderWidth: 1.5,
												borderRadius: 13,
												borderColor: errorCode === 'OTP_INVALID' ? colors.error : active ? colors.primary : colors.border,
												backgroundColor: digit ? colors.surfaceElevated : colors.inputBackground,
												paddingHorizontal: 0,
											}}
											style={{
												paddingHorizontal: 0,
												paddingVertical: 0,
												minHeight: 54,
												textAlign: 'center',
												fontSize: 22,
												fontWeight: '800',
											}}
										/>
									);
								})}
							</View>

							{loading ? <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.textSecondary }}>جاري التحقق من الرمز...</Text></View> : null}
							{error ? <Text style={{ color: errorCode === 'OTP_EXPIRED' || errorCode === 'OTP_LOCKED' ? colors.error : colors.textSecondary, textAlign: 'center', lineHeight: 21 }}>{errorCode === 'OTP_INVALID' && attemptsLeft !== null ? `الكود غلط، باقي ${attemptsLeft} محاولات` : error}</Text> : null}
							{rateLimited ? <Text style={{ color: colors.warning, textAlign: 'center' }}>حاول بعد {cooldown.formatted}</Text> : null}
							{notice ? <Text style={{ color: colors.success, textAlign: 'center' }}>{notice}</Text> : null}

							{errorCode === 'OTP_EXPIRED' || errorCode === 'OTP_LOCKED' ? (
								<Pressable disabled={!canRequestCode} onPress={requestCode} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: canRequestCode ? colors.primary : colors.surfaceElevated }}>
									<Text style={{ color: canRequestCode ? colors.onPrimary : colors.textDisabled, fontWeight: '800' }}>{cooldown.seconds ? `اطلب كود جديد بعد ${cooldown.formatted}` : 'اطلب كود جديد'}</Text>
								</Pressable>
							) : null}
							<Pressable disabled={!canRequestCode} onPress={requestCode} style={{ minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 10 }}>
								<Text style={{ color: canRequestCode ? colors.primary : colors.textDisabled, fontWeight: '700', textAlign: 'center' }}>
									{cooldown.seconds > 0 ? `إعادة إرسال الرمز خلال ${cooldown.formatted}` : 'لم يصلك الرمز؟ إعادة الإرسال'}
								</Text>
							</Pressable>
						</View>
					</ScrollView>
				</KeyboardAvoidingView>
			</AuthBackdrop>
		</SafeAreaView>
	);
}
