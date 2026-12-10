import { useSafeAreaInsets } from 'react-native-safe-area-context'

export default function useMapControlsTop() {
	const insets = useSafeAreaInsets()
	const MAP_CONTROL_TOP = insets.top + 12
	return MAP_CONTROL_TOP
}
