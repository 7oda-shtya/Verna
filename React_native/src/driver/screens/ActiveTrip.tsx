import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import TripTrackingScreen from '../../shared/screens/TripTrackingScreen';
import { useTheme } from '../../theme/useTheme';
import { clearActiveTrip, fetchActiveTrip } from '../../redux/slices/driver/tripSlice';

export default function ActiveTrip() {
  const navigation = useNavigation<any>();
  const dispatch = useDispatch<any>();
  const trip = useSelector((state: any) => state.trip.activeTrip);
  const activeTripLoaded = useSelector((state: any) => state.trip.activeTripLoaded);
  const activeTripLoading = useSelector((state: any) => state.trip.activeTripLoading);
  const activeTripError = useSelector((state: any) => state.trip.activeTripError);
  const { theme } = useTheme();
  const [tripSnapshot, setTripSnapshot] = useState<any>(() => trip || null);

  useEffect(() => {
    if (!trip) return undefined;
    const timer = setTimeout(() => setTripSnapshot(trip), 0);
    return () => clearTimeout(timer);
  }, [trip]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', () => {
      dispatch(clearActiveTrip());
    });
    return unsubscribe;
  }, [dispatch, navigation]);

  useFocusEffect(useCallback(() => {
    (dispatch as any)(fetchActiveTrip());
  }, [dispatch]));

  const tripToShow = trip || tripSnapshot;
  const hasCoordinate = (value: any) => value !== null && value !== undefined && value !== ''
    && Number.isFinite(Number(value));
  const hasFullCoordinates = (candidate: any) => {
    if (!candidate) return false;
    const startLat = candidate.startLat ?? candidate.startPin?.lat;
    const startLng = candidate.startLng ?? candidate.startPin?.lng;
    const endLat = candidate.endLat ?? candidate.endPin?.lat;
    const endLng = candidate.endLng ?? candidate.endPin?.lng;
    return hasCoordinate(startLat) && hasCoordinate(startLng) && hasCoordinate(endLat) && hasCoordinate(endLng)
      && Math.abs(Number(startLat)) <= 90 && Math.abs(Number(endLat)) <= 90
      && Math.abs(Number(startLng)) <= 180 && Math.abs(Number(endLng)) <= 180;
  };
  const retryFetch = () => {
    (dispatch as any)(fetchActiveTrip());
  };

  if (!tripSnapshot && (activeTripLoading || !activeTripLoaded)) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.background }}><ActivityIndicator color={theme.colors.primary} /></View>;
  }
  if (!tripToShow) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 28, backgroundColor: theme.colors.background }}>
      <Text style={{ color: theme.colors.textPrimary, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>{activeTripError ? 'تعذر تحميل الرحلة' : 'لا توجد رحلة نشطة'}</Text>
      <Text style={{ color: theme.colors.textSecondary, textAlign: 'center', lineHeight: 22 }}>{activeTripError || 'عند قبول عرضك ستظهر تفاصيل الرحلة هنا.'}</Text>
      {activeTripError ? (
        <Pressable disabled={activeTripLoading} onPress={retryFetch} style={{ paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.primary, opacity: activeTripLoading ? 0.6 : 1 }}>
          {activeTripLoading ? <ActivityIndicator color={theme.colors.onPrimary} /> : <Text style={{ color: theme.colors.onPrimary, fontWeight: '800' }}>إعادة المحاولة</Text>}
        </Pressable>
      ) : (
        <Pressable onPress={() => navigation.goBack()} style={{ paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.primary }}><Text style={{ color: theme.colors.onPrimary, fontWeight: '800' }}>العودة للرئيسية</Text></Pressable>
      )}
    </View>;
  }
  if (!trip && activeTripLoaded && ['BOOKED', 'STARTED'].includes(String(tripSnapshot?.status).toUpperCase())) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 28, backgroundColor: theme.colors.background }}>
      <Text style={{ color: theme.colors.textPrimary, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>الرحلة اتلغت أو انتهت</Text>
      <Pressable onPress={() => navigation.reset({ index: 0, routes: [{ name: 'DriverTabs' }] })} style={{ paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.primary }}><Text style={{ color: theme.colors.onPrimary, fontWeight: '800' }}>رجوع للرئيسية</Text></Pressable>
    </View>;
  }
  if (!hasFullCoordinates(tripToShow)) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 28, backgroundColor: theme.colors.background }}>
      <Text style={{ color: theme.colors.textPrimary, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>إحداثيات الرحلة غير مكتملة</Text>
      <Text style={{ color: theme.colors.textSecondary, textAlign: 'center', lineHeight: 22 }}>تعذر عرض مسار الرحلة. حاول تحديث التفاصيل.</Text>
      <Pressable disabled={activeTripLoading} onPress={retryFetch} style={{ paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12, backgroundColor: theme.colors.primary, opacity: activeTripLoading ? 0.6 : 1 }}>
        {activeTripLoading ? <ActivityIndicator color={theme.colors.onPrimary} /> : <Text style={{ color: theme.colors.onPrimary, fontWeight: '800' }}>إعادة المحاولة</Text>}
      </Pressable>
    </View>;
  }
  return <TripTrackingScreen route={{ params: { trip: tripToShow } }} navigation={navigation} />;
}
