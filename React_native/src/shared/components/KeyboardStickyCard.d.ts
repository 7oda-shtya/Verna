import type { ReactElement, ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { KeyboardStickyViewProps } from 'react-native-keyboard-controller';

type KeyboardStickyCardProps = Omit<KeyboardStickyViewProps, 'children' | 'style' | 'offset'> & {
	children: ReactNode;
	style?: StyleProp<ViewStyle>;
	cardStyle?: StyleProp<ViewStyle>;
	offset?: KeyboardStickyViewProps['offset'];
};

declare function KeyboardStickyCard(props: KeyboardStickyCardProps): ReactElement;

export default KeyboardStickyCard;
