import type { ReactElement, ReactNode, Ref } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { KeyboardAwareScrollViewProps, KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';

type KeyboardScreenProps = Omit<KeyboardAwareScrollViewProps, 'children' | 'style' | 'contentContainerStyle'> & {
	children: ReactNode;
	scrollRef?: Ref<KeyboardAwareScrollViewRef>;
	style?: StyleProp<ViewStyle>;
	contentContainerStyle?: StyleProp<ViewStyle>;
};

declare function KeyboardScreen(props: KeyboardScreenProps): ReactElement;

export default KeyboardScreen;
