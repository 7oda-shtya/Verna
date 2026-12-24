import React, { useCallback, useEffect, useMemo, useState } from 'react'
import * as ExpoNotifications from 'expo-notifications'
import { ActivityIndicator, AppState, Pressable, RefreshControl, SectionList, Text, View } from 'react-native'
import { formatNotificationTime, groupNotificationsByDay } from '../../shared/utils/notificationTime'
import { Ionicons } from '@expo/vector-icons'
import DriverHeader from '../components/DriverHeader'
import client from '../../api/client'
import { useTheme } from '../../theme/useTheme'
import { navigateForNotification } from '../../notifications/notificationRouting'
import { useTabBarSpace } from '../../navigation/useTabBarSpace'

const DriverNotifications = () => {
	const { theme } = useTheme()
	const { colors, shadows: elevation } = theme
	const tabBarSpace = useTabBarSpace()
	const [notifications, setNotifications] = useState<any[]>([])
	const [loading, setLoading] = useState(true)
	const [refreshing, setRefreshing] = useState(false)
	const [error, setError] = useState('')
	const [markingAsRead, setMarkingAsRead] = useState<string | null>(null)
	const [now, setNow] = useState(() => new Date())
	const sections = useMemo(() => groupNotificationsByDay(notifications, now), [notifications, now])

	useEffect(() => {
		const timer = setInterval(() => setNow(new Date()), 60000)
		return () => clearInterval(timer)
	}, [])

	const loadNotifications = useCallback(async ({ refresh = false, silent = false }: { refresh?: boolean; silent?: boolean } = {}) => {
		try {
			if (refresh) setRefreshing(true)
			if (!silent) setError('')
			const response = await client.get('/shared/notifications')
			setNotifications(response.data?.data?.notifications ?? [])
			setNow(new Date())
			setError('')
		} catch (err) {
			if (!silent) setError('تعذر تحميل الإخطارات. حاول مرة أخرى.')
			console.error('Failed to load notifications:', err)
		} finally {
			setLoading(false)
			setRefreshing(false)
		}
	}, [])

	useEffect(() => {
		loadNotifications()
	}, [loadNotifications])

	useEffect(() => {
		const pushSub = ExpoNotifications.addNotificationReceivedListener(() => loadNotifications({ silent: true }))
		const appStateSub = AppState.addEventListener('change', state => {
			if (state === 'active') loadNotifications({ silent: true })
		})
		return () => {
			pushSub.remove()
			appStateSub.remove()
		}
	}, [loadNotifications])

	const handleMarkAsRead = useCallback(async (notificationId: string) => {
		setMarkingAsRead(notificationId)
		try {
			await client.patch(`/shared/notifications/${notificationId}/read`)
			setNotifications(prev =>
				prev.map(n => n.id === notificationId ? { ...n, read: true } : n)
			)
		} catch (err) {
			console.error('Failed to mark notification as read:', err)
		} finally {
			setMarkingAsRead(null)
		}
	}, [])

	const handleMarkAllAsRead = useCallback(async () => {
		try {
			await client.patch('/shared/notifications/mark-all-read')
			setNotifications(prev => prev.map(n => ({ ...n, read: true })))
		} catch (err) {
			console.error('Failed to mark all as read:', err)
		}
	}, [])

	const handleDelete = useCallback(async (notificationId: string) => {
		try {
			await client.delete(`/shared/notifications/${notificationId}`)
			setNotifications(prev => prev.filter(n => n.id !== notificationId))
		} catch (err) {
			console.error('Failed to delete notification:', err)
		}
	}, [])

	const handleNotificationPress = useCallback((item: any) => {
		if (!item.read) handleMarkAsRead(item.id)
		navigateForNotification(item, 'DRIVER')
	}, [handleMarkAsRead])

	const renderNotificationItem = ({ item }: { item: any }) => (
		<Pressable
			onPress={() => handleNotificationPress(item)}
			className='rounded-2xl p-4 mb-3 flex-row items-start gap-3'
			style={{
				backgroundColor: item.read ? colors.surface : colors.primaryMuted,
				...elevation.card,
			}}>
			<View className='h-10 w-10 items-center justify-center rounded-full' style={{ backgroundColor: colors.primary }}>
				<Ionicons name='notifications-outline' size={18} color={colors.onPrimary} />
			</View>
			<View className='flex-1 items-end'>
				<Text numberOfLines={2} className='text-sm mb-1' style={{ color: colors.textPrimary, fontWeight: item.read ? '600' : '800' }}>
					{item.title}
				</Text>
				<Text numberOfLines={3} className='text-xs mb-2' style={{ color: colors.textSecondary }}>
					{item.body}
				</Text>
				<View className='flex-row items-center gap-2'>
					{!item.read && (
						<View className='h-2 w-2 rounded-full' style={{ backgroundColor: colors.primary }} />
					)}
					<Text className='text-xs' style={{ color: colors.textSecondary }}>
						{formatNotificationTime(item.createdAt, now)}
					</Text>
					{markingAsRead === item.id && (
						<ActivityIndicator size='small' color={colors.primary} />
					)}
				</View>
			</View>
			<Pressable
				onPress={event => {
					event.stopPropagation()
					handleDelete(item.id)
				}}
				className='h-8 w-8 items-center justify-center'>
				<Ionicons name='trash-outline' size={18} color={colors.error} />
			</Pressable>
		</Pressable>
	)

	const unreadCount = notifications.filter(n => !n.read).length

	return (
		<View className='flex-1' style={{ backgroundColor: colors.background }}>
			<DriverHeader />
			<View className='flex-1 px-4 pt-4'>
				<View className='flex-row items-center justify-between mb-4'>
					<Text className='text-xl font-bold' style={{ color: colors.textPrimary }}>
						الإخطارات
					</Text>
					{unreadCount > 0 && (
						<Pressable
							onPress={handleMarkAllAsRead}
							className='px-3 py-1.5 rounded-full'
							style={{ backgroundColor: colors.primaryMuted }}>
							<Text className='text-xs font-bold' style={{ color: colors.primary }}>
								وضع الكل كمقروء
							</Text>
						</Pressable>
					)}
				</View>

				{loading ? (
					<View className='flex-1 items-center justify-center'>
						<ActivityIndicator size='large' color={colors.primary} />
					</View>
				) : error ? (
					<View className='flex-1 items-center justify-center'>
						<View className='items-center gap-3'>
							<Ionicons name='alert-circle-outline' size={48} color={colors.error} />
							<Text style={{ color: colors.textSecondary }}>{error}</Text>
							<Pressable
								onPress={() => loadNotifications({ refresh: true })}
								className='flex-row items-center gap-2 rounded-xl px-4 py-2'
								style={{ backgroundColor: colors.primaryMuted }}>
								<Ionicons name='refresh' size={16} color={colors.primary} />
								<Text className='text-sm font-bold' style={{ color: colors.primary }}>
									حاول مرة أخرى
								</Text>
							</Pressable>
						</View>
					</View>
				) : notifications.length === 0 ? (
					<View className='flex-1 items-center justify-center'>
						<View className='items-center gap-3'>
							<Ionicons name='notifications-off-outline' size={48} color={colors.textSecondary} />
							<Text style={{ color: colors.textSecondary }}>لا توجد إخطارات حالياً</Text>
						</View>
					</View>
				) : (
					<SectionList
						sections={sections}
						renderItem={renderNotificationItem}
						keyExtractor={item => item.id}
						renderSectionHeader={({ section }) => (
							<Text className='text-sm font-bold mt-2 mb-2' style={{ color: colors.textSecondary }}>{section.title}</Text>
						)}
						stickySectionHeadersEnabled={false}
						showsVerticalScrollIndicator={false}
						refreshControl={
							<RefreshControl
								refreshing={refreshing}
								onRefresh={() => loadNotifications({ refresh: true })}
								tintColor={colors.primary}
								colors={[colors.primary]}
							/>
						}
						contentContainerStyle={{ paddingBottom: Math.max(20, tabBarSpace) }}
					/>
				)}
			</View>
		</View>
	)
}

export default DriverNotifications
