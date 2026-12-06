import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/useTheme';
import { toLatinDigits } from '../../utils/text';

const PASSWORD_KINDS = ['password', 'newPassword', 'currentPassword'];

function getPreset(kind, allowDecimal) {
	switch (kind) {
		case 'phone':
			return {
				keyboardType: 'phone-pad',
				inputMode: 'tel',
				autoComplete: 'tel',
				textContentType: 'telephoneNumber',
				maxLength: 14,
				writingDirection: 'ltr',
				textAlign: 'right',
			};
		case 'otp':
			return { keyboardType: 'number-pad', textAlign: 'center', writingDirection: 'ltr', maxLength: 1 };
		case 'email':
			return {
				keyboardType: 'email-address',
				autoCapitalize: 'none',
				autoCorrect: false,
				autoComplete: 'email',
				textContentType: 'emailAddress',
				writingDirection: 'ltr',
				textAlign: 'left',
			};
		case 'username':
			return { autoCapitalize: 'none', autoCorrect: false, writingDirection: 'ltr', textAlign: 'left' };
		case 'password':
		case 'currentPassword':
			return {
				secureTextEntry: true,
				autoCapitalize: 'none',
				autoCorrect: false,
				autoComplete: 'current-password',
				textContentType: 'password',
				textAlign: 'right',
			};
		case 'newPassword':
			return {
				secureTextEntry: true,
				autoCapitalize: 'none',
				autoCorrect: false,
				autoComplete: 'new-password',
				textContentType: 'newPassword',
				textAlign: 'right',
			};
		case 'name':
		case 'plate':
		case 'text':
			return { autoCapitalize: kind === 'name' ? 'words' : kind === 'plate' ? 'characters' : 'sentences', textAlign: 'right', writingDirection: 'rtl' };
		case 'integer':
		case 'amount':
		case 'price':
			return {
				keyboardType: allowDecimal ? 'decimal-pad' : 'number-pad',
				inputMode: allowDecimal ? 'decimal' : 'numeric',
				writingDirection: 'ltr',
				textAlign: 'right',
			};
		case 'code':
			return { autoCapitalize: 'characters', autoCorrect: false, writingDirection: 'ltr', textAlign: 'left' };
		case 'multiline':
			return { multiline: true, textAlign: 'right', writingDirection: 'rtl', textAlignVertical: 'top' };
		default:
			return { textAlign: 'right', writingDirection: 'rtl' };
	}
}

function normalizeValue(kind, value, allowDecimal) {
	const latin = toLatinDigits(value);
	if (kind === 'phone') return latin.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '').slice(0, 14);
	if (['integer', 'amount', 'price'].includes(kind)) {
		const allowed = allowDecimal ? latin.replace(/[^\d.]/g, '') : latin.replace(/\D/g, '');
		if (!allowDecimal) return allowed;
		const [whole, ...fraction] = allowed.split('.');
		return fraction.length ? `${whole}.${fraction.join('')}` : whole;
	}
	if (kind === 'otp') return latin.replace(/\D/g, '');
	return value;
}

export default function AppTextField({
	kind = 'text',
	label = undefined,
	error = undefined,
	invalid = false,
	helper = undefined,
	icon = undefined,
	rightAdornment = undefined,
	inputRef = undefined,
	containerStyle = undefined,
	fieldStyle = undefined,
	disabled = false,
	multiline = undefined,
	allowDecimal = false,
	onChangeText = undefined,
	style = undefined,
	onFocus = undefined,
	onBlur = undefined,
	...inputProps
}) {
	const { theme } = useTheme();
	const { colors } = theme;
	const [focused, setFocused] = useState(false);
	const [passwordVisible, setPasswordVisible] = useState(false);
	const preset = getPreset(kind, allowDecimal);
	const isPassword = PASSWORD_KINDS.includes(kind);
	const hasError = typeof error === 'string' && error.length > 0;
	const isInvalid = invalid || hasError;
	const inputTextAlign = inputProps.textAlign || preset.textAlign;
	const handleChangeText = value => onChangeText?.(normalizeValue(kind, value, allowDecimal));
	const leadingIcon = typeof icon === 'string'
		? <Ionicons name={icon} size={19} color={isInvalid ? colors.error : colors.iconInactive} />
		: icon;
	const inputFieldStyle = {
		minHeight: multiline || preset.multiline ? 54 : 54,
		flexDirection: 'row',
		alignItems: multiline || preset.multiline ? 'flex-start' : 'center',
		borderRadius: 14,
		borderWidth: 1.5,
		borderColor: isInvalid ? colors.error : focused ? colors.borderFocused : colors.inputBorder,
		backgroundColor: colors.inputBackground,
		paddingHorizontal: 12,
		opacity: disabled ? 0.6 : 1,
		...fieldStyle,
	};

	return (
		<View style={{ gap: 6, ...containerStyle }}>
			{label ? <Text style={{ color: colors.textSecondary, textAlign: 'right', fontSize: 13, fontWeight: '600' }}>{label}</Text> : null}
			<View style={inputFieldStyle}>
				{leadingIcon ? <View style={{ minWidth: 28, alignItems: 'center', justifyContent: 'center', paddingTop: multiline || preset.multiline ? 15 : 0 }}>{leadingIcon}</View> : null}
				<TextInput
					ref={inputRef}
					{...preset}
					{...inputProps}
					multiline={multiline ?? preset.multiline}
					editable={!disabled && inputProps.editable !== false}
					secureTextEntry={isPassword ? !passwordVisible : inputProps.secureTextEntry}
					onChangeText={handleChangeText}
					onFocus={event => {
						setFocused(true);
						onFocus?.(event);
					}}
					onBlur={event => {
						setFocused(false);
						onBlur?.(event);
					}}
					placeholderTextColor={inputProps.placeholderTextColor ?? colors.placeholder}
					selectionColor={inputProps.selectionColor ?? colors.primary}
					cursorColor={inputProps.cursorColor ?? colors.primary}
					keyboardAppearance={inputProps.keyboardAppearance ?? theme.mode}
					style={[
						{
							flex: 1,
							minHeight: multiline || preset.multiline ? 90 : 54,
							paddingHorizontal: 8,
							paddingVertical: multiline || preset.multiline ? 12 : 0,
							color: colors.textPrimary,
							fontSize: 16,
							textAlign: inputTextAlign,
							textAlignVertical: multiline || preset.multiline ? 'top' : 'center',
							writingDirection: preset.writingDirection,
						},
						style,
					]}
				/>
				{isPassword ? (
					<Pressable onPress={() => setPasswordVisible(value => !value)} hitSlop={10} accessibilityRole='button' accessibilityLabel={passwordVisible ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
						<Ionicons name={passwordVisible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textSecondary} />
					</Pressable>
				) : null}
				{rightAdornment}
			</View>
			{hasError ? (
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
					<Ionicons name='alert-circle-outline' size={14} color={colors.error} />
					<Text style={{ color: colors.error, fontSize: 12, textAlign: 'right', flex: 1 }}>{error}</Text>
				</View>
			) : helper ? <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: 'right' }}>{helper}</Text> : null}
		</View>
	);
}
