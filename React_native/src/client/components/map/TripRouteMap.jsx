import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Map as MapLibreMap, Camera, ViewAnnotation, GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { View, Text, Image } from 'react-native';
import Animated, { runOnJS, useAnimatedReaction, useSharedValue, withTiming } from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { convertArabic } from 'arabic-reshaper';
import { nearbyPlacesRequest } from '../../services/place.service';
import { distanceMeters } from '../../../redux/utils/geo';
import { useTheme } from '../../../theme/useTheme';
import { TourTarget } from '../../../tour';
import { buildMapStyle, TILE_STYLES } from './mapStyle';
import { fitCameraToPoints as fitPointsToCamera, isValidCoordinate, toLngLat } from './mapUtils';
import MapErrorFallback from './MapErrorFallback';
import MapStyleModal from './MapStyleModal';
import MapControlButton from '../../../shared/components/MapControlButton';
import useMapControlsTop from '../../../shared/hooks/useMapControlsTop';
import UserLocationMarker from './UserLocationMarker';

const MAP_STYLE_STORAGE_KEY = 'mapStyle';
const NEARBY_FETCH_DEBOUNCE_MS = 400;
const NEARBY_REFETCH_MIN_DISTANCE_M = 500;
const NEARBY_REFETCH_ZOOM_RATIO_THRESHOLD = 1.4; // bounds span growing/shrinking by >40% counts as a meaningful zoom change
const NEARBY_CACHE_MAX_ENTRIES = 30;
const NEARBY_CACHE_BUCKET_DEGREES = 0.01; // ~1.1km grid cells, used only as a cache lookup key
const REGULAR_MARKER_MIN_ZOOM = 11;
const REGULAR_LABEL_MIN_ZOOM = 13;
const IMPORTANT_MARKER_MIN_ZOOM = 9;
const IMPORTANT_LABEL_MIN_ZOOM = 12;
const IMPORTANT_FILTER = ['>', ['coalesce', ['get', 'importance'], 0], 0];
const REGULAR_FILTER = ['<=', ['coalesce', ['get', 'importance'], 0], 0];
const PRESS_PULSE_RADIUS_M = 100;
const PRESS_PULSE_DURATION_MS = 1500;
const DEVIATION_RECOMPUTE_MS = 2000;
const OFF_ROUTE_DISTANCE_M = 60;
const OFF_ROUTE_SAMPLES_REQUIRED = 3;

const toRoutePoint = point => ({ lat: Number(point.latitude), lng: Number(point.longitude) });

class MapErrorBoundary extends React.Component {
	state = { hasError: false };

	static getDerivedStateFromError() {
		return { hasError: true };
	}

	componentDidCatch(error, info) {
		console.error('Trip route map failed to render', error, info);
	}

	componentDidUpdate(previousProps) {
		if (previousProps.resetKey !== this.props.resetKey && this.state.hasError) {
			this.setState({ hasError: false });
		}
	}

	render() {
		return this.state.hasError ? this.props.fallback : this.props.children;
	}
}

// Local equirectangular projection is accurate enough for the short segments returned by OSRM,
// avoids a map-matching dependency, and makes nearest-segment work O(number of route points).
const nearestRoutePoint = (location, route) => {
	if (!location || route.length < 2) return null;
	const latitudeRadians = (location.lat * Math.PI) / 180;
	const metersPerDegreeLat = 111320;
	const metersPerDegreeLng = metersPerDegreeLat * Math.cos(latitudeRadians);
	const point = { x: location.lng * metersPerDegreeLng, y: location.lat * metersPerDegreeLat };
	let nearest = null;
	route.slice(0, -1).forEach((start, index) => {
		const end = route[index + 1];
		const a = { x: start.lng * metersPerDegreeLng, y: start.lat * metersPerDegreeLat };
		const b = { x: end.lng * metersPerDegreeLng, y: end.lat * metersPerDegreeLat };
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const lengthSquared = dx * dx + dy * dy;
		const fraction = lengthSquared ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared)) : 0;
		const snapped = { lat: start.lat + (end.lat - start.lat) * fraction, lng: start.lng + (end.lng - start.lng) * fraction };
		const distance = Math.hypot(point.x - snapped.lng * metersPerDegreeLng, point.y - snapped.lat * metersPerDegreeLat);
		if (!nearest || distance < nearest.distance) nearest = { index, fraction, snapped, distance };
	});
	return nearest;
};

const locationTimestamp = location => {
	const value = location?.timestamp ?? location?.updatedAt ?? location?.createdAt;
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	const parsed = Date.parse(value);
	return Number.isFinite(parsed) ? parsed : 0;
};

const formatLocationAge = ageMs => {
	const seconds = Math.max(1, Math.floor(ageMs / 1000));
	if (seconds < 60) return `${seconds} ثانية`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes} دقيقة`;
	return `${Math.floor(minutes / 60)} ساعة`;
};

const AnimatedPartyMarker = ({ location, label = 'الطرف الآخر', avatar }) => {
	const { theme } = useTheme();
	const { colors } = theme;
	const [coordinate, setCoordinate] = useState(location);
	const [now, setNow] = useState(0);
	const fromLat = useSharedValue(location.lat);
	const fromLng = useSharedValue(location.lng);
	const toLat = useSharedValue(location.lat);
	const toLng = useSharedValue(location.lng);
	const progress = useSharedValue(1);
	const latestCoordinate = useRef(location);
	const timestamp = locationTimestamp(location);
	const ageMs = Math.max(0, now - timestamp);
	const isStale = ageMs > 30_000;

	useEffect(() => {
		const timer = setTimeout(() => setNow(Date.now()), 0);
		return () => clearTimeout(timer);
	}, [timestamp]);

	useEffect(() => {
		const from = latestCoordinate.current;
		fromLat.value = from.lat;
		fromLng.value = from.lng;
		toLat.value = location.lat;
		toLng.value = location.lng;
		progress.value = 0;
		progress.value = withTiming(1, { duration: 850 });
	}, [fromLat, fromLng, location.lat, location.lng, progress, toLat, toLng]);

	useAnimatedReaction(
		() => progress.value,
		value => {
			const next = { lat: fromLat.value + (toLat.value - fromLat.value) * value, lng: fromLng.value + (toLng.value - fromLng.value) * value };
			runOnJS(setCoordinate)(next);
		},
	);

	useEffect(() => { latestCoordinate.current = coordinate; }, [coordinate]);
	useEffect(() => {
		if (!timestamp) return undefined;
		if (isStale) {
			const timer = setInterval(() => setNow(Date.now()), 10_000);
			return () => clearInterval(timer);
		}
		const timer = setTimeout(() => setNow(Date.now()), Math.max(1, 30_001 - ageMs));
		return () => clearTimeout(timer);
	}, [ageMs, isStale, timestamp]);

	return (
		<ViewAnnotation lngLat={toLngLat(coordinate)} anchor='bottom'>
			<View style={{ alignItems: 'center', gap: 4, opacity: isStale ? 0.5 : 1 }}>
				<View style={{ maxWidth: 190, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.overlay, borderColor: colors.border, borderWidth: 1, ...theme.shadows.floating }}>
					{avatar ? (
						<Image source={{ uri: avatar }} style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.surfaceElevated }} />
					) : (
						<View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryMuted }}>
							<Ionicons name='person' size={14} color={colors.primary} />
						</View>
					)}
					<Text numberOfLines={1} style={{ maxWidth: 140, color: colors.textPrimary, fontSize: 11, fontWeight: '800' }}>{label}</Text>
				</View>
				{isStale ? <Text style={{ color: colors.textSecondary, backgroundColor: colors.overlay, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8, fontSize: 10 }}>آخر تحديث منذ {formatLocationAge(ageMs)}</Text> : null}
				<Animated.View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.error, borderWidth: 3, borderColor: colors.background, ...theme.shadows.floating }} />
			</View>
		</ViewAnnotation>
	);
};

// Approximates a real-world radius (meters) as a pixel circle-radius via zoom interpolation,
// since MapLibre's circle-radius is always in screen pixels, not meters.
const metersToPixelsAtMaxZoom = (meters, latitude) =>
	meters / 0.075 / Math.cos((latitude * Math.PI) / 180);

const PinMarker = ({ color, size = 28 }) => {
	const { theme } = useTheme();
	const tipWidth = size * 0.55;
	const tipHeight = size * 0.6;
	const overlap = size * 0.12;
	return (
		<View style={{ width: size, height: size + tipHeight - overlap }}>
			<View
				style={{
					position: 'absolute',
					top: 0,
					start: 0,
					width: size,
					height: size,
					borderRadius: size / 2,
					backgroundColor: '#111827',
					...theme.shadows.floating,
				}}
			>
				<View style={{ position: 'absolute', top: 3, start: 3, width: size - 6, height: size - 6, borderRadius: (size - 6) / 2, backgroundColor: '#ffffff' }} />
				<View style={{ position: 'absolute', top: 5, start: 5, width: size - 10, height: size - 10, borderRadius: (size - 10) / 2, backgroundColor: color }} />
			</View>
			<View
				style={{
					position: 'absolute',
					top: size - overlap,
					start: (size - tipWidth) / 2,
					width: 0,
					height: 0,
					borderLeftWidth: tipWidth / 2,
					borderRightWidth: tipWidth / 2,
					borderTopWidth: tipHeight,
					borderLeftColor: 'transparent',
					borderRightColor: 'transparent',
					borderTopColor: color,
				}}
			/>
		</View>
	);
};

const LABEL_FONT = ['Noto Sans Regular'];

const TripRouteMapContent = ({ startPin, endPin, waypoints = [], routeCoordinates = [], onMapPress, userLocation, onLocateMe, partyLocation, partyLocations, partyLabel, partyAvatar, userLabel = 'موقعي', driverLocation, showRouteDeviation = false, tourId, controlsTop, onMapError }) => {
	const { theme } = useTheme();
	const { colors } = theme;
	const safeMapControlsTop = useMapControlsTop();
	const [mapStyle, setMapStyle] = useState('standard');
	const [isModalVisible, setIsModalVisible] = useState(false);
	const safeRoutePoints = useMemo(() => (Array.isArray(routeCoordinates) ? routeCoordinates : [])
		.map(toRoutePoint)
		.filter(point => isValidCoordinate(point)), [routeCoordinates]);
	const safeStartPin = isValidCoordinate(startPin) ? startPin : undefined;
	const safeEndPin = isValidCoordinate(endPin) ? endPin : undefined;
	const safeWaypoints = Array.isArray(waypoints) ? waypoints.filter(isValidCoordinate) : [];
	const safePartyLocations = useMemo(() => (Array.isArray(partyLocations) ? partyLocations : []), [partyLocations]);
	const safeUserLocation = isValidCoordinate(userLocation) ? userLocation : undefined;
	const safePartyLocation = isValidCoordinate(partyLocation) ? partyLocation : undefined;
	const mapControlsTop = controlsTop ?? safeMapControlsTop;
	const initialPoint = safeStartPin || safeRoutePoints[0] || (isValidCoordinate(endPin) ? endPin : null);
	const initialCenter = initialPoint ? toLngLat(initialPoint) : [33.7984, 31.1313];
	const [mapReady, setMapReady] = useState(false)
	useEffect(() => {
		const t = setTimeout(() => setMapReady(true), 2500);
		return () => clearTimeout(t);
	}, []);

	const mapRef = useRef(null);
	const cameraRef = useRef(null);
	const initialFitDoneRef = useRef(false);
	const initialFitTimerRef = useRef(null);
	const latestCameraPointsRef = useRef([]);
	const [nearbyPlaces, setNearbyPlaces] = useState([]);
	const nearbyDebounceRef = useRef(null);
	const lastNearbyFetchRef = useRef(null); // { center: {lat,lng}, span } of the last request actually sent
	const nearbyCacheRef = useRef(new Map()); // bucket key -> places array, so panning back reuses results

	const [pressPulse, setPressPulse] = useState(null);
	const pressPulseTimeoutRef = useRef(null);
	const [traversedRoute, setTraversedRoute] = useState([]);
	const [offRouteTrace, setOffRouteTrace] = useState([]);
	const deviationStateRef = useRef({ lastAt: 0, offRouteSamples: 0 });

	const normalizedRoute = safeRoutePoints;

	// TEMP
	useEffect(() => {
		console.warn('[TripRouteMap] pins', { start: safeStartPin, end: safeEndPin, mapReady, route: normalizedRoute.length });
	}, [safeStartPin, safeEndPin, mapReady, normalizedRoute.length]);

	useEffect(() => {
		deviationStateRef.current = { lastAt: 0, offRouteSamples: 0 };
		const frame = requestAnimationFrame(() => {
			setTraversedRoute([]);
			setOffRouteTrace([]);
		});
		return () => cancelAnimationFrame(frame);
	}, [routeCoordinates, showRouteDeviation]);

	useEffect(() => {
		if (!showRouteDeviation || !isValidCoordinate(driverLocation) || normalizedRoute.length < 2) return;
		const now = Date.now();
		if (now - deviationStateRef.current.lastAt < DEVIATION_RECOMPUTE_MS) return;
		deviationStateRef.current.lastAt = now;
		const nearest = nearestRoutePoint(driverLocation, normalizedRoute);
		if (!nearest) return;
		const traversed = [...normalizedRoute.slice(0, nearest.index + 1), nearest.snapped];
		let appendOffRoutePoint = false;
		if (nearest.distance > OFF_ROUTE_DISTANCE_M) {
			deviationStateRef.current.offRouteSamples += 1;
			if (deviationStateRef.current.offRouteSamples >= OFF_ROUTE_SAMPLES_REQUIRED) {
				appendOffRoutePoint = true;
			}
		} else {
			deviationStateRef.current.offRouteSamples = 0;
		}
		const frame = requestAnimationFrame(() => {
			setTraversedRoute(traversed);
			if (appendOffRoutePoint) setOffRouteTrace(current => [...current, driverLocation]);
		});
		return () => cancelAnimationFrame(frame);
	}, [driverLocation, normalizedRoute, showRouteDeviation]);

	useEffect(() => {
		AsyncStorage.getItem(MAP_STYLE_STORAGE_KEY).then(savedStyle => {
			if (savedStyle && TILE_STYLES[savedStyle]) setMapStyle(savedStyle);
		});
	}, []);

	useEffect(() => () => {
		if (nearbyDebounceRef.current) clearTimeout(nearbyDebounceRef.current);
		if (pressPulseTimeoutRef.current) clearTimeout(pressPulseTimeoutRef.current);
		if (initialFitTimerRef.current) clearTimeout(initialFitTimerRef.current);
	}, []);

	const handleSelectStyle = style => {
		setMapStyle(style);
		setIsModalVisible(false);
		AsyncStorage.setItem(MAP_STYLE_STORAGE_KEY, style);
	};
	const recenter = () => fitCameraToPoints(latestCameraPointsRef.current);
	const routeGeoJSON = {
		type: 'Feature',
		geometry: { type: 'LineString', coordinates: normalizedRoute.map(toLngLat) },
	};
	const traversedRouteGeoJSON = useMemo(() => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: traversedRoute.map(toLngLat) } }), [traversedRoute]);
	const offRouteGeoJSON = useMemo(() => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: offRouteTrace.map(toLngLat) } }), [offRouteTrace]);

	const visiblePartyLocations = useMemo(
		() => (safePartyLocations.length ? safePartyLocations : safePartyLocation ? [safePartyLocation] : []).filter(isValidCoordinate),
		[safePartyLocations, safePartyLocation],
	);
	const cameraPoints = useMemo(() => [
		...normalizedRoute,
		...(safeStartPin ? [safeStartPin] : []),
		...(safeEndPin ? [safeEndPin] : []),
		...(safeUserLocation ? [safeUserLocation] : []),
		...visiblePartyLocations,
	], [normalizedRoute, safeEndPin, safeStartPin, safeUserLocation, visiblePartyLocations]);

	useEffect(() => {
		latestCameraPointsRef.current = cameraPoints;
	}, [cameraPoints]);

	const fitCameraToPoints = useCallback((points, duration = 850) => {
		fitPointsToCamera(points, cameraRef, duration);
	}, []);

	const mapStyleJSON = useMemo(
		() => JSON.stringify(buildMapStyle(TILE_STYLES[mapStyle].url)),
		[mapStyle]
	);

	useEffect(() => {
		if (!mapReady || initialFitDoneRef.current) return;
		const hasBothLiveLocations = safeUserLocation && visiblePartyLocations.length > 0;
		if (hasBothLiveLocations) {
			if (initialFitTimerRef.current) clearTimeout(initialFitTimerRef.current);
			fitCameraToPoints(cameraPoints);
			initialFitDoneRef.current = true;
			return;
		}
		if (!initialFitTimerRef.current) {
			initialFitTimerRef.current = setTimeout(() => {
				fitCameraToPoints(latestCameraPointsRef.current);
				initialFitDoneRef.current = true;
				initialFitTimerRef.current = null;
			}, 1800);
		}
	}, [cameraPoints, fitCameraToPoints, mapReady, safeUserLocation, visiblePartyLocations.length]);

	// bounds: [west, south, east, north], as returned by MapLibre's getBounds()/onRegionDidChange
	const fetchNearbyPlaces = useCallback((bounds) => {
		if (!bounds) return;
		const [minLng, minLat, maxLng, maxLat] = bounds;
		const center = { lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2 };
		const span = Math.max(maxLat - minLat, maxLng - minLng);

		const last = lastNearbyFetchRef.current;
		if (last) {
			const movedMeters = distanceMeters(last.center, center);
			const zoomRatio = last.span > 0 ? Math.max(span, last.span) / Math.min(span, last.span) : 1;
			// Hasn't moved or zoomed enough since the last request to be worth a new one — leave
			// whatever's already showing as-is.
			if (movedMeters <= NEARBY_REFETCH_MIN_DISTANCE_M && zoomRatio <= NEARBY_REFETCH_ZOOM_RATIO_THRESHOLD) return;
		}

		const cacheKey = `${Math.round(center.lat / NEARBY_CACHE_BUCKET_DEGREES)}:${Math.round(center.lng / NEARBY_CACHE_BUCKET_DEGREES)}`;
		const cached = nearbyCacheRef.current.get(cacheKey);
		if (cached) {
			setNearbyPlaces(cached);
			lastNearbyFetchRef.current = { center, span };
			return;
		}

		nearbyPlacesRequest({ minLat, minLng, maxLat, maxLng })
			.then(res => {
				const places = res.data?.data || [];
				setNearbyPlaces(places);
				lastNearbyFetchRef.current = { center, span };
				const cache = nearbyCacheRef.current;
				cache.set(cacheKey, places);
				if (cache.size > NEARBY_CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value);
			})
			.catch(() => {});
	}, []);

	const handleRegionDidChange = useCallback(e => {
		const bounds = e?.nativeEvent?.bounds;
		if (!bounds) return;
		if (nearbyDebounceRef.current) clearTimeout(nearbyDebounceRef.current);
		nearbyDebounceRef.current = setTimeout(() => fetchNearbyPlaces(bounds), NEARBY_FETCH_DEBOUNCE_MS);
	}, [fetchNearbyPlaces]);

	const nearbyGeoJSON = useMemo(() => ({
		type: 'FeatureCollection',
		features: nearbyPlaces.filter(isValidCoordinate).map(place => ({
			type: 'Feature',
			geometry: { type: 'Point', coordinates: [place.lng, place.lat] },
			// pre-shaped to presentation forms so MapLibre Native's own (unreliable) Arabic shaping is bypassed
			properties: { name: convertArabic(place.name || ''), importance: place.importance ?? 0 },
		})),
	}), [nearbyPlaces]);

	const pressPulseGeoJSON = useMemo(() => pressPulse && ({
		type: 'Feature',
		geometry: { type: 'Point', coordinates: [pressPulse.lng, pressPulse.lat] },
	}), [pressPulse]);

	const showPressPulse = (lng, lat) => {
		if (pressPulseTimeoutRef.current) clearTimeout(pressPulseTimeoutRef.current);
		setPressPulse({ lng, lat });
		pressPulseTimeoutRef.current = setTimeout(() => setPressPulse(null), PRESS_PULSE_DURATION_MS);
	};

	return (
		<View style={{ flex: 1 }}>
			<MapLibreMap
				ref={mapRef}
				style={{ flex: 1 }}
				mapStyle={mapStyleJSON}
				onDidFinishLoadingMap={() => {
					setMapReady(true);
					mapRef.current?.getBounds().then(fetchNearbyPlaces).catch(() => {});
				}}
				onDidFailLoadingMap={() => onMapError?.()}
				onRegionDidChange={handleRegionDidChange}
				onPress={e => {
					const [lng, lat] = e.nativeEvent?.lngLat || [];
					if (!isValidCoordinate({ lat, lng })) return;
					showPressPulse(lng, lat);
					onMapPress?.({ latitude: lat, longitude: lng });
				}}
			>
				<Camera ref={cameraRef} initialViewState={{ center: initialCenter, zoom: 13 }} />
				{mapReady && safeStartPin && (
					<ViewAnnotation key={`start-${safeStartPin.lat}-${safeStartPin.lng}`} lngLat={toLngLat(safeStartPin)} anchor='bottom'>
						<PinMarker color={colors.success} />
					</ViewAnnotation>
				)}

				{mapReady && safeEndPin && (
					<ViewAnnotation key={`end-${safeEndPin.lat}-${safeEndPin.lng}`} lngLat={toLngLat(safeEndPin)} anchor='bottom'>
						<PinMarker color={colors.error} />
					</ViewAnnotation>
				)}
				{mapReady && safeUserLocation && (
					<ViewAnnotation lngLat={toLngLat(safeUserLocation)} anchor='center'>
						<UserLocationMarker label={safeUserLocation.label || userLabel} />
					</ViewAnnotation>
				)}
				{mapReady && visiblePartyLocations.map(location => (
					<AnimatedPartyMarker key={location.userId || `${location.lat}:${location.lng}`} location={location} label={location.name || partyLabel} avatar={location.avatar || partyAvatar} />
				))}

				{mapReady && safeWaypoints.map((wp, i) => (
					<ViewAnnotation key={i} lngLat={toLngLat(wp)} anchor='bottom'>
						<PinMarker color={colors.primary} size={20} />
					</ViewAnnotation>
				))}
				{mapReady && normalizedRoute.length > 0 && (
					<GeoJSONSource id='routeSource' data={routeGeoJSON}>
						<Layer id='routeOutline' type='line' paint={{ 'line-color': '#111827', 'line-width': 10 }} />
						<Layer id='routeHalo' type='line' paint={{ 'line-color': '#ffffff', 'line-width': 7 }} />
						<Layer id='route' type='line' paint={{ 'line-color': colors.primary, 'line-width': 4 }} />
					</GeoJSONSource>
				)}
				{mapReady && traversedRoute.length > 1 && (
					<GeoJSONSource id='traversedRouteSource' data={traversedRouteGeoJSON}>
						<Layer id='traversedRouteOutline' type='line' paint={{ 'line-color': '#111827', 'line-width': 11 }} />
						<Layer id='traversedRouteHalo' type='line' paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
						<Layer id='traversedRoute' type='line' paint={{ 'line-color': colors.success, 'line-width': 5 }} />
					</GeoJSONSource>
				)}
				{mapReady && offRouteTrace.length > 1 && (
					<GeoJSONSource id='offRouteSource' data={offRouteGeoJSON}>
						<Layer id='offRouteOutline' type='line' paint={{ 'line-color': '#111827', 'line-width': 11 }} />
						<Layer id='offRouteHalo' type='line' paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
						<Layer id='offRoute' type='line' paint={{ 'line-color': colors.error, 'line-width': 5 }} />
					</GeoJSONSource>
				)}

				{mapReady && nearbyPlaces.length > 0 && (
					<GeoJSONSource id='nearbyPlacesSource' data={nearbyGeoJSON}>
						<Layer
							id='nearbyPlacesCircleRegular'
							type='circle'
							minzoom={REGULAR_MARKER_MIN_ZOOM}
							filter={REGULAR_FILTER}
							paint={{
								'circle-radius': 3,
								'circle-color': colors.warning,
								'circle-stroke-color': '#111827',
								'circle-stroke-width': 1.5,
							}}
						/>
						<Layer
							id='nearbyPlacesCircleImportant'
							type='circle'
							minzoom={IMPORTANT_MARKER_MIN_ZOOM}
							filter={IMPORTANT_FILTER}
							paint={{
								'circle-radius': 6,
								'circle-color': colors.warning,
								'circle-stroke-color': '#111827',
								'circle-stroke-width': 2,
							}}
						/>
						<Layer
							id='nearbyPlacesLabelRegular'
							type='symbol'
							minzoom={REGULAR_LABEL_MIN_ZOOM}
							filter={REGULAR_FILTER}
							layout={{
								'text-field': ['get', 'name'],
								'text-font': LABEL_FONT,
								'text-size': 12,
								'text-offset': [0, 1.2],
								'text-anchor': 'top',
							}}
							paint={{
								'text-color': '#ffffff',
								'text-halo-color': '#000000',
								'text-halo-width': 1.2,
							}}
						/>
						<Layer
							id='nearbyPlacesLabelImportant'
							type='symbol'
							minzoom={IMPORTANT_LABEL_MIN_ZOOM}
							filter={IMPORTANT_FILTER}
							layout={{
								'text-field': ['get', 'name'],
								'text-font': LABEL_FONT,
								'text-size': 13,
								'text-offset': [0, 1.2],
								'text-anchor': 'top',
							}}
							paint={{
								'text-color': '#ffffff',
								'text-halo-color': '#000000',
								'text-halo-width': 1.2,
							}}
						/>
					</GeoJSONSource>
				)}

				{mapReady && pressPulse && (
					<GeoJSONSource id='pressPulseSource' data={pressPulseGeoJSON}>
						<Layer
							id='pressPulseCircle'
							type='circle'
							paint={{
								'circle-radius': [
									'interpolate', ['exponential', 2], ['zoom'],
									0, 0,
									20, metersToPixelsAtMaxZoom(PRESS_PULSE_RADIUS_M, pressPulse.lat),
								],
								'circle-color': colors.primary,
								'circle-opacity': 0.15,
								'circle-stroke-color': colors.primary,
								'circle-stroke-width': 2,
								'circle-stroke-opacity': 0.5,
							}}
						/>
					</GeoJSONSource>
				)}
			</MapLibreMap>

			{tourId ? (
				<TourTarget tourId={tourId} targetId='mapStyle' asChild>
					<MapControlButton
						onPress={() => setIsModalVisible(true)}
						accessibilityLabel='طبقات الخريطة'
						style={{ position: 'absolute', top: mapControlsTop, end: 12 }}
					>
						<Ionicons name='layers' size={20} color={colors.textPrimary} />
					</MapControlButton>
				</TourTarget>
			) : (
				<MapControlButton
					onPress={() => setIsModalVisible(true)}
					accessibilityLabel='طبقات الخريطة'
					style={{ position: 'absolute', top: mapControlsTop, end: 12 }}
				>
					<Ionicons name='layers' size={20} color={colors.textPrimary} />
				</MapControlButton>
			)}

			<MapControlButton
				onPress={onLocateMe ? async () => {
					const point = await onLocateMe();
					if (isValidCoordinate(point)) cameraRef.current?.easeTo({ center: toLngLat(point), zoom: 14.5, duration: 600 });
				} : recenter}
				accessibilityLabel='إعادة توسيط الخريطة'
				style={{ position: 'absolute', top: mapControlsTop + 56, start: 12 }}>
				<Ionicons name='locate' size={20} color={colors.primary} />
			</MapControlButton>

			<MapStyleModal
				isModalVisible={isModalVisible}
				currentStyle={mapStyle}
				onSelect={handleSelectStyle}
				onClose={() => setIsModalVisible(false)}
			/>
		</View>
	);
};

export default function TripRouteMap(props) {
	const [attempt, setAttempt] = useState(0);
	const [mapFailed, setMapFailed] = useState(false);
	const retry = () => {
		setMapFailed(false);
		setAttempt(value => value + 1);
	};
	const retryAfterClearingDraft = async () => {
		const cleared = await props.onClearDraft?.();
		if (cleared !== false) retry();
	};
	const fallback = (
		<MapErrorFallback
			onRetry={retry}
			onClearDraftAndRetry={props.onClearDraft ? retryAfterClearingDraft : undefined}
		/>
	);
	if (mapFailed) return fallback;
	return (
		<MapErrorBoundary key={attempt} resetKey={attempt} fallback={fallback}>
			<TripRouteMapContent {...props} onMapError={() => setMapFailed(true)} />
		</MapErrorBoundary>
	);
}