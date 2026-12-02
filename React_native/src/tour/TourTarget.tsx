import React, { cloneElement, isValidElement, useCallback, useEffect } from 'react';
import { UIManager, View, type LayoutChangeEvent, type PressableProps, type ViewProps, type ViewStyle } from 'react-native';
import type { TourId } from './tourConstants';
import { useTour } from './TourContext';

type TourTargetProps = {
	tourId: TourId;
	targetId: string;
	children: React.ReactElement<TourTargetChildProps>;
	asChild?: boolean;
	style?: ViewStyle;
};

type TourTargetChildProps = Pick<ViewProps, 'onLayout' | 'collapsable'> & {
	style?: ViewProps['style'] | PressableProps['style'];
};

export const useTourTarget = (tourId: TourId, targetId: string) => {
	const { registerTarget, unregisterTarget } = useTour();

	const measure = useCallback((target: number) => {
		requestAnimationFrame(() => {
			UIManager.measureInWindow(target, (x, y, width, height) => {
				if (width > 0 && height > 0) {
					registerTarget(tourId, targetId, { x, y, width, height });
				}
			});
		});
	}, [registerTarget, targetId, tourId]);

	useEffect(() => {
		return () => unregisterTarget(tourId, targetId);
	}, [targetId, tourId, unregisterTarget]);

	const onLayout = useCallback((event: LayoutChangeEvent) => {
		const target = Number(event.target);
		if (Number.isFinite(target)) measure(target);
	}, [measure]);

	return { onLayout };
};

export const TourTarget = ({ tourId, targetId, children, asChild = false, style }: TourTargetProps) => {
	const { onLayout } = useTourTarget(tourId, targetId);

	if (asChild && isValidElement(children)) {
		const childStyle = children.props.style;
		return cloneElement(children, {
			onLayout: (event: LayoutChangeEvent) => {
				children.props.onLayout?.(event);
				onLayout(event);
			},
			collapsable: false,
			style: typeof childStyle === 'function'
				? state => [childStyle(state), style]
				: [childStyle, style],
		});
	}

	return (
		<View collapsable={false} onLayout={onLayout} style={style}>
			{children}
		</View>
	);
};
