import { Modal, Pressable, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { useTheme } from '../../../theme/useTheme'
import { TILE_STYLES } from './mapStyle'

export default function MapStyleModal({ currentStyle, onSelect, isModalVisible, onClose }) {
	const { theme } = useTheme()
	const { colors } = theme

	return (
		<Modal visible={isModalVisible} transparent animationType='fade' onRequestClose={onClose}>
			<Pressable className='flex-1 justify-center p-7' style={{ backgroundColor: colors.backdrop }} onPress={onClose}>
				<Pressable className='rounded-3xl p-4 gap-4' style={theme.components.modal} onPress={event => event.stopPropagation()}>
					<View className='flex-row justify-between items-center p-3' style={{ borderBottomColor: colors.divider, borderBottomWidth: theme.borderWidths.subtle }}>
						<Text className='text-lg font-bold' style={{ color: colors.textPrimary }}>اختر تصميم الخريطة</Text>
						<Pressable onPress={onClose}>
							<Ionicons name='close' size={24} color={colors.textPrimary} />
						</Pressable>
					</View>
					<View className='gap-3'>
						{Object.entries(TILE_STYLES).map(([key, item]) => (
							<Pressable
								key={key}
								onPress={() => onSelect(key)}
								className='flex-row items-center justify-between p-3 rounded-xl'
								style={{
									backgroundColor: currentStyle === key ? colors.primaryMuted : colors.surfaceElevated,
									borderColor: currentStyle === key ? colors.primary : colors.border,
									borderWidth: theme.borderWidths.subtle,
								}}
							>
								<Text className='font-bold text-xl' style={{ color: colors.textPrimary }}>{item.title}</Text>
								<View className='w-11 h-11 rounded-xl items-center justify-center' style={{ backgroundColor: item.color }}>
									{item.icon === 'map' || item.icon === 'moon'
										? <Ionicons name={item.icon} size={20} color={colors.textPrimary} />
										: <MaterialCommunityIcons name={item.icon} size={20} color={colors.textPrimary} />}
								</View>
							</Pressable>
						))}
					</View>
				</Pressable>
			</Pressable>
		</Modal>
	)
}
