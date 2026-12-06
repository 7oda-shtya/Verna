import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
// Header now provides the top safe-area inset itself, so the root is a plain View.
import DriverHeader from '../components/DriverHeader';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '../../theme/useTheme';
import { cancelOffer, fetchMyOffers, updateOffer } from '../../redux/slices/driver/tripSlice';
import { respondToOfferRequest } from '../../api/driver.api';
import Tag from '../../client/components/Tag';
import Toast from '../../shared/components/Toast';
import { useTabBarSpace } from '../../navigation/useTabBarSpace';

const STATUS_TAGS: Record<string, { label: string; color: 'amber' | 'green' | 'red' | 'blue' }> = {
  PENDING: { label: 'بانتظار الرد', color: 'amber' },
  ACCEPTED: { label: 'مقبول', color: 'green' },
  REJECTED: { label: 'مرفوض', color: 'red' },
  CANCELLED: { label: 'ملغي', color: 'red' },
};

export default function MyOffers() {
  const dispatch = useDispatch<any>();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { theme } = useTheme();
  const { colors } = theme;
  const tabBarSpace = useTabBarSpace();
  const offers = useSelector((state: any) => state.trip.offers);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const clearToast = useCallback(() => navigation.setParams({ toast: undefined }), [navigation]);

  useFocusEffect(useCallback(() => {
    (dispatch as any)(fetchMyOffers()).unwrap().then(() => setError('')).catch((message: string) => setError(message));
  }, [dispatch]));

  const respondToCounter = async (offerId: string, accept: boolean) => {
    setRespondingId(offerId);
    setError('');
    try {
      const response = await respondToOfferRequest(offerId, accept);
      dispatch(updateOffer(response.data.data));
    } catch (requestError: any) {
      setError(requestError?.response?.data?.message || 'تعذر الرد على اقتراح السعر');
    } finally {
      setRespondingId(null);
    }
  };

  const cancel = async (offerId: string) => {
    setCancellingId(offerId);
    setError('');
    try { await dispatch(cancelOffer(offerId)).unwrap(); }
    catch (requestError: any) { setError(requestError?.message || 'تعذر إلغاء العرض حاليًا'); }
    finally { setCancellingId(null); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <DriverHeader />
      <Toast message={route.params?.toast} visible={Boolean(route.params?.toast)} onHide={clearToast} />
      <ScrollView style={{ flex: 1, backgroundColor: theme.colors.background }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: Math.max(110, tabBarSpace), gap: 14 }}>
        <Text style={{ ...theme.typography.display, color: colors.textPrimary }}>عروضي</Text>
        {error ? <Text style={{ color: colors.error, textAlign: 'right' }}>{error}</Text> : null}

        {!offers.length ? (
          <Text style={{ color: colors.textSecondary, textAlign: 'center', marginTop: 60 }}>لا توجد عروض مرسلة الآن.</Text>
        ) : null}

        {offers.map((offer: any) => {
          const trip = offer.trip;
          const statusTag = STATUS_TAGS[offer.status] || STATUS_TAGS.PENDING;
          return (
            <View key={offer.id} style={{ padding: 16, gap: 10, borderRadius: 18, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: theme.borderWidths.subtle }}>
              <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <Text style={{ flex: 1, color: colors.textPrimary, fontWeight: '800', textAlign: 'right' }}>
                  {trip ? `${trip.startName || 'نقطة البداية'} ← ${trip.endName || 'الوجهة'}` : 'تفاصيل الرحلة غير متاحة'}
                </Text>
                <Tag color={statusTag.color}>{statusTag.label}</Tag>
              </View>
              <View style={{ flexDirection: 'row-reverse', gap: 10 }}>
                <Text style={{ color: colors.textSecondary }}>السعر: {offer.price} ج.م</Text>
                {offer.timeToReach ? <Text style={{ color: colors.textSecondary }}>الوصول خلال {offer.timeToReach}</Text> : null}
              </View>
              {offer.counterPrice != null ? (
                <View style={{ gap: 8 }}>
                  <Text style={{ color: colors.textPrimary, textAlign: 'right' }}>العميل يقترح {offer.counterPrice} ج.م</Text>
                  <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                    <Pressable disabled={respondingId === offer.id} onPress={() => respondToCounter(offer.id, true)} style={{ flex: 1, alignItems: 'center', padding: 11, borderRadius: 12, backgroundColor: colors.success }}>
                      <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>قبول السعر</Text>
                    </Pressable>
                    <Pressable disabled={respondingId === offer.id} onPress={() => respondToCounter(offer.id, false)} style={{ flex: 1, alignItems: 'center', padding: 11, borderRadius: 12, backgroundColor: colors.error }}>
                      <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>رفض السعر</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
              {offer.status === 'PENDING' ? (
                <Pressable disabled={cancellingId === offer.id} onPress={() => cancel(offer.id)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.errorMuted, opacity: cancellingId === offer.id ? 0.65 : 1 }}>
                  {cancellingId === offer.id ? <ActivityIndicator color={colors.error} /> : <Text style={{ color: colors.error, fontWeight: '800' }}>إلغاء العرض</Text>}
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}