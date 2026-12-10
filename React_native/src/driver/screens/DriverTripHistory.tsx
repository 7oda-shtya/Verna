import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import BackIcon from '../../shared/components/BackIcon';
import { useTheme } from '../../theme/useTheme';
import { getDriverHistoryRequest } from '../../api/driver.api';

// Full trip-history screen, reachable from DriverProfile's "عرض الكل" link. The profile
// screen itself only shows the last 3 trips — this is where the driver sees everything,
// with period filtering and sorting (mirrors the filter-sheet pattern used in the
// client's History.jsx, but with sort options instead of a status filter, since every
// trip this endpoint returns is already COMPLETED).

const PERIODS = [
  { value: 'ALL', label: 'كل الفترات' },
  { value: 'LAST_WEEK', label: 'آخر أسبوع' },
  { value: 'LAST_MONTH', label: 'آخر شهر' },
];

const SORTS = [
  { value: 'RECENT', label: 'الأحدث' },
  { value: 'PRICE_DESC', label: 'الأغلى' },
  { value: 'DISTANCE_DESC', label: 'الأبعد' },
];

const formatDateTime = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' });
  const time = date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  return `${day} · ${time}`;
};

const tripDistanceKm = (trip: any): number => Number(trip?.route?.distanceKm) || 0;

const FilterGroup = ({ label, options, value, onChange, colors, borderWidth }: any) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
    <Text style={{ fontSize: 12, fontWeight: '800', width: 60, color: colors.textSecondary }}>{label}</Text>
    <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {options.map((option: any) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={{
              borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6,
              backgroundColor: selected ? colors.primary : colors.surface,
              borderColor: selected ? colors.primary : colors.divider,
              borderWidth,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: '800', color: selected ? colors.onPrimary : colors.textSecondary }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  </View>
);

export default function DriverTripHistory({ navigation }: any) {
  const { theme } = useTheme();
  const { colors } = theme;
  const [trips, setTrips] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [period, setPeriod] = useState('ALL');
  const [sort, setSort] = useState('RECENT');
  const [now, setNow] = useState<number | null>(null);

  const load = useCallback(async ({ silent = false, cursor }: { silent?: boolean; cursor?: string } = {}) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const response = await getDriverHistoryRequest(cursor);
      const loaded = response.data?.data || [];
      setTrips(current => cursor ? [...current, ...loaded.filter((trip: any) => !current.some(existing => existing.id === trip.id))] : loaded);
      setNextCursor(response.data?.nextCursor || null);
    } catch {
      setError('تعذر تحميل الرحلات حاليًا');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const nowTimer = setTimeout(() => setNow(Date.now()), 0);
    const loadTimer = setTimeout(() => load(), 0);
    return () => {
      clearTimeout(nowTimer);
      clearTimeout(loadTimer);
    };
  }, [load]);

  const refresh = () => {
    setNextCursor(null);
    setRefreshing(true);
    load({ silent: true });
  };
  const loadMore = () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    load({ silent: true, cursor: nextCursor }).finally(() => setLoadingMore(false));
  };

  const filteredSortedTrips = useMemo(() => {
    const weekMs = 7 * 24 * 60 * 60 * 1000;
    const monthMs = 30 * 24 * 60 * 60 * 1000;

    const filtered = trips.filter(trip => {
      if (period === 'ALL') return true;
      if (now === null) return false;
      const date = new Date(trip.completedAt || trip.createdAt).getTime();
      if (Number.isNaN(date)) return false;
      if (period === 'LAST_WEEK') return now - date <= weekMs;
      if (period === 'LAST_MONTH') return now - date <= monthMs;
      return true;
    });

    const sorted = [...filtered];
    if (sort === 'PRICE_DESC') sorted.sort((a, b) => (b.price || 0) - (a.price || 0));
    else if (sort === 'DISTANCE_DESC') sorted.sort((a, b) => tripDistanceKm(b) - tripDistanceKm(a));
    else sorted.sort((a, b) => new Date(b.completedAt || b.createdAt).getTime() - new Date(a.completedAt || a.createdAt).getTime());
    return sorted;
  }, [trips, period, sort, now]);

  const renderTrip = ({ item: trip }: any) => {
    const distanceKm = tripDistanceKm(trip);
    return (
      <View style={{ borderRadius: 16, padding: 14, gap: 10, marginBottom: 12, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: theme.borderWidths.subtle }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>{formatDateTime(trip.completedAt || trip.createdAt)}</Text>
          <Text style={{ fontSize: 12, fontWeight: '800', color: colors.success }}>مكتملة</Text>
        </View>
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 13, textAlign: 'right', color: colors.textPrimary }}>من: {trip.startName || '—'}</Text>
          <Text style={{ fontSize: 13, textAlign: 'right', color: colors.textPrimary }}>إلى: {trip.endName || '—'}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTopColor: colors.divider, borderTopWidth: theme.borderWidths.subtle }}>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>
            {trip.client?.name || 'عميل'}{distanceKm ? ` · ${distanceKm.toFixed(1)} كم` : ''}
          </Text>
          <Text style={{ fontSize: 13, fontWeight: '800', color: colors.textPrimary }}>{trip.price} ج.م</Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={loading || error ? [] : filteredSortedTrips}
        renderItem={renderTrip}
        keyExtractor={trip => String(trip.id)}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 40, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} /> : null}
        ListHeaderComponent={(
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable onPress={() => navigation.goBack()}><BackIcon size={22} color={colors.textPrimary} /></Pressable>
              <View>
                <Text style={{ fontSize: 20, fontWeight: '800', textAlign: 'right', color: colors.textPrimary }}>كل الرحلات</Text>
                <Text style={{ fontSize: 12, marginTop: 2, textAlign: 'right', color: colors.textSecondary }}>{trips.length} رحلة إجماليًا</Text>
              </View>
            </View>
            <Pressable onPress={() => setFiltersVisible(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: theme.borderWidths.subtle }}>
              <Ionicons name='options-outline' size={18} color={colors.primary} />
              <Text style={{ fontSize: 13, fontWeight: '800', color: colors.textPrimary }}>فلترة</Text>
              {period !== 'ALL' || sort !== 'RECENT' ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary }} /> : null}
            </Pressable>
          </View>
        )}
        ListEmptyComponent={loading ? (
          <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 60 }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : error ? (
          <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 60 }}>
            <Text style={{ fontSize: 13, color: colors.textSecondary }}>{error}</Text>
          </View>
        ) : (
          <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 60 }}>
            <Text style={{ fontSize: 13, color: colors.textSecondary }}>
              {trips.length === 0 ? 'لا توجد رحلات مكتملة بعد' : 'لا توجد رحلات تطابق الفلاتر المختارة'}
            </Text>
          </View>
        )}
      />

      <Modal transparent visible={filtersVisible} animationType='slide' onRequestClose={() => setFiltersVisible(false)}>
        <Pressable style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.backdrop }} onPress={() => setFiltersVisible(false)}>
          <Pressable style={{ borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 32, gap: 18, backgroundColor: colors.surface }} onPress={event => event.stopPropagation()}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: colors.textPrimary }}>فلترة وترتيب</Text>
              <Pressable onPress={() => setFiltersVisible(false)} hitSlop={8}><Ionicons name='close' size={22} color={colors.iconInactive} /></Pressable>
            </View>
            <FilterGroup label='الفترة' options={PERIODS} value={period} onChange={setPeriod} colors={colors} borderWidth={theme.borderWidths.subtle} />
            <FilterGroup label='الترتيب' options={SORTS} value={sort} onChange={setSort} colors={colors} borderWidth={theme.borderWidths.subtle} />
            <Pressable onPress={() => setFiltersVisible(false)} style={{ alignItems: 'center', paddingVertical: 14, borderRadius: 16, backgroundColor: colors.primary }}>
              <Text style={{ fontWeight: '800', color: colors.onPrimary }}>عرض النتائج ({filteredSortedTrips.length})</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}