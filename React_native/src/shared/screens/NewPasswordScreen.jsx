import React, { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import BackIcon from '../components/BackIcon';
import { useDispatch } from 'react-redux';
import { resetPasswordRequest } from '../../api/auth.api';
import { logout } from '../../redux/slices/client/authSlice';
import { getApiError } from '../../utils/apiError';
import useCountdown from '../../hooks/useCountdown';
import AppTextField from '../components/AppTextField';
import { useTheme } from '../../theme/useTheme';
import AuthBackdrop from '../components/AuthBackdrop';
import KeyboardScreen from '../components/KeyboardScreen';

const OTP_ERRORS = ['OTP_EXPIRED', 'OTP_INVALID', 'OTP_LOCKED'];

export default function NewPasswordScreen({ navigation, route }) {
	const { theme } = useTheme();
	const { colors } = theme;
	const dispatch = useDispatch();
	const { phone, code, accountMode } = route?.params || {};
	const [newPassword, setNewPassword] = useState('');
	const [confirmPassword, setConfirmPassword] = useState('');
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState('');
	const [recoveryRequired, setRecoveryRequired] = useState(false);
	const [rateLimited, setRateLimited] = useState(false);
	const submitLock = useRef(false);
	const countdown = useCountdown();

	const handleBack = () => {
		Keyboard.dismiss();
		if (navigation.canGoBack()) {
			navigation.goBack();
			return;
		}
		navigation.reset({ index: 0, routes: [{ name: accountMode ? 'ClientTabs' : 'Login' }] });
	};

	const submit = async () => {
		if (submitLock.current) return;
		if (newPassword.length < 8) {
			setError('كلمة السر الجديدة لازم تكون 8 أحرف على الأقل');
			return;
		}
		if (newPassword !== confirmPassword) {
			setError('كلمتا السر الجديدتان غير متطابقتين');
			return;
		}
		submitLock.current = true;
		setLoading(true);
		setError('');
		setRecoveryRequired(false);
		setRateLimited(false);
		try {
			await resetPasswordRequest(phone, code, newPassword);
			Keyboard.dismiss();
			if (accountMode) await dispatch(logout()).unwrap();
			navigation.replace('Login', { confirmation: 'تم تغيير كلمة السر بنجاح. يمكنك تسجيل الدخول الآن.', phone });
		} catch (resetError) {
			const apiError = getApiError(resetError);
			if (OTP_ERRORS.includes(apiError.code)) {
				setRecoveryRequired(true);
			} else if (apiError.code === 'RATE_LIMITED') {
				setRateLimited(true);
				countdown.start(apiError.retryAfterSeconds);
			} else {
				setError(apiError.message);
			}
		} finally {
			submitLock.current = false;
			setLoading(false);
		}
	};

	return (
		<SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
			<AuthBackdrop>
				<KeyboardScreen contentContainerStyle={{ justifyContent: 'center', padding: 24 }}>
						<View style={{ ...theme.components.card, width: '100%', maxWidth: 448, alignSelf: 'center', padding: 22, gap: 16, backgroundColor: colors.overlay, borderRadius: 20 }}>
							<Pressable disabled={loading} onPress={handleBack} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
								<BackIcon size={24} color={colors.textPrimary} />
							</Pressable>
							<Text style={{ color: colors.textPrimary, fontSize: 25, fontWeight: '800', textAlign: 'center' }}>كلمة السر الجديدة</Text>
							<Text style={{ color: colors.textSecondary, textAlign: 'center' }}>اختر كلمة سر قوية لحسابك</Text>
							<AppTextField kind='newPassword' label='كلمة السر الجديدة' value={newPassword} onChangeText={value => { setNewPassword(value); setError(''); }} placeholder='8 أحرف على الأقل' returnKeyType='next' />
							<AppTextField kind='newPassword' label='تأكيد كلمة السر الجديدة' value={confirmPassword} onChangeText={value => { setConfirmPassword(value); setError(''); }} placeholder='أعد كتابة كلمة السر' returnKeyType='done' onSubmitEditing={submit} />
							{error ? <Text style={{ color: colors.error, textAlign: 'center' }}>{error}</Text> : null}
							{recoveryRequired ? (
								<View style={{ gap: 10 }}>
									<Text style={{ color: colors.error, textAlign: 'center' }}>انتهت صلاحية رمز التحقق، اطلب رمز جديد</Text>
									<Pressable onPress={() => { Keyboard.dismiss(); navigation.navigate('ForgotPassword', { accountMode, phone }); }} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primary }}>
										<Text style={{ color: colors.onPrimary, fontWeight: '800' }}>اطلب رمز جديد</Text>
									</Pressable>
								</View>
							) : null}
							{rateLimited ? <Text style={{ color: colors.warning, textAlign: 'center' }}>حاول بعد {countdown.formatted}</Text> : null}
							<Pressable disabled={loading || countdown.seconds > 0} onPress={submit} style={{ ...theme.components.primaryButton, minHeight: 48, padding: 14, alignItems: 'center', justifyContent: 'center', opacity: loading || countdown.seconds > 0 ? 0.65 : 1 }}>
								{loading ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ ...theme.components.primaryButtonText, textAlign: 'center' }}>تعيين كلمة السر الجديدة</Text>}
							</Pressable>
						</View>
				</KeyboardScreen>
			</AuthBackdrop>
		</SafeAreaView>
	);
}
