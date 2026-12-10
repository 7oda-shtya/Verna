export const isValidCoordinate = point => {
	const lat = Number(point?.lat)
	const lng = Number(point?.lng)
	return point?.lat !== null && point?.lat !== undefined && point?.lat !== '' && point?.lng !== null && point?.lng !== undefined && point?.lng !== ''
		&& Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
}

export const toLngLat = point => [Number(point.lng), Number(point.lat)]

export const fitCameraToPoints = (points, cameraRef, duration = 850) => {
	const validPoints = points.filter(isValidCoordinate)
	if (!validPoints.length) return
	if (validPoints.length === 1) {
		cameraRef.current?.easeTo({ center: toLngLat(validPoints[0]), zoom: 14, duration })
		return
	}

	const lngs = validPoints.map(point => Number(point.lng))
	const lats = validPoints.map(point => Number(point.lat))
	let west = Math.min(...lngs)
	let east = Math.max(...lngs)
	let south = Math.min(...lats)
	let north = Math.max(...lats)
	if (west === east) { west -= 0.001; east += 0.001 }
	if (south === north) { south -= 0.001; north += 0.001 }
	cameraRef.current?.fitBounds([west, south, east, north], {
		padding: { top: 100, right: 72, bottom: 300, left: 72 },
		duration,
		easing: 'ease',
	})
}
