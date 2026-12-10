import { describe, expect, jest, test } from '@jest/globals'
import { fitCameraToPoints } from './mapUtils'

const makeCameraRef = () => ({
	current: {
		jumpTo: jest.fn(),
		easeTo: jest.fn(),
		flyTo: jest.fn(),
		fitBounds: jest.fn(),
		zoomTo: jest.fn(),
		setStop: jest.fn(),
	},
})

describe('fitCameraToPoints with MapLibre v11 camera methods', () => {
	test('does nothing when there are no valid points', () => {
		const cameraRef = makeCameraRef()

		fitCameraToPoints([], cameraRef)

		expect(cameraRef.current.easeTo).not.toHaveBeenCalled()
		expect(cameraRef.current.fitBounds).not.toHaveBeenCalled()
	})

	test('eases to a single valid point', () => {
		const cameraRef = makeCameraRef()

		fitCameraToPoints([{ lat: 31.2, lng: 29.9 }], cameraRef, 500)

		expect(cameraRef.current.easeTo).toHaveBeenCalledWith({
			center: [29.9, 31.2],
			zoom: 14,
			duration: 500,
		})
		expect(cameraRef.current.fitBounds).not.toHaveBeenCalled()
	})

	test('fits bounds around multiple valid points', () => {
		const cameraRef = makeCameraRef()

		fitCameraToPoints([
			{ lat: 31, lng: 30 },
			{ lat: 31.5, lng: 30.5 },
			{ lat: 31.4, lng: 30.3 },
		], cameraRef)

		expect(cameraRef.current.fitBounds).toHaveBeenCalledWith([30, 31, 30.5, 31.5], {
			padding: { top: 100, right: 72, bottom: 300, left: 72 },
			duration: 850,
			easing: 'ease',
		})
		expect(cameraRef.current.easeTo).not.toHaveBeenCalled()
	})
})
