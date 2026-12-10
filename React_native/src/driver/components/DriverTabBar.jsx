import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, I18nManager, View, Pressable } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  interpolateColor,
} from 'react-native-reanimated'
import { useTheme } from '../../theme/useTheme'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useDispatch, useSelector } from 'react-redux'
import { fetchUnreadChatCount } from '../../redux/slices/chatSlice'

// Mirrors src/client/components/Navigation.jsx's floating pill tab bar exactly (same styling,
// icon library, active/inactive theme tokens, spring animation) with the driver's own tab set and
// its own "active trip" signal (state.trip.activeTrip, not the client's currentTrip.status).
const TABS = [
  { name: 'Home', icon: 'home-outline', activeIcon: 'home', label: 'الرئيسية' },
  { name: 'MyOffers', icon: 'pricetags-outline', activeIcon: 'pricetags', label: 'عروضي' },
  { name: 'Chats', icon: 'chatbubbles-outline', activeIcon: 'chatbubbles', label: 'المحادثات' },
  { name: 'Notifications', icon: 'notifications-outline', activeIcon: 'notifications', label: 'الإخطارات' },
  { name: 'Profile', icon: 'person-outline', activeIcon: 'person', label: 'حسابي' },
]

const PILL_H_PADDING = 6
const SPRING_CONFIG = { damping: 18, stiffness: 220, mass: 0.7 }

const TabButton = ({
  route,
  index,
  isFocused,
  isPending,
  disabled,
  colors,
  theme,
  hasActiveTrip,
  unreadChats,
  onPress,
  onLayout,
}) => {
  const tab = TABS.find(t => t.name === route.name) ?? TABS[index]
  const focusProgress = useSharedValue(isFocused ? 1 : 0)

  useEffect(() => {
    focusProgress.value = withSpring(isFocused ? 1 : 0, SPRING_CONFIG)
  }, [isFocused, focusProgress])

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + focusProgress.value * 0.14 }],
  }))

  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(
      focusProgress.value,
      [0, 1],
      [colors.iconInactive, colors.iconActive],
    ),
  }))

  return (
    <Pressable
      disabled={disabled}
      accessibilityRole='tab'
      accessibilityState={{ selected: isFocused, disabled }}
      hitSlop={8}
      onPress={onPress}
      onLayout={onLayout}
      style={{ minHeight: 54, opacity: disabled && !isFocused ? 0.55 : 1, flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
      <Animated.View style={[{ overflow: 'visible' }, iconStyle]}>
        {isPending ? (
          <ActivityIndicator size='small' color={colors.iconActive} />
        ) : (
          <Ionicons
            name={isFocused ? tab.activeIcon : tab.icon}
            size={24}
            color={isFocused ? colors.iconActive : colors.iconInactive}
          />
        )}
        {route.name === 'Home' && hasActiveTrip ? (
          <View
            pointerEvents='none'
            style={{
              position: 'absolute',
              top: -3,
              end: -5,
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: colors.primary,
              borderColor: colors.overlay,
              borderWidth: 1.5,
            }}
          />
        ) : null}
        {route.name === 'Chats' && unreadChats > 0 ? (
          <View
            pointerEvents='none'
            style={{
              position: 'absolute',
              top: -7,
              end: -12,
              minWidth: 17,
              height: 17,
              paddingHorizontal: 4,
              borderRadius: 9,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.error,
              borderColor: colors.overlay,
              borderWidth: 1.5,
            }}>
            <Animated.Text style={{ color: colors.onPrimary, fontSize: 9, fontWeight: '800' }}>
              {unreadChats > 99 ? '99+' : unreadChats}
            </Animated.Text>
          </View>
        ) : null}
      </Animated.View>
      <Animated.Text style={[{ ...theme.typography.tiny, fontSize: 12 }, labelStyle]}>
        {tab.label}
      </Animated.Text>
    </Pressable>
  )
}

const DriverTabBar = ({ state, navigation }) => {
  const { theme } = useTheme()
  const { colors, shadows: elevation } = theme
  const insets = useSafeAreaInsets()
  const hasActiveTrip = useSelector(s => Boolean(s.trip?.activeTrip?.id))
  const unreadChats = useSelector(s => s.chat?.unreadCount || 0)
  const dispatch = useDispatch()
  const tabLayouts = useRef([])
  const transitionTimer = useRef(null)
  const [isReady, setIsReady] = useState(false)
  const [pendingIndex, setPendingIndex] = useState(null)
  const [containerWidth, setContainerWidth] = useState(0)

  const pillX = useSharedValue(0)
  const pillWidth = useSharedValue(0)
  const pillOffsetForLayout = useCallback(layout => I18nManager.isRTL
    ? containerWidth - layout.x - layout.width + PILL_H_PADDING
    : layout.x + PILL_H_PADDING, [containerWidth])

  useEffect(() => {
    dispatch(fetchUnreadChatCount())
  }, [dispatch])

  useEffect(() => {
    const layout = tabLayouts.current[state.index]
    if (isReady && layout) {
      pillX.value = withSpring(pillOffsetForLayout(layout), SPRING_CONFIG)
      pillWidth.value = withSpring(layout.width - PILL_H_PADDING * 2, SPRING_CONFIG)
    }
  }, [state.index, isReady, pillOffsetForLayout, pillX, pillWidth])

  useEffect(() => {
    const clearPending = setTimeout(() => setPendingIndex(null), 0)
    if (transitionTimer.current) clearTimeout(transitionTimer.current)
    return () => clearTimeout(clearPending)
  }, [state.index])

  useEffect(() => () => {
    if (transitionTimer.current) clearTimeout(transitionTimer.current)
  }, [])

  const handleTabPress = (route, index) => {
    const isFocused = state.index === index
    if (pendingIndex !== null) return
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })

    if (!isFocused && !event.defaultPrevented) {
      setPendingIndex(index)
      navigation.navigate(route.name)
      transitionTimer.current = setTimeout(() => setPendingIndex(null), 380)
    }
  }

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: I18nManager.isRTL ? -pillX.value : pillX.value }],
    width: pillWidth.value,
  }))

  const orderedRoutes = state.routes.map((route, index) => ({ route, index }))

  return (
    <View
      style={{
        position: 'absolute',
        start: 16,
        end: 16,
        bottom: Math.max(insets.bottom + 10, 22),
        minHeight: 70,
        overflow: 'visible',
        backgroundColor: colors.overlay,
        flexDirection: 'row',
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 8,
        ...elevation.floating,
      }}
      onLayout={event => setContainerWidth(event.nativeEvent.layout.width)}>
      <Animated.View
        pointerEvents='none'
        style={[
          {
            position: 'absolute',
            start: 0,
            top: 6,
            bottom: 6,
            borderRadius: 20,
            backgroundColor: colors.primaryMuted,
            borderWidth: 1.5,
            borderColor: colors.borderFocused,
          },
          pillStyle,
        ]}
      />

      {orderedRoutes.map(({ route, index }) => {
        const isFocused = state.index === index
        return (
          <TabButton
            key={route.key}
            route={route}
            index={index}
            isFocused={isFocused}
            isPending={pendingIndex === index}
            disabled={pendingIndex !== null}
            colors={colors}
            theme={theme}
            hasActiveTrip={hasActiveTrip}
            unreadChats={unreadChats}
            onPress={() => handleTabPress(route, index)}
            onLayout={e => {
              const { x, width } = e.nativeEvent.layout
              tabLayouts.current[index] = { x, width }
              if (!isReady && tabLayouts.current.filter(Boolean).length === TABS.length) {
                setIsReady(true)
                const activeLayout = tabLayouts.current[state.index]
                if (activeLayout) {
                  pillX.value = pillOffsetForLayout(activeLayout)
                  pillWidth.value = activeLayout.width - PILL_H_PADDING * 2
                }
              }
            }}
          />
        )
      })}
    </View>
  )
}

export default DriverTabBar
