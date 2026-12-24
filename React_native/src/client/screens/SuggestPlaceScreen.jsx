import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Keyboard, Pressable, Text, View } from 'react-native'
import { Camera, Map as MapLibreMap, ViewAnnotation } from '@maplibre/maplibre-react-native'
import { Ionicons } from '@expo/vector-icons'
import BackIcon from '../../shared/components/BackIcon'
import { useNavigation } from '@react-navigation/native'
import { buildMapStyle, TILE_STYLES } from '../components/map/mapStyle'
import MapErrorFallback from '../components/map/MapErrorFallback'
import MapStyleModal from '../components/map/MapStyleModal'
import { isValidCoordinate } from '../components/map/mapUtils'
import { useTheme } from '../../theme/useTheme'
import { suggestLocationRequest } from '../../api/places.api'
import AppTextField from '../../shared/components/AppTextField'
import KeyboardStickyCard from '../../shared/components/KeyboardStickyCard'
import MapControlButton from '../../shared/components/MapControlButton'
import useMapControlsTop from '../../shared/hooks/useMapControlsTop'
import useMyLocation from '../hooks/useMyLocation'
import UserLocationMarker from '../components/map/UserLocationMarker'

const DEFAULT_LOCATION = { lat: 30.0444, lng: 31.2357 }
const SUGGEST_PLACE_MAP_STYLES = Object.fromEntries(
  Object.entries(TILE_STYLES).map(([key, style]) => [key, JSON.stringify(buildMapStyle(style.url))]),
)

const SuggestPlaceScreen = () => {
  const navigation = useNavigation()
  const { theme } = useTheme()
  const { colors } = theme
  const mapControlsTop = useMapControlsTop()
  const { locate, silentLocate, locating, userLocation } = useMyLocation()
  const cameraRef = useRef(null)
  const [pin, setPin] = useState(DEFAULT_LOCATION)
  const [mapStyle, setMapStyle] = useState('standard')
  const [mapStyleModalVisible, setMapStyleModalVisible] = useState(false)
  const [mapAttempt, setMapAttempt] = useState(0)
  const [mapFailed, setMapFailed] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    silentLocate().then(current => {
      if (!current) return
      setPin(prev => prev === DEFAULT_LOCATION ? current : prev)
      cameraRef.current?.easeTo({ center: [current.lng, current.lat], zoom: 14, duration: 500 })
    })
  }, [silentLocate])

  const submit = async () => {
    if (!name.trim()) {
      setError('اكتب اسم المكان أولًا')
      return
    }
    try {
      setSubmitting(true)
      setError('')
      await suggestLocationRequest({ lat: pin.lat, lng: pin.lng, name: name.trim() })
      setSuccess('تم إرسال اقتراحك للمراجعة، شكرًا لمساعدتك!')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'تعذر إرسال الاقتراح حاليًا، حاول مرة أخرى')
    } finally {
      setSubmitting(false)
    }
  }

  const retryMap = () => {
    setMapFailed(false)
    setMapAttempt(attempt => attempt + 1)
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flex: 1, marginHorizontal: 16, overflow: 'hidden', borderRadius: 20, ...theme.components.card }}>
        {mapFailed ? (
          <MapErrorFallback onRetry={retryMap} />
        ) : (
          <MapLibreMap
            key={mapAttempt}
            style={{ flex: 1 }}
            mapStyle={SUGGEST_PLACE_MAP_STYLES[mapStyle]}
            onDidFailLoadingMap={() => setMapFailed(true)}
            onPress={event => {
              const [lng, lat] = event.nativeEvent?.lngLat || []
              const coordinate = { lat, lng }
              if (isValidCoordinate(coordinate)) setPin(coordinate)
            }}
          >
            <Camera ref={cameraRef} initialViewState={{ center: [pin.lng, pin.lat], zoom: 12 }} maxZoom={19} />
            {isValidCoordinate(userLocation) ? (
              <ViewAnnotation id='user-location' lngLat={[userLocation.lng, userLocation.lat]} anchor='center'>
                <UserLocationMarker />
              </ViewAnnotation>
            ) : null}
            <ViewAnnotation
              id='suggested-place'
              lngLat={[pin.lng, pin.lat]}
              draggable
              onDragEnd={event => {
                const [lng, lat] = event.nativeEvent?.lngLat || []
                const coordinate = { lat, lng }
                if (isValidCoordinate(coordinate)) setPin(coordinate)
              }}
            >
              <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: colors.primary, borderWidth: 3, borderColor: colors.onPrimary }}>
                <Ionicons name='location' size={20} color={colors.onPrimary} />
              </View>
            </ViewAnnotation>
          </MapLibreMap>
        )}
        <MapControlButton
          onPress={() => { Keyboard.dismiss(); navigation.goBack(); }}
          accessibilityLabel='رجوع'
          style={{ position: 'absolute', top: mapControlsTop, start: 12 }}
        >
          <BackIcon size={20} color={colors.textPrimary} />
        </MapControlButton>
        <MapControlButton
          onPress={() => setMapStyleModalVisible(true)}
          accessibilityLabel='طبقات الخريطة'
          style={{ position: 'absolute', top: mapControlsTop, end: 12 }}
        >
          <Ionicons name='layers' size={20} color={colors.textPrimary} />
        </MapControlButton>
        <View style={{ position: 'absolute', top: mapControlsTop, start: 64, end: 64, height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.overlay }}>
          <Text style={{ ...theme.typography.subtitle, color: colors.textPrimary }}>اقترح مكانًا جديدًا</Text>
        </View>
        <View style={{ position: 'absolute', top: mapControlsTop + 56, start: 12, end: 12, padding: 10, borderRadius: 12, backgroundColor: colors.overlay }}>
          <Text style={{ color: colors.textPrimary, textAlign: 'right', fontSize: 12 }}>اضغط على الخريطة أو اسحب العلامة لتحديد المكان</Text>
        </View>
        <MapControlButton
          disabled={locating}
          onPress={async () => {
            const p = await locate()
            if (p) cameraRef.current?.easeTo({ center: [p.lng, p.lat], zoom: 16, duration: 600 })
          }}
          accessibilityLabel='تحديد موقعي'
          style={{ position: 'absolute', bottom: 12, start: 12 }}
        >
          {locating ? <ActivityIndicator size='small' color={colors.primary} /> : <Ionicons name='locate' size={20} color={colors.primary} />}
        </MapControlButton>
        <MapStyleModal
          currentStyle={mapStyle}
          isModalVisible={mapStyleModalVisible}
          onClose={() => setMapStyleModalVisible(false)}
          onSelect={style => {
            setMapStyle(style)
            setMapStyleModalVisible(false)
          }}
        />
      </View>

      <KeyboardStickyCard style={{ paddingHorizontal: 16, paddingBottom: 12 }} cardStyle={{ padding: 12, gap: 10 }}>
        <AppTextField
          kind='name'
          value={name}
          onChangeText={value => { setName(value); setError(''); setSuccess('') }}
          placeholder='اسم المكان'
          style={{ ...theme.typography.body }}
        />
        {error ? <Text style={{ color: colors.error, textAlign: 'right' }}>{error}</Text> : null}
        {success ? <Text style={{ color: colors.success, textAlign: 'right' }}>{success}</Text> : null}
        <Pressable disabled={submitting} onPress={submit} style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.primary, opacity: submitting ? 0.6 : 1 }}>
          {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>إرسال الاقتراح</Text>}
        </Pressable>
      </KeyboardStickyCard>
    </View>
  )
}

export default SuggestPlaceScreen
