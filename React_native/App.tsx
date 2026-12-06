import './src/global.css';
import { useEffect, useState } from 'react';
import { I18nManager } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Provider, useDispatch, useSelector } from 'react-redux';
import * as Updates from 'expo-updates';
import store from './src/redux/store';
import RootNavigator from './src/navigation/RootNavigator';
import { loadTheme } from './src/redux/slices/client/themeSlice';
import usePushNotifications from './src/client/hooks/usePushNotifications';
import SplashAnimation from './src/shared/components/SplashAnimation';
import { TourBootstrap, TourOverlay, TourProvider } from './src/tour';
import * as SplashScreen from 'expo-splash-screen';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import ErrorBoundary from './src/shared/components/ErrorBoundary';
import { useTheme } from './src/theme/useTheme';

const restoreSession = process.env.APP_VARIANT === 'driver'
	? require('./src/redux/slices/driver/authSlice').restoreSession
	: require('./src/redux/slices/client/authSlice').restoreSession;
const RTL_RELOAD_ATTEMPTED_KEY = 'app.rtlReloadAttempted';

SplashScreen.preventAutoHideAsync();

function AppContent() {
	const dispatch = useDispatch<any>();
	const sessionChecked = useSelector((state: any) => state.auth.sessionChecked);
	const isAuthenticated = useSelector((state: any) => state.auth.isAuthenticated);
	const { theme } = useTheme();
	usePushNotifications(isAuthenticated);

	const [showSplash, setShowSplash] = useState(true);
	const [rtlReady, setRtlReady] = useState(false);

	useEffect(() => {
		let mounted = true;
		const ensureRtl = async () => {
			I18nManager.allowRTL(true);
			if (I18nManager.isRTL) {
				await AsyncStorage.removeItem(RTL_RELOAD_ATTEMPTED_KEY);
				if (mounted) setRtlReady(true);
				return;
			}

			I18nManager.forceRTL(true);
			const alreadyAttempted = await AsyncStorage.getItem(RTL_RELOAD_ATTEMPTED_KEY);
			if (alreadyAttempted) {
				console.warn('RTL is enabled but has not taken effect after the previous reload attempt.');
				if (mounted) setRtlReady(true);
				return;
			}

			await AsyncStorage.setItem(RTL_RELOAD_ATTEMPTED_KEY, 'true');
			try {
				await Updates.reloadAsync();
			} catch (error) {
				console.warn('Could not reload the app to apply RTL settings.', error);
				if (mounted) setRtlReady(true);
			}
		};

		ensureRtl().catch(error => {
			console.error('Failed to initialize RTL settings.', error);
			if (mounted) setRtlReady(true);
		});

		return () => {
			mounted = false;
		};
	}, []);

	useEffect(() => {
		dispatch(restoreSession());
		dispatch(loadTheme());
	}, [dispatch]);

	useEffect(() => {
		if (rtlReady) SplashScreen.hideAsync();
	}, [rtlReady]);

	if (!rtlReady) return null;

	return (
		<TourProvider>
			<TourBootstrap enabled={sessionChecked && !showSplash} />

			{/* بيتركب على طول تحت السبلاش، عشان لما يختفي يبقى فيه محتوى جاهز يظهر فوراً */}
			<ErrorBoundary theme={theme}>
				<RootNavigator />
			</ErrorBoundary>

			<TourOverlay />

			{showSplash && (
				<SplashAnimation
					ready={sessionChecked}
					onFinished={() => setShowSplash(false)}
				/>
			)}
		</TourProvider>
	);
}

export default function App() {
	return (
		<KeyboardProvider>
			<SafeAreaProvider>
				<Provider store={store}>
					<AppContent />
				</Provider>
			</SafeAreaProvider>
		</KeyboardProvider>
	);
}