import { I18nManager } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'

export default function BackIcon({ size, color }) {
	return <Ionicons name={I18nManager.isRTL ? 'arrow-forward' : 'arrow-back'} size={size} color={color} />
}
