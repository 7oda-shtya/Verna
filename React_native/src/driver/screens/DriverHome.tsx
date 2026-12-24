import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Image, RefreshControl, ScrollView, Text, Pressable, View } from 'react-native';
// Header now provides the top safe-area inset itself (same as the client app's pattern:
// Header renders its own SafeAreaView edges=['top']), so this screen's root is a plain View
// instead of wrapping in a second SafeAreaView — that would have double-padded the top.
import { useFocusEffect, useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';
import DriverHeader from '../components/DriverHeader';
import { useTheme } from '../../theme/useTheme';
import { clearAvailableTrips, fetchActiveTrip, fetchAvailableTrips, removeAvailableTrip, upsertAvailableTrip } from '../../redux/slices/driver/tripSlice';
import { toggleDriverStatusRequest } from '../../api/driver.api';
import { updateClientInfo } from '../../redux/slices/client/authSlice';
import { emit, on } from '../../client/services/socket.service';
import client from '../../api/client';
import { setDriverFeedSubscribed, wasTripPushReceivedRecently } from '../services/driverTripAlerts';
import { useTabBarSpace } from '../../navigation/useTabBarSpace';
import Toast from '../../shared/components/Toast';

const getLeaderboardInitials = (item: any): string => {
  const label = item?.user?.name?.trim() || item?.user?.username?.trim();
  return label ? label.split(/\s+/).slice(0, 2).map((part: string) => part[0]).join('') : String(item?.rank ?? '?');
};

export default function DriverHome() {
  const dispatch = useDispatch<any>();
  const store = useStore<any>();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const isFocused = useIsFocused();
  const [appState, setAppState] = useState(AppState.currentState);
  const { theme } = useTheme();
  const user = useSelector((state: any) => state.auth || {});
  const tabBarSpace = useTabBarSpace();
  // Defensive defaults: guards against a stale/mismatched Redux store shape
  // (e.g. right after a Fast Refresh that didn't fully re-init the store for
  // the correct APP_VARIANT) crashing the whole screen. If you ever see this
  // fallback kick in during normal use (not right after an edit + hot
  // reload), do a full Reload of the app — that's the real fix, this is
  // just a safety net so the UI degrades gracefully instead of crashing.
  const { availableTrips = [], activeTrip = null, loading = false, error = null } = useSelector((state: any) => state.trip || {});
  const isOnline = useSelector((state: any) => state.auth?.isOnline);
  const accountStatus = useSelector((state: any) => state.auth?.accountStatus);
  const isPendingReview = accountStatus === 'PENDING' || accountStatus === 'REJECTED';
  const isRejectedReview = accountStatus === 'REJECTED';
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [socketTripIds, setSocketTripIds] = useState<Set<string>>(() => new Set());
  const [leaderboard, setLeaderboard] = useState([]);
  const [myRank, setMyRank] = useState<number | null>(null);
  const [myTripCount, setMyTripCount] = useState(0);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);

  const refresh = useCallback(async (pullToRefresh = false) => {
    if (isPendingReview) return;
    if (pullToRefresh) setRefreshing(true);
    try {
      await Promise.all([dispatch(fetchAvailableTrips()), dispatch(fetchActiveTrip())]);
    } finally {
      setInitialLoaded(true);
      if (pullToRefresh) setRefreshing(false);
    }
  }, [dispatch, isPendingReview]);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const loadLeaderboard = useCallback(async () => {
    try {
      setLoadingLeaderboard(true);
      const response = await client.get('/shared/leaderboard');
      const currentWeek = response.data?.data?.currentWeek;
      setLeaderboard(currentWeek?.top10 ?? []);
      setMyRank(currentWeek?.myRank ?? null);
      setMyTripCount(currentWeek?.myTripCount ?? 0);
    } catch {
      setLeaderboard([]);
      setMyRank(null);
      setMyTripCount(0);
    } finally {
      setLoadingLeaderboard(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadLeaderboard, 0);
    return () => clearTimeout(timer);
  }, [loadLeaderboard]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextState => {
      setAppState(nextState);
      if (nextState === 'active' && isOnline && isFocused) refresh();
    });
    return () => subscription.remove();
  }, [isFocused, isOnline, refresh]);

  // Keep the live feed active only while this screen is focused and the app is foregrounded.
  useEffect(() => {
    if (!isOnline || !isFocused || appState !== 'active') {
      setDriverFeedSubscribed(false);
      return undefined;
    }
    let unsubscribers: (() => void)[] = [];
    let cancelled = false;

    const resubscribe = () => {
      setDriverFeedSubscribed(false);
      emit('drivers:subscribe', undefined, (result: any) => setDriverFeedSubscribed(result?.success === true))
        .catch(error => console.warn('تعذر الاشتراك في طلبات الرحلات:', error));
    };
    resubscribe();
    Promise.all([
      on('connect', resubscribe),
      on('ride:new', (trip: any) => {
        if (!store.getState().auth?.isOnline) return;
        const alreadyAvailable = Boolean(trip?.id && store.getState().trip?.availableTrips?.some((item: any) => item.id === trip.id));
        dispatch(upsertAvailableTrip(trip));
        if (trip?.id) setSocketTripIds(current => new Set(current).add(trip.id));
        if (alreadyAvailable || (trip?.id && wasTripPushReceivedRecently(trip.id))) return;
        Notifications.scheduleNotificationAsync({
          content: { title: 'رحلة جديدة', body: 'وصل طلب رحلة جديد', sound: 'default' },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 1, channelId: 'ride-requests' },
        }).catch(error => console.warn('تعذر تشغيل تنبيه الرحلة الجديدة:', error));
      }),
      on('ride:taken', ({ tripId }: any) => {
        dispatch(removeAvailableTrip(tripId));
        setSocketTripIds(current => { const next = new Set(current); next.delete(tripId); return next; });
      }),
      on('ride:cancelled', ({ tripId }: any) => {
        dispatch(removeAvailableTrip(tripId));
        setSocketTripIds(current => { const next = new Set(current); next.delete(tripId); return next; });
      }),
    ]).then(fns => { if (!cancelled) unsubscribers = fns; else fns.forEach(fn => fn()); });

    return () => {
      cancelled = true;
      unsubscribers.forEach(fn => fn());
      setDriverFeedSubscribed(false);
      emit('drivers:unsubscribe').catch(() => {});
    };
  }, [appState, isOnline, isFocused, dispatch, store]);

  const toggleStatus = async () => {
    try {
      setUpdatingStatus(true);
      setStatusError('');
      const response = await toggleDriverStatusRequest(!isOnline);
      dispatch(updateClientInfo(response.data.data));
      if (!isOnline) refresh();
      else dispatch(clearAvailableTrips());
    } catch (requestError: any) {
      setStatusError(requestError.response?.data?.message || 'تعذر تحديث حالة الاتصال، حاول مرة أخرى');
    } finally { setUpdatingStatus(false); }
  };

  const visibleTrips = isOnline ? availableTrips : [];

  return <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
  <DriverHeader />
  <Toast message={route.params?.toast} visible={Boolean(route.params?.toast)} onHide={() => navigation.setParams({ toast: undefined })} />
  <ScrollView style={{ flex: 1, backgroundColor: theme.colors.background }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: Math.max(110, tabBarSpace), gap: 14 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor={theme.colors.primary} />}>
    {isPendingReview ? (
      <Pressable onPress={() => navigation.navigate('KycUpload')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14, backgroundColor: theme.colors.warningMuted, borderColor: theme.colors.warning, borderWidth: theme.borderWidths.subtle }}>
        <Ionicons name='time-outline' size={22} color={theme.colors.warning} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.colors.warning, fontWeight: '800' }}>
            {isRejectedReview ? 'تم رفض طلبك، حدّث مستنداتك وأعد الإرسال' : 'حسابك لسه تحت المراجعة'}
          </Text>
          <Text style={{ color: theme.colors.textSecondary, marginTop: 2, fontSize: 12 }}>
            {isRejectedReview ? 'اضغط هنا لتحديث المستندات وإعادة إرسال طلبك' : 'اضغط هنا لتعديل بيانات السيارة أو المستندات'}
          </Text>
        </View>
        <Ionicons name='chevron-back' size={18} color={theme.colors.warning} />
      </Pressable>
    ) : null}

    <Pressable
      disabled={updatingStatus || isPendingReview}
      onPress={toggleStatus}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 18,
        backgroundColor: isOnline ? theme.colors.primaryMuted : theme.colors.surface,
        borderColor: isOnline ? theme.colors.success : theme.colors.border,
        borderWidth: theme.borderWidths.subtle, opacity: updatingStatus || isPendingReview ? 0.6 : 1,
      }}
    >
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: isOnline ? theme.colors.success : theme.colors.surfaceElevated }}>
        <Ionicons name={isOnline ? 'radio' : 'radio-outline'} size={20} color={isOnline ? theme.colors.onPrimary : theme.colors.textSecondary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: isOnline ? theme.colors.success : theme.colors.textPrimary, fontWeight: '800'}}>
          {isOnline ? 'متصل الآن' : 'غير متصل'}
        </Text>
        <Text style={{ color: theme.colors.textSecondary, marginTop: 2, fontSize: 12 }}>
          {isPendingReview ? 'استقبال الطلبات متاح بعد تفعيل الحساب' : isOnline ? 'استقبال طلبات الرحلات مفعّل' : 'اضغط لتفعيل استقبال الطلبات'}
        </Text>
      </View>
      {updatingStatus ? <ActivityIndicator color={theme.colors.primary} /> : null}
    </Pressable>

    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
    <View style={{ flex: 1 }}>
      <Text style={{ ...theme.typography.display, color: theme.colors.textPrimary }}>طلبات الرحلات</Text>
      <Text style={{ color: theme.colors.textSecondary, marginTop: 4, fontSize: 13 }}>اضغط على رحلة لعرض التفاصيل وإرسال عرضك</Text>
      </View>
      {activeTrip?.id ? (
        <Pressable onPress={() => navigation.navigate('ActiveTrip')} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: theme.colors.primary }}>
          <Ionicons name='navigate' size={14} color={theme.colors.onPrimary} />
          <Text style={{ color: theme.colors.onPrimary, fontWeight: '800', fontSize: 13 }}>رحلتي الحالية</Text>
        </Pressable>
      ) : null}
    </View>

    <View style={{ borderRadius: 18, padding: 16, backgroundColor: theme.colors.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <Text style={{ fontWeight: 'bold', fontSize: 16, color: theme.colors.textPrimary }}>الأكثر نشاطًا هذا الأسبوع</Text>
        <Ionicons name='trophy-outline' size={20} color={theme.colors.warning} />
      </View>
      {loadingLeaderboard ? <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 24 }}><ActivityIndicator color={theme.colors.primary} /></View> : leaderboard.length ? <View style={{ gap: 12 }}>{leaderboard.slice(0, 5).map((item: any) => {
        const rankColor = item.rank === 1 ? theme.colors.warning : item.rank === 2 ? theme.colors.textSecondary : item.rank === 3 ? theme.colors.error : theme.colors.primary;
        const isMe = Boolean(item.isMe || (user.id && (item.id === user.id || item.user?.id === user.id)));
        const name = item.user?.name?.trim() || item.user?.username?.trim() || 'مستخدم';
        return (
          <View key={`${item.id}-${item.rank}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: isMe ? theme.colors.primaryMuted : item.rank === 1 ? theme.colors.warningMuted : theme.colors.surfaceElevated, borderColor: isMe ? theme.colors.primary : item.rank === 1 ? theme.colors.warning : theme.colors.border, borderWidth: theme.borderWidths.subtle }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: item.rank <= 3 ? theme.colors.overlay : theme.colors.primaryMuted }}>
                <Text style={{ fontWeight: '800', color: rankColor }}>{item.rank <= 3 ? '★' : item.rank}</Text>
              </View>
              {item.user?.avatar ? <Image source={{ uri: item.user.avatar }} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: theme.colors.surfaceElevated }} /> : (
                <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.surfaceElevated }}>
                  <Text style={{ color: theme.colors.primary, fontWeight: '800' }}>{getLeaderboardInitials(item)}</Text>
                </View>
              )}
              <View style={{ flex: 1, alignItems: 'flex-start' }}>
                <Text numberOfLines={1} style={{ fontWeight: '700', color: theme.colors.textPrimary }}>{name}</Text>
                {item.user?.username ? <Text numberOfLines={1} style={{ color: theme.colors.textSecondary, fontSize: 11 }}>@{item.user.username}</Text> : null}
              </View>
            </View>
            <Text style={{ fontWeight: '800', color: theme.colors.textSecondary }}>{item.tripCount} رحلة</Text>
          </View>
        );
      })}{myRank !== null && myRank > 5 ? <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>ترتيبك: #{myRank} · {myTripCount} رحلة</Text> : null}</View> : <Text style={{ fontSize: 13, color: theme.colors.textSecondary }}>لا توجد بيانات لليدر بورد حالياً.</Text>}
    </View>

    {!isPendingReview && (error || statusError) ? (
      <View style={{ padding: 12, borderRadius: 12, backgroundColor: theme.colors.errorMuted, borderColor: theme.colors.error, borderWidth: theme.borderWidths.subtle }}>
        <Text style={{ color: theme.colors.error }}>{error || statusError}</Text>
      </View>
    ) : null}

    {!isPendingReview && loading && !refreshing && !initialLoaded ? (
      <View style={{ alignItems: 'center', paddingVertical: 50 }}><ActivityIndicator color={theme.colors.primary} /></View>
    ) : !isPendingReview && !visibleTrips.length ? (
      <View style={{ alignItems: 'center', paddingVertical: 60, gap: 8 }}>
        <Ionicons name={isOnline ? 'car-outline' : 'moon-outline'} size={34} color={theme.colors.textMuted} />
        <Text style={{ color: theme.colors.textSecondary, textAlign: 'center' }}>
          {isOnline ? 'لا توجد طلبات مناسبة الآن.' : 'فعّل استقبال الطلبات عشان تشوف رحلات جديدة.'}
        </Text>
      </View>
    ) : null}

    {!isPendingReview && visibleTrips.map((trip: any) => (
      <Pressable key={trip.id} onPress={() => navigation.navigate('TripDetails', { trip })} style={{ padding: 16, gap: 10, borderRadius: 18, backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderWidth: theme.borderWidths.subtle }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primaryMuted }}>
            <Ionicons name='navigate-circle' size={19} color={theme.colors.primary} />
          </View>
          <Text style={{ flex: 1, color: theme.colors.textPrimary, fontWeight: '800' }}>
            {trip.startName || 'نقطة البداية'} ← {trip.endName || 'الوجهة'}
          </Text>
          {socketTripIds.has(trip.id) ? <Text style={{ color: theme.colors.onPrimary, backgroundColor: theme.colors.success, overflow: 'hidden', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, fontSize: 11, fontWeight: '800' }}>جديد</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 14, paddingTop: 8, borderTopColor: theme.colors.divider, borderTopWidth: theme.borderWidths.subtle }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name='people-outline' size={14} color={theme.colors.textSecondary} />
            <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{trip.ridersCount || 1} راكب</Text>
          </View>
          {trip.price > 0 ? <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '800' }}>{trip.price} ج.م</Text> : null}
          {trip.route?.distanceKm ? <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{Number(trip.route.distanceKm).toFixed(1)} كم</Text> : null}
          {trip.route?.durationMin ? <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{Math.round(trip.route.durationMin)} دقيقة</Text> : null}
        </View>
        {trip.scheduledTime ? <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>موعد الرحلة: {new Date(trip.scheduledTime).toLocaleString('ar-EG')}</Text> : null}
        {trip.customerNote ? <Text style={{ color: theme.colors.textSecondary, fontSize: 13 }}>{trip.customerNote}</Text> : null}
      </Pressable>
    ))}
  </ScrollView>
  </View>;
}