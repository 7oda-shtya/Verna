import { SERVER_ORIGIN } from '../../../api/client'

export const TILE_STYLES = {
	standard: {
		url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
		title: 'الخريطة العادية',
		color: '#2563eb',
		icon: 'map',
	},
	satellite: {
		url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
		title: 'قمر صناعي',
		color: '#9333ea',
		icon: 'satellite-variant',
	},
	terrain: {
		url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
		title: 'تضاريس',
		color: '#16a34a',
		icon: 'image-filter-hdr',
	},
	dark: {
		url: 'https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
		title: 'الوضع الداكن',
		color: '#3f3f46',
		icon: 'moon',
	},
}

// Self-hosted glyphs provide complete Arabic coverage.
export const GLYPHS_URL = `${SERVER_ORIGIN}/fonts/{fontstack}/{range}.pbf`

export const buildMapStyle = tileUrl => ({
	version: 8,
	glyphs: GLYPHS_URL,
	sources: { baseTiles: { type: 'raster', tiles: [tileUrl], tileSize: 256 } },
	layers: [{ id: 'baseLayer', type: 'raster', source: 'baseTiles' }],
})
