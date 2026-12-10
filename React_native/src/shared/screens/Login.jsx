import React, { useCallback, useRef, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Image, Keyboard, LayoutAnimation, Platform, Pressable, Text, View, UIManager } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDispatch, useSelector } from 'react-redux';
import AuthBackdrop from '../components/AuthBackdrop';
import AppTextField from '../components/AppTextField';
import KeyboardScreen from '../components/KeyboardScreen';
import { toLatinDigits } from '../../utils/text';
import { useTheme } from '../../theme/useTheme';
import { useFocusEffect } from '@react-navigation/native';

const authActions = process.env.APP_VARIANT === 'driver'
	? require('../../redux/slices/driver/authSlice')
	: require('../../redux/slices/client/authSlice');
const { login, clearAuthError } = authActions;

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
	UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function Login({ navigation, route }) {
	const dispatch = useDispatch();
	const { loading, error } = useSelector(state => state.auth);
	const { theme } = useTheme();
	const [identifier, setIdentifier] = useState(route?.params?.phone || '');
	const [password, setPassword] = useState('');
	const [fieldErrors, setFieldErrors] = useState({ phone: '', password: '' });
	const passwordRef = useRef(null);

	useFocusEffect(
		useCallback(() => {
			const timer = setTimeout(() => {
				dispatch(clearAuthError());
				setFieldErrors({ phone: '', password: '' });
			}, 0);
			return () => clearTimeout(timer);
		}, [dispatch]),
	);

	const errorTemplates = {
		phoneEmpty: 'ادخل رقم الهاتف أو اسم المستخدم',
		passwordEmpty: 'ادخل كلمة المرور',
	};

	const handleLogin = () => {
		let valid = true;
		let phoneErr = '';
		let passwordErr = '';
		const trimmedIdentifier = toLatinDigits(identifier.trim());
		const compactIdentifier = trimmedIdentifier.replace(/\s+/g, '');
		const isPhoneIdentifier = /^\+?\d+$/.test(compactIdentifier);
		let normalizedIdentifier = trimmedIdentifier;

		if (!trimmedIdentifier) {
			phoneErr = errorTemplates.phoneEmpty;
			valid = false;
		} else if (isPhoneIdentifier) {
			let cleanedPhone = compactIdentifier.replace(/^\+/, '');
			if (cleanedPhone.startsWith('20')) cleanedPhone = cleanedPhone.substring(2);
			else if (cleanedPhone.startsWith('0')) cleanedPhone = cleanedPhone.substring(1);
			if (!/^(10|11|12|15)\d{8}$/.test(cleanedPhone)) {
				phoneErr = 'أدخل رقم هاتف مصري صحيح';
				valid = false;
			} else {
				normalizedIdentifier = `+20${cleanedPhone}`;
			}
		}

		if (!password) {
			passwordErr = errorTemplates.passwordEmpty;
			valid = false;
		}

		LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
		setFieldErrors({ phone: phoneErr, password: passwordErr });
		if (!valid) return;
		dispatch(login({ identifier: normalizedIdentifier, password })).unwrap()
			.then(() => Keyboard.dismiss())
			.catch(() => {});
	};

	return (
		<SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: theme.colors.background }}>
			<StatusBar style={theme.statusBarStyle} />
			<Pressable
				className='absolute top-16 left-4 z-20 flex-row items-center gap-1 rounded-full px-3 py-2'
				style={{ backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border, borderWidth: theme.borderWidths.subtle, minHeight: 44 }}
				onPress={() => { Keyboard.dismiss(); navigation.navigate('Support'); }}
			>
				<Ionicons name='headset-outline' size={16} color={theme.colors.primary} />
				<Text style={{ ...theme.typography.subtitle, color: theme.colors.textPrimary }}>الدعم</Text>
			</Pressable>

			<AuthBackdrop>
				<KeyboardScreen contentContainerStyle={{ justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 28 }}>
						<View className='w-full max-w-md items-center'>
							<Image source={require('../../../assets/images/Logo.png')} resizeMode='contain' className='h-28 w-60 mb-8' />
							<View className='w-full px-4 py-6 rounded-2xl shadow-2xl' style={{ backgroundColor: theme.colors.overlay, borderColor: theme.colors.border, borderWidth: theme.borderWidths.subtle }}>
								<Text className='text-center mb-6' style={{ ...theme.typography.display, color: theme.colors.textPrimary }}>سجل دخولك الآن</Text>

								{error ? (
									<View className='mb-4 rounded-xl px-3 py-2' style={{ backgroundColor: theme.colors.errorMuted, borderColor: theme.colors.error, borderWidth: theme.borderWidths.subtle }}>
										<Text className='text-center' style={{ ...theme.typography.caption, color: theme.colors.error }}>{error}</Text>
									</View>
								) : null}
								{route?.params?.confirmation ? (
									<View className='mb-4 rounded-xl px-3 py-2' style={{ backgroundColor: theme.colors.primaryMuted }}>
										<Text className='text-center' style={{ ...theme.typography.caption, color: theme.colors.success }}>{route.params.confirmation}</Text>
									</View>
								) : null}

								<AppTextField
									kind='username'
									label='رقم الهاتف أو اسم المستخدم'
									icon='person-outline'
									value={identifier}
									onChangeText={text => {
										setIdentifier(toLatinDigits(text));
										if (fieldErrors.phone) setFieldErrors(current => ({ ...current, phone: '' }));
										if (error) dispatch(clearAuthError());
									}}
									placeholder='ادخل رقم الهاتف أو اسم المستخدم'
									error={fieldErrors.phone}
									returnKeyType='next'
									onSubmitEditing={() => passwordRef.current?.focus()}
									style={{ backgroundColor: theme.colors.inputBackground }}
								/>
								<AppTextField
									kind='password'
									label='كلمة المرور'
									inputRef={passwordRef}
									value={password}
									onChangeText={text => {
										setPassword(text);
										if (fieldErrors.password) setFieldErrors(current => ({ ...current, password: '' }));
										if (error) dispatch(clearAuthError());
									}}
									placeholder='••••••••'
									error={fieldErrors.password}
									returnKeyType='done'
									onSubmitEditing={handleLogin}
									containerStyle={{ marginTop: 16 }}
								/>

								<Pressable onPress={handleLogin} disabled={loading} className='relative mt-6 overflow-hidden rounded-2xl py-4' style={{ backgroundColor: theme.colors.primary, minHeight: 48, opacity: loading ? 0.7 : 1 }}>
									{loading ? <ActivityIndicator color={theme.colors.onPrimary} /> : <Text className='text-center' style={{ ...theme.typography.subtitle, color: theme.colors.onPrimary }}>تسجيل الدخول</Text>}
								</Pressable>

								<Pressable
									onPress={() => { Keyboard.dismiss(); navigation.navigate('ForgotPassword'); }}
									hitSlop={14}
									style={{ minHeight: 48, paddingVertical: 12, marginTop: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: theme.colors.primaryMuted }}
								>
									<Text style={{ color: theme.colors.primary, fontWeight: '700', textDecorationLine: 'underline' }}>نسيت كلمة المرور؟</Text>
								</Pressable>
							</View>

							<View className='mt-6 flex-row items-center justify-center gap-2'>
								<Text style={{ ...theme.typography.subtitle, color: theme.colors.textSecondary }}>ليس لديك حساب؟</Text>
								<Pressable onPress={() => { Keyboard.dismiss(); navigation.navigate('SignUp'); }} hitSlop={8}>
									<Text style={{ color: theme.colors.primary, fontWeight: '700', textDecorationLine: 'underline' }}>إنشاء حساب</Text>
								</Pressable>
							</View>
						</View>
				</KeyboardScreen>
			</AuthBackdrop>
		</SafeAreaView>
	);
}
