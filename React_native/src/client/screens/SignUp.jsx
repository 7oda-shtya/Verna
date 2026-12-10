import React, { useCallback, useRef, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Image, Keyboard, Pressable, Text, View } from 'react-native';
import { useDispatch } from 'react-redux';
import { clearAuthError, register } from '../../redux/slices/client/authSlice';
import { useTheme } from '../../theme/useTheme';
import { useFocusEffect } from '@react-navigation/native';
import AuthBackdrop from '../../shared/components/AuthBackdrop';
import AppTextField from '../../shared/components/AppTextField';
import KeyboardScreen from '../../shared/components/KeyboardScreen';

const initialFieldErrors = { name: '', username: '', phone: '', email: '', password: '', confirmPassword: '' };

const Field = ({ label, error, children, className = '', theme }) => {
	return (
	<View className={`mb-4 ${className}`}>
		<Text className='text-right mb-2 text-sm' style={{ color: theme.colors.textSecondary }}>{label}</Text>
		{children}
		{error ? <Text className='text-xs mt-1 text-right' style={{ color: theme.colors.error }}>{error}</Text> : null}
	</View>
	);
};

const ClientSignUp = ({ navigation }) => {
	const dispatch = useDispatch();
	const { theme } = useTheme();
	const [loading, setLoading] = useState(false);

	const [name, setName] = useState('');
	const [username, setUsername] = useState('');
	const [phone, setPhone] = useState('');
	const [email, setEmail] = useState('');
	const [referralCode, setReferralCode] = useState('');
	const [password, setPassword] = useState('');
	const [confirmPassword, setConfirmPassword] = useState('');

	const [fieldErrors, setFieldErrors] = useState(initialFieldErrors);
	const [generalError, setGeneralError] = useState('');
	const fieldRefs = useRef({});

	useFocusEffect(
		useCallback(() => {
			const timer = setTimeout(() => {
				dispatch(clearAuthError());
				setFieldErrors(initialFieldErrors);
				setGeneralError('');
			}, 0);
			return () => clearTimeout(timer);
		}, [dispatch]),
	);

	const clearFieldError = field => {
		if (fieldErrors[field]) setFieldErrors(prev => ({ ...prev, [field]: '' }));
		if (generalError) setGeneralError('');
	};

	const validateLocally = (cleanedPhone) => {
		const errors = { ...initialFieldErrors };
		if (!name.trim()) errors.name = 'الاسم مطلوب';
		if (!username.trim()) errors.username = 'اسم المستخدم مطلوب';

		if (!phone.trim()) {
			errors.phone = 'رقم الهاتف مطلوب';
		} else {
			const egPhoneRegex = /^(10|11|12|15)\d{8}$/;
			if (!egPhoneRegex.test(cleanedPhone)) {
				errors.phone = 'أدخل رقم هاتف مصري صحيح';
			}
		}

		if (!password) errors.password = 'كلمة المرور مطلوبة';
		else if (password.length < 8) errors.password = 'كلمة السر لازم تكون 8 أحرف على الأقل';
		if (!confirmPassword) errors.confirmPassword = 'تأكيد كلمة المرور مطلوب';
		if (password && confirmPassword && password !== confirmPassword) errors.confirmPassword = 'كلمتا السر مش متطابقتين';

		setFieldErrors(errors);
		return Object.values(errors).every(e => e === '');
	};

	const handleRegister = async () => {
		setGeneralError('');

		let cleanedPhone = phone.trim();
		if (cleanedPhone.startsWith('0')) {
			cleanedPhone = cleanedPhone.substring(1);
		}

		if (!validateLocally(cleanedPhone)) return;

		setLoading(true);
		try {
			await dispatch(
				register({
					name,
					username,
					phone: `+20${cleanedPhone}`,
					email: email || undefined,
					referralCode: referralCode.trim() || undefined,
					password,
				}),
			).unwrap();
			Keyboard.dismiss();
		} catch (err) {
			if (err?.field && err.field in initialFieldErrors) {
				setFieldErrors(prev => ({ ...prev, [err.field]: err.message }));
			} else {
				setGeneralError(err?.message || 'حصل خطأ، حاول تاني');
			}
		} finally {
			setLoading(false);
		}
	};

	return (
		<SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: theme.colors.background }}>
			<StatusBar style={theme.statusBarStyle} />

			<AuthBackdrop>
				<KeyboardScreen contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingVertical: 32, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
						<View className='w-full max-w-md self-center items-center'>
								<Image source={require('../../../assets/images/Logo.png')} resizeMode='contain' className='h-20 w-52 mb-6' />

								<View className='w-full px-4 py-6 rounded-2xl shadow-2xl' style={{ backgroundColor: theme.colors.overlay, borderColor: theme.colors.border, borderWidth: theme.borderWidths.subtle }}>
									<Text className='text-center text-2xl font-bold mb-6' style={{ color: theme.colors.textPrimary }}>إنشاء حساب جديد</Text>

									{generalError ? (
										<View className='mb-4 rounded-xl px-3 py-2' style={{ backgroundColor: theme.colors.errorMuted, borderColor: theme.colors.error, borderWidth: theme.borderWidths.subtle }}>
											<Text className='text-center text-sm' style={{ color: theme.colors.error }}>{generalError}</Text>
										</View>
									) : null}

									<Field label='الاسم بالكامل' error={fieldErrors.name} theme={theme}>
										<AppTextField
											kind='name'
											icon='person-outline'
											inputRef={ref => { fieldRefs.current.name = ref; }}
											placeholder='اسمك بالكامل'
											value={name}
											onChangeText={t => {
												setName(t);
												clearFieldError('name');
											}}
											returnKeyType='next'
											onSubmitEditing={() => fieldRefs.current.username?.focus()}
										/>
									</Field>

									<Field label='اسم المستخدم' error={fieldErrors.username} theme={theme}>
										<AppTextField
											kind='username'
											icon='at-outline'
											inputRef={ref => { fieldRefs.current.username = ref; }}
											placeholder='اسم المستخدم'
											value={username}
											onChangeText={t => {
												setUsername(t);
												clearFieldError('username');
											}}
											returnKeyType='next'
											onSubmitEditing={() => fieldRefs.current.phone?.focus()}
										/>
									</Field>

									<Field label='رقم الهاتف' error={fieldErrors.phone} theme={theme}>
										<AppTextField
											kind='phone'
											icon={<Text style={{ writingDirection: 'ltr', color: theme.colors.textSecondary }}>+20</Text>}
											inputRef={ref => { fieldRefs.current.phone = ref; }}
											placeholder='ادخل رقم الهاتف'
											value={phone}
											onChangeText={t => {
												setPhone(t);
												clearFieldError('phone');
											}}
											returnKeyType='next'
											onSubmitEditing={() => fieldRefs.current.email?.focus()}
										/>
									</Field>

									<Field
										theme={theme}
										label={
											<>
												البريد الإلكتروني <Text className='text-xs' style={{ color: theme.colors.textMuted }}>(اختياري)</Text>
											</>
										}
										error={fieldErrors.email}>
										<AppTextField
											kind='email'
											icon='mail-outline'
											inputRef={ref => { fieldRefs.current.email = ref; }}
											placeholder='example@email.com'
											value={email}
											onChangeText={t => {
												setEmail(t);
												clearFieldError('email');
											}}
											returnKeyType='next'
											onSubmitEditing={() => fieldRefs.current.referralCode?.focus()}
										/>
									</Field>

									<Field label='كود الدعوة (اختياري)' theme={theme}>
										<AppTextField
											kind='code'
											icon='gift-outline'
											inputRef={ref => { fieldRefs.current.referralCode = ref; }}
											placeholder='أدخل كود الدعوة لو عندك'
											value={referralCode}
											onChangeText={setReferralCode}
											returnKeyType='next'
											onSubmitEditing={() => fieldRefs.current.password?.focus()}
										/>
									</Field>

									<Field label='كلمة المرور' error={fieldErrors.password} theme={theme}>
										<AppTextField
											kind='newPassword'
											icon='lock-closed-outline'
											inputRef={ref => { fieldRefs.current.password = ref; }}
											placeholder='••••••••'
											value={password}
											onChangeText={t => {
												setPassword(t);
												clearFieldError('password');
												clearFieldError('confirmPassword');
											}}
											returnKeyType='next'
											onSubmitEditing={() => fieldRefs.current.confirmPassword?.focus()}
										/>
									</Field>

									<Field label='تأكيد كلمة المرور' error={fieldErrors.confirmPassword} className='mb-0' theme={theme}>
										<AppTextField
											kind='newPassword'
											icon='lock-closed-outline'
											inputRef={ref => { fieldRefs.current.confirmPassword = ref; }}
											placeholder='••••••••'
											value={confirmPassword}
											onChangeText={t => {
												setConfirmPassword(t);
												clearFieldError('confirmPassword');
											}}
											returnKeyType='done'
											onSubmitEditing={handleRegister}
										/>
									</Field>

									<Pressable
										onPress={handleRegister}
										disabled={loading}
										className='relative mt-6 overflow-hidden rounded-2xl py-4'
										style={{
											opacity: loading ? 0.7 : 1,
											backgroundColor: theme.colors.primary,
											...theme.shadows.floating,
										}}>
										{loading ? <ActivityIndicator color={theme.colors.onPrimary} /> : <Text className='text-center text-lg font-bold' style={{ color: theme.colors.onPrimary }}>إنشاء حساب</Text>}
									</Pressable>
								</View>

								<View className='mt-6 flex-row items-center justify-center gap-2'>
									<Text style={{ color: theme.colors.textSecondary }}>عندك حساب بالفعل؟</Text>
									<Pressable onPress={() => { Keyboard.dismiss(); navigation.navigate('Login'); }}>
											<Text style={{ color: theme.colors.primary, fontWeight: '700', textDecorationLine: 'underline' }}>سجل دخولك</Text>
									</Pressable>
								</View>
						</View>
				</KeyboardScreen>
			</AuthBackdrop>
		</SafeAreaView>
	);
};

export default ClientSignUp;
