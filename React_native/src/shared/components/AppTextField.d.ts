import type { ReactElement, ReactNode, Ref } from 'react';
import type { TextInput, TextInputProps, ViewStyle } from 'react-native';

type AppTextFieldProps = Omit<TextInputProps, 'style'> & {
	kind?: string;
	label?: ReactNode;
	error?: string;
	helper?: string;
	icon?: ReactNode;
	rightAdornment?: ReactNode;
	inputRef?: Ref<TextInput>;
	containerStyle?: ViewStyle;
	fieldStyle?: ViewStyle;
	disabled?: boolean;
	allowDecimal?: boolean;
	style?: TextInputProps['style'];
};

declare function AppTextField(props: AppTextFieldProps): ReactElement;

export default AppTextField;
