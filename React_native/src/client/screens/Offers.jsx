import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Keyboard, Pressable, RefreshControl, Text, View } from 'react-native'
import { useFocusEffect, useIsFocused, useNavigation, useRoute } from '@react-navigation/native'
import { useDispatch, useSelector } from 'react-redux'
import { Ionicons } from '@expo/vector-icons'
import BackIcon from '../../shared/components/BackIcon';
import client from '../../api/client'
import { useTheme } from '../../theme/useTheme'
import { hydrateCurrentTrip } from '../../redux/slices/client/tripSlice'
import { on } from '../services/socket.service'
import useTrackParty from '../hooks/useTrackParty'
import useLiveLocation from '../hooks/useLiveLocation'
import TripRouteMap from '../components/map/TripRouteMap'
import { getAvailableCouponsRequest } from '../../api/coupons.api'
import AppTextField from '../../shared/components/AppTextField'
import KeyboardScreen from '../../shared/components/KeyboardScreen'
import MapControlButton from '../../shared/components/MapControlButton'
import useMapControlsTop from '../../shared/hooks/useMapControlsTop'

const Offers = () => {
	const navigation = useNavigation()
	const route = useRoute()
	const dispatch = useDispatch()
	const mapControlsTop = useMapControlsTop()
	const isFocused = useIsFocused()
	const { theme } = useTheme()
	const { colors } = theme
	const tripId = route.params?.tripId
	const trip = useSelector(state => state.trip?.currentTrip)
	const wasCurrentTrip = useRef(Boolean(tripId && trip?.id === tripId))

	const [offers, setOffers] = useState([])
	const [loading, setLoading] = useState(true)
	const [error, setError] = useState('')
	const [acceptingId, setAcceptingId] = useState(null)
	const [counterPrices, setCounterPrices] = useState({})
	const [counteringId, setCounteringId] = useState(null)
	const [walletIssue, setWalletIssue] = useState(null)
	const [coupons, setCoupons] = useState([])
	const [selectedCouponId, setSelectedCouponId] = useState(null)
	const trackingActive = Boolean(isFocused && tripId && offers.length)
	const { partyLocations } = useTrackParty(tripId, trackingActive)
	const { location } = useLiveLocation(tripId, trackingActive, false)
	const offeringDriverLocations = offers
		.map(offer => partyLocations[offer.driver?.id])
		.filter(Boolean)

	useEffect(() => {
		if (tripId && trip?.id === tripId) wasCurrentTrip.current = true
		else if (tripId && wasCurrentTrip.current) {
			Keyboard.dismiss()
			navigation.navigate('ClientTabs', { screen: 'Home', params: { tripSuccess: 'طلب الرحلة لم يعد متاحًا.' } })
		}
	}, [navigation, trip?.id, tripId])

	const loadOffers = useCallback(() => {
		setLoading(true)
		setError('')
		Promise.all([client.get(`/client/trips/${tripId}/offers`), getAvailableCouponsRequest(), client.get('/client/trips')])
			.then(([offersResponse, couponsResponse, tripsResponse]) => {
				const currentTrip = (tripsResponse.data?.data || []).find(item => item.id === tripId)
				if (!currentTrip || currentTrip.status !== 'PENDING') {
					Keyboard.dismiss()
					navigation.navigate('ClientTabs', { screen: 'Home', params: { tripSuccess: 'طلب الرحلة لم يعد متاحًا.' } })
					return
				}
				setOffers(offersResponse.data?.data || [])
				setCoupons(couponsResponse.data?.data || [])
			})
			.catch(requestError => {
				const status = requestError.response?.status
				const offersUrl = `/client/trips/${tripId}/offers`
				if ([400, 404].includes(status) && requestError.config?.url?.includes(offersUrl)) {
					Keyboard.dismiss()
					navigation.navigate('ClientTabs', { screen: 'Home', params: { tripSuccess: 'طلب الرحلة لم يعد متاحًا.' } })
				} else setError('تعذر تحميل العروض حاليًا')
			})
			.finally(() => setLoading(false))
	}, [navigation, tripId])

	useFocusEffect(useCallback(() => { loadOffers() }, [loadOffers]))

	// Driver offers arrive at any time while this trip is PENDING; without this the list only
	// ever updates on manual pull-to-refresh or re-focusing the screen.
	useEffect(() => {
		if (!isFocused || !tripId) return undefined
		let unsubscribe
		let cancelled = false
		Promise.all([
			on('offer:new', payload => { if (payload?.tripId === tripId) loadOffers() }),
			on('offer:updated', payload => {
				if (payload?.tripId !== tripId) return
				if (['CANCELLED', 'REJECTED'].includes(payload.status)) {
					setOffers(current => current.filter(offer => offer.id !== payload.offerId))
					return
				}
				loadOffers()
			}),
		]).then(fns => { if (cancelled) fns.forEach(fn => fn()); else unsubscribe = () => fns.forEach(fn => fn()) })
		return () => { cancelled = true; unsubscribe?.() }
	}, [isFocused, tripId, loadOffers])

	const counterOffer = async offerId => {
		const price = Number(counterPrices[offerId])
		if (!Number.isInteger(price) || price <= 0) return setError('أدخل سعرًا صحيحًا أكبر من صفر')
		try {
			setCounteringId(offerId)
			setError('')
			await client.patch(`/client/offers/${offerId}/counter`, { price })
			setOffers(current => current.map(offer => offer.id === offerId ? { ...offer, counterPrice: price } : offer))
		} catch (requestError) {
			setError(requestError.response?.data?.message || 'تعذر إرسال اقتراح السعر حاليًا')
		} finally {
			setCounteringId(null)
		}
	}

	const acceptOffer = async (offerId, paymentResolution) => {
		try {
			setAcceptingId(offerId)
			setError('')
			const payload = {
				...(paymentResolution ? { paymentResolution } : {}),
				...(selectedCouponId ? { couponId: selectedCouponId } : {}),
			}
			const response = await client.patch(`/client/offers/${offerId}/accept`, payload)
			dispatch(hydrateCurrentTrip(response.data.data))
			setWalletIssue(null)
			Keyboard.dismiss()
			navigation.replace('TripTracking', { trip: response.data.data })
		} catch (requestError) {
			if (requestError.response?.data?.field === 'INSUFFICIENT_WALLET_BALANCE') {
				setWalletIssue({ offerId, ...(requestError.response.data.details || {}) })
			} else {
				setError(requestError.response?.data?.message || 'تعذر قبول العرض حاليًا')
			}
		} finally {
			setAcceptingId(null)
		}
	}

	return (
		<View style={{ flex: 1, backgroundColor: colors.background }}>
			<View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: mapControlsTop, paddingHorizontal: 16, paddingBottom: 12 }}>
				<MapControlButton onPress={() => { Keyboard.dismiss(); navigation.goBack(); }} accessibilityLabel='رجوع'>
					<BackIcon size={20} color={colors.textPrimary} />
				</MapControlButton>
				<Text style={{ ...theme.typography.title, color: colors.textPrimary }}>عروض السائقين</Text>
			</View>

			{loading && !offers.length ? (
				<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View>
			) : (
				<KeyboardScreen
					contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
					refreshControl={<RefreshControl refreshing={loading} onRefresh={loadOffers} tintColor={colors.primary} />}
				>
					{trackingActive && trip?.startPin && trip?.endPin ? (
						<View style={{ height: 220, overflow: 'hidden', borderRadius: 18 }}>
							<TripRouteMap
								startPin={trip.startPin}
								endPin={trip.endPin}
								waypoints={trip.waypoints || []}
								routeCoordinates={trip.route?.coordinates || []}
								userLocation={location?.coords && { lat: location.coords.latitude, lng: location.coords.longitude }}
								partyLocations={offeringDriverLocations}
								controlsTop={12}
							/>
						</View>
					) : null}
					{error ? <Text style={{ color: colors.error, textAlign: 'right' }}>{error}</Text> : null}
					{!loading && !offers.length ? (
						<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 60 }}>
							<Ionicons name='hourglass-outline' size={30} color={colors.textSecondary} />
							<Text style={{ color: colors.textSecondary, textAlign: 'center' }}>لا توجد عروض حتى الآن، السائقون يشوفوا طلبك الآن.</Text>
						</View>
					) : null}
					{offers.map(offer => (
						<View key={offer.id} style={{ padding: 16, gap: 10, ...theme.components.card }}>
							<View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
								<View style={{ flex: 1, alignItems: 'flex-end' }}>
									<Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 16 }}>{offer.driver?.name || 'سائق'}</Text>
									<Text style={{ color: colors.textSecondary, marginTop: 3 }}>
										{offer.driver?.avgRating != null ? `★ ${Number(offer.driver.avgRating).toFixed(1)} — ` : ''}
										{offer.driver?.car?.model || 'سيارة'} {offer.driver?.car?.plateNumber ? `— ${offer.driver.car.plateNumber}` : ''}
									</Text>
								</View>
								<View style={{ backgroundColor: colors.primaryMuted, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}>
									<Text style={{ color: colors.primary, fontWeight: '800' }}>{offer.price} ج.م</Text>
								</View>
							</View>
							{offer.timeToReach ? <Text style={{ color: colors.textSecondary, textAlign: 'right' }}>الوصول خلال {offer.timeToReach}</Text> : null}
							{offer.note ? <Text style={{ color: colors.textSecondary, textAlign: 'right' }}>{offer.note}</Text> : null}
							{offer.counterPrice != null ? (
								<Text style={{ color: colors.textSecondary, textAlign: 'right' }}>بانتظار رد السائق على اقتراحك: {offer.counterPrice} ج.م</Text>
							) : (
								<View style={{ flexDirection: 'row', gap: 8 }}>
									<AppTextField kind='amount' value={counterPrices[offer.id] || ''} onChangeText={value => setCounterPrices(current => ({ ...current, [offer.id]: value }))} placeholder='سعرك المقترح' containerStyle={{ flex: 1 }} />
									<Pressable disabled={counteringId === offer.id} onPress={() => counterOffer(offer.id)} style={{ justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.surfaceElevated, opacity: counteringId === offer.id ? 0.55 : 1 }}>
										{counteringId === offer.id ? <ActivityIndicator color={colors.primary} /> : <Text style={{ color: colors.primary, fontWeight: '800' }}>تفاوض</Text>}
									</Pressable>
								</View>
							)}
							{partyLocations[offer.driver?.id] ? <Text style={{ color: colors.success, textAlign: 'right' }}>الموقع المباشر شغال</Text> : null}
							{coupons.length ? (
								<View style={{ gap: 7, paddingTop: 4 }}>
									<Text style={{ color: colors.textSecondary, textAlign: 'right', fontSize: 12 }}>كوبون خاص (اختياري)</Text>
									<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
										{coupons.map(coupon => {
											const active = selectedCouponId === coupon.id
											const label = coupon.type === 'FREE_RIDE' ? 'رحلة مجانية' : `خصم ${coupon.value} ج.م`
											return <Pressable key={coupon.id} onPress={() => setSelectedCouponId(active ? null : coupon.id)} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, backgroundColor: active ? colors.primaryMuted : colors.surfaceElevated, borderColor: active ? colors.primary : colors.border, borderWidth: 1 }}><Text style={{ color: active ? colors.primary : colors.textSecondary, fontSize: 12, fontWeight: '700' }}>{label}</Text></Pressable>
										})}
									</View>
								</View>
							) : null}

							{walletIssue?.offerId === offer.id ? (
								<View style={{ gap: 8, padding: 12, borderRadius: 14, backgroundColor: colors.errorMuted, borderColor: colors.error, borderWidth: 1 }}>
									<Text style={{ color: colors.error, textAlign: 'right', fontSize: 13, lineHeight: 19 }}>
										رصيدك في المحفظة غير كافٍ ({walletIssue.walletBalance ?? 0} من {walletIssue.price ?? offer.price}).
									</Text>
									<Pressable disabled={acceptingId === offer.id || offer.counterPrice != null} onPress={() => acceptOffer(offer.id, 'CASH')} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.error, opacity: acceptingId === offer.id || offer.counterPrice != null ? 0.65 : 1 }}>
										{acceptingId === offer.id ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>ادفع نقدًا بدلًا من ذلك</Text>}
									</Pressable>
									<Pressable disabled={acceptingId === offer.id} onPress={() => setWalletIssue(null)}><Text style={{ color: colors.textMuted, textAlign: 'center' }}>رجوع</Text></Pressable>
								</View>
							) : (
								<Pressable disabled={acceptingId === offer.id || offer.counterPrice != null} onPress={() => acceptOffer(offer.id)} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primary, opacity: acceptingId === offer.id || offer.counterPrice != null ? 0.55 : 1 }}>
									{acceptingId === offer.id ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>قبول العرض</Text>}
								</Pressable>
							)}
						</View>
					))}
				</KeyboardScreen>
			)}
		</View>
	)
}

export default Offers
