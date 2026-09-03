import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, SafeAreaView, Text, TextInput, View } from 'react-native'
import * as Location from 'expo-location'
import { Camera, Map as MapLibreMap, ViewAnnotation } from '@maplibre/maplibre-react-native'
import { Ionicons } from '@expo/vector-icons'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../theme/useTheme'
import { suggestLocationRequest } from '../../api/places.api'

const DEFAULT_LOCATION = { lat: 30.0444, lng: 31.2357 }

const SuggestPlaceScreen = () => {
  const navigation = useNavigation()
  const { theme } = useTheme()
  const { colors } = theme
  const cameraRef = useRef(null)
  const [pin, setPin] = useState(DEFAULT_LOCATION)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    Location.getForegroundPermissionsAsync()
      .then(permission => permission.status === 'granted' ? Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }) : null)
      .then(location => {
        if (!location) return
        const current = { lat: location.coords.latitude, lng: location.coords.longitude }
        setPin(current)
        cameraRef.current?.easeTo({ center: [current.lng, current.lat], zoom: 14, duration: 500 })
      })
      .catch(() => {})
  }, [])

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

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 }}>
        <Pressable onPress={() => navigation.goBack()} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceElevated }}>
          <Ionicons name='chevron-forward' size={20} color={colors.textPrimary} />
        </Pressable>
        <Text style={{ ...theme.typography.title, color: colors.textPrimary }}>اقترح مكانًا جديدًا</Text>
      </View>

      <View style={{ flex: 1, marginHorizontal: 16, overflow: 'hidden', borderRadius: 20, ...theme.components.card }}>
        <MapLibreMap style={{ flex: 1 }} onPress={event => setPin({ lat: event.lngLat[1], lng: event.lngLat[0] })}>
          <Camera ref={cameraRef} initialViewState={{ center: [pin.lng, pin.lat], zoom: 12 }} />
          <ViewAnnotation
            id='suggested-place'
            lngLat={[pin.lng, pin.lat]}
            draggable
            onDragEnd={event => setPin({ lat: event.nativeEvent.lngLat[1], lng: event.nativeEvent.lngLat[0] })}
          >
            <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: colors.primary, borderWidth: 3, borderColor: colors.onPrimary }}>
              <Ionicons name='location' size={20} color={colors.onPrimary} />
            </View>
          </ViewAnnotation>
        </MapLibreMap>
        <View style={{ position: 'absolute', top: 12, left: 12, right: 12, padding: 10, borderRadius: 12, backgroundColor: colors.overlay }}>
          <Text style={{ color: colors.textPrimary, textAlign: 'right', fontSize: 12 }}>اضغط على الخريطة أو اسحب العلامة لتحديد المكان</Text>
        </View>
      </View>

      <View style={{ padding: 16, gap: 10 }}>
        <TextInput
          value={name}
          onChangeText={value => { setName(value); setError(''); setSuccess('') }}
          placeholder='اسم المكان'
          placeholderTextColor={colors.placeholder}
          textAlign='right'
          style={{ ...theme.components.input, ...theme.typography.body, color: colors.textPrimary }}
        />
        {error ? <Text style={{ color: colors.error, textAlign: 'right' }}>{error}</Text> : null}
        {success ? <Text style={{ color: colors.success, textAlign: 'right' }}>{success}</Text> : null}
        <Pressable disabled={submitting} onPress={submit} style={{ minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.primary, opacity: submitting ? 0.6 : 1 }}>
          {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>إرسال الاقتراح</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
  )
}

export default SuggestPlaceScreen
