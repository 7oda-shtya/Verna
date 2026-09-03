import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, Pressable, View } from 'react-native';
// Header now provides the top safe-area inset itself (same as the client app's pattern:
// Header renders its own SafeAreaView edges=['top']), so this screen's root is a plain View
// instead of wrapping in a second SafeAreaView — that would have double-padded the top.
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import { Ionicons } from '@expo/vector-icons';
import DriverHeader from '../components/DriverHeader';
import { useTheme } from '../../theme/useTheme';
import { fetchAvailableTrips, removeAvailableTrip, upsertAvailableTrip } from '../../redux/slices/driver/tripSlice';
import { toggleDriverStatusRequest } from '../../api/driver.api';
import { updateClientInfo } from '../../redux/slices/client/authSlice';
import { emit, on } from '../../client/services/socket.service';
import client from '../../api/client';

export default function DriverHome() {
  const dispatch = useDispatch<any>();
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const { theme } = useTheme();
  // Defensive defaults: guards against a stale/mismatched Redux store shape
  // (e.g. right after a Fast Refresh that didn't fully re-init the store for
  // the correct APP_VARIANT) crashing the whole screen. If you ever see this
  // fallback kick in during normal use (not right after an edit + hot
  // reload), do a full Reload of the app — that's the real fix, this is
  // just a safety net so the UI degrades gracefully instead of crashing.
  const { availableTrips = [], activeTrip = null, loading = false, error = null } = useSelector((state: any) => state.trip || {});
  const isOnline = useSelector((state: any) => state.auth?.isOnline);
  // Account is still pending admin review (docs uploaded, not yet approved/rejected).
  // The driver still lands on Home as normal — this just surfaces a tappable
  // reminder instead of blocking the whole app on a separate screen.
  const isPendingReview = useSelector((state: any) => state.auth?.accountStatus === 'PENDING');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [leaderboard, setLeaderboard] = useState([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState('');

  const refresh = useCallback(() => dispatch(fetchAvailableTrips()), [dispatch]);
  useEffect(() => { refresh(); }, [refresh]);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const loadLeaderboard = useCallback(async () => {
    try {
      setLoadingLeaderboard(true);
      setLeaderboardError('');
      const response = await client.get('/leaderboard');
      setLeaderboard(response.data?.data?.currentWeek?.top10 ?? []);
    } catch {
      setLeaderboardError('');
      setLeaderboard([]);
    } finally {
      setLoadingLeaderboard(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadLeaderboard, 0);
    return () => clearTimeout(timer);
  }, [loadLeaderboard]);

  // Real-time feed sync: only join the drivers:online room while online and this screen is
  // focused, so a backgrounded/offline driver isn't paying the battery cost of a live socket feed.
  useEffect(() => {
    if (!isOnline || !isFocused) return undefined;
    let unsubscribers: (() => void)[] = [];
    let cancelled = false;

    const resubscribe = () => { emit('drivers:subscribe').catch(() => {}); };
    emit('drivers:subscribe').catch(() => {});
    Promise.all([
      on('connect', resubscribe),
      on('ride:new', (trip: any) => dispatch(upsertAvailableTrip(trip))),
      on('ride:taken', ({ tripId }: any) => dispatch(removeAvailableTrip(tripId))),
      on('ride:cancelled', ({ tripId }: any) => dispatch(removeAvailableTrip(tripId))),
    ]).then(fns => { if (!cancelled) unsubscribers = fns; else fns.forEach(fn => fn()); });

    return () => {
      cancelled = true;
      unsubscribers.forEach(fn => fn());
      emit('drivers:unsubscribe').catch(() => {});
    };
  }, [isOnline, isFocused, dispatch]);

  const toggleStatus = async () => {
    try {
      setUpdatingStatus(true);
      setStatusError('');
      const response = await toggleDriverStatusRequest(!isOnline);
      dispatch(updateClientInfo(response.data.data));
      if (!isOnline) refresh();
    } catch (requestError: any) {
      setStatusError(requestError.response?.data?.message || 'تعذر تحديث حالة الاتصال، حاول مرة أخرى');
    } finally { setUpdatingStatus(false); }
  };

  return <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
  <DriverHeader />
  <ScrollView style={{ flex: 1, backgroundColor: theme.colors.background }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 110, gap: 14 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={theme.colors.primary} />}>
    {isPendingReview ? (
      <Pressable onPress={() => navigation.navigate('KycUpload')} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14, backgroundColor: theme.colors.warningMuted, borderColor: theme.colors.warning, borderWidth: theme.borderWidths.subtle }}>
        <Ionicons name='time-outline' size={22} color={theme.colors.warning} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.colors.warning, fontWeight: '800', textAlign: 'right' }}>حسابك لسه تحت المراجعة</Text>
          <Text style={{ color: theme.colors.textSecondary, textAlign: 'right', marginTop: 2, fontSize: 12 }}>اضغط هنا لتعديل بيانات السيارة أو المستندات</Text>
        </View>
        <Ionicons name='chevron-back' size={18} color={theme.colors.warning} />
      </Pressable>
    ) : null}

    <Pressable
      disabled={updatingStatus}
      onPress={toggleStatus}
      style={{
        flexDirection: 'row-reverse', alignItems: 'center', gap: 12, padding: 16, borderRadius: 18,
        backgroundColor: isOnline ? theme.colors.primaryMuted : theme.colors.surface,
        borderColor: isOnline ? theme.colors.success : theme.colors.border,
        borderWidth: theme.borderWidths.subtle, opacity: updatingStatus ? 0.6 : 1,
      }}
    >
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: isOnline ? theme.colors.success : theme.colors.surfaceElevated }}>
        <Ionicons name={isOnline ? 'radio' : 'radio-outline'} size={20} color={isOnline ? '#fff' : theme.colors.textSecondary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: isOnline ? theme.colors.success : theme.colors.textPrimary, fontWeight: '800', textAlign: 'right' }}>
          {isOnline ? 'متصل الآن' : 'غير متصل'}
        </Text>
        <Text style={{ color: theme.colors.textSecondary, textAlign: 'right', marginTop: 2, fontSize: 12 }}>
          {isOnline ? 'استقبال طلبات الرحلات مفعّل' : 'اضغط لتفعيل استقبال الطلبات'}
        </Text>
      </View>
      {updatingStatus ? <ActivityIndicator color={theme.colors.primary} /> : null}
    </Pressable>

    <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
      <View>
        <Text style={{ ...theme.typography.display, color: theme.colors.textPrimary }}>طلبات الرحلات</Text>
        <Text style={{ color: theme.colors.textSecondary, marginTop: 4, fontSize: 13 }}>اضغط على رحلة لعرض التفاصيل وإرسال عرضك</Text>
      </View>
      {activeTrip?.id ? (
        <Pressable onPress={() => navigation.navigate('ActiveTrip')} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: theme.colors.primary }}>
          <Ionicons name='navigate' size={14} color={theme.colors.onPrimary} />
          <Text style={{ color: theme.colors.onPrimary, fontWeight: '800', fontSize: 13 }}>رحلتي الحالية</Text>
        </Pressable>
      ) : null}
    </View>

    <View style={{ borderRadius: 18, padding: 16, backgroundColor: theme.colors.surface }}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <Text style={{ fontWeight: 'bold', fontSize: 16, color: theme.colors.textPrimary }}>الأكثر نشاطًا هذا الأسبوع</Text>
        <Ionicons name='trophy-outline' size={20} color={theme.colors.warning} />
      </View>
      {loadingLeaderboard ? <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 24 }}><ActivityIndicator color={theme.colors.primary} /></View> : leaderboard.length ? <View style={{ gap: 12 }}>{leaderboard.slice(0, 5).map((item: any) => (
        <View key={`${item.id}-${item.rank}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: theme.colors.surfaceElevated }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: theme.colors.primaryMuted }}><Text style={{ fontWeight: 'bold', color: theme.colors.primary }}>{item.rank}</Text></View><Text style={{ fontWeight: '600', color: theme.colors.textPrimary }}>{item?.user?.name ?? 'مستخدم'}</Text></View><Text style={{ fontWeight: 'bold', color: theme.colors.textSecondary }}>{item.tripCount} رحلة</Text></View>
      ))}</View> : <Text style={{ fontSize: 13, color: theme.colors.textSecondary }}>لا توجد بيانات لليدر بورد حالياً.</Text>}
    </View>

    {(error || statusError) ? (
      <View style={{ padding: 12, borderRadius: 12, backgroundColor: theme.colors.errorMuted, borderColor: theme.colors.error, borderWidth: theme.borderWidths.subtle }}>
        <Text style={{ color: theme.colors.error, textAlign: 'right' }}>{error || statusError}</Text>
      </View>
    ) : null}

    {loading ? (
      <View style={{ alignItems: 'center', paddingVertical: 50 }}><ActivityIndicator color={theme.colors.primary} /></View>
    ) : !availableTrips.length ? (
      <View style={{ alignItems: 'center', paddingVertical: 60, gap: 8 }}>
        <Ionicons name={isOnline ? 'car-outline' : 'moon-outline'} size={34} color={theme.colors.textMuted} />
        <Text style={{ color: theme.colors.textSecondary, textAlign: 'center' }}>
          {isOnline ? 'لا توجد طلبات مناسبة الآن.' : 'فعّل استقبال الطلبات عشان تشوف رحلات جديدة.'}
        </Text>
      </View>
    ) : null}

    {availableTrips.map((trip: any) => (
      <Pressable key={trip.id} onPress={() => navigation.navigate('TripDetails', { trip })} style={{ padding: 16, gap: 10, borderRadius: 18, backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderWidth: theme.borderWidths.subtle }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primaryMuted }}>
            <Ionicons name='navigate-circle' size={19} color={theme.colors.primary} />
          </View>
          <Text style={{ flex: 1, color: theme.colors.textPrimary, fontWeight: '800', textAlign: 'right' }}>
            {trip.startName || 'نقطة البداية'} ← {trip.endName || 'الوجهة'}
          </Text>
        </View>
        <View style={{ flexDirection: 'row-reverse', gap: 14, paddingTop: 8, borderTopColor: theme.colors.divider, borderTopWidth: theme.borderWidths.subtle }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 4 }}>
            <Ionicons name='people-outline' size={14} color={theme.colors.textSecondary} />
            <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{trip.ridersCount || 1} راكب</Text>
          </View>
        </View>
        {trip.customerNote ? <Text style={{ color: theme.colors.textSecondary, textAlign: 'right', fontSize: 13 }}>{trip.customerNote}</Text> : null}
      </Pressable>
    ))}
  </ScrollView>
  </View>;
}