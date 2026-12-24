import React from 'react'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import DriverTabs from './DriverTabs'
import TripDetails from '../driver/screens/TripDetails'
import ActiveTrip from '../driver/screens/ActiveTrip'
import KycUpload from '../driver/screens/KycUpload'
import DriverEditProfile from '../driver/screens/DriverEditProfile'
import DriverChangePassword from '../driver/screens/DriverChangePassword'
import DriverTripHistory from '../driver/screens/DriverTripHistory'
import Support from '../client/screens/Support'
import ForgotPasswordScreen from '../shared/screens/ForgotPasswordScreen'
import WalletRequests from '../client/screens/WalletRequests'
import TripChatScreen from '../shared/screens/TripChatScreen'
import DriverPushNotificationListener from '../driver/components/DriverPushNotificationListener'
import TripRatingScreen from '../shared/screens/TripRatingScreen'
import ErrorBoundary from '../shared/components/ErrorBoundary'
import { useTheme } from '../theme/useTheme'
import { navigationRef } from './navigationRef'

const Stack = createNativeStackNavigator()

const DriverNavigator = () => {
	const { theme } = useTheme()

	return (
	<>
		<DriverPushNotificationListener />
		<Stack.Navigator
			screenOptions={{ headerShown: false }}
			screenLayout={({ children }) => (
				<ErrorBoundary theme={theme} onBack={() => { if (navigationRef.isReady() && navigationRef.canGoBack()) navigationRef.goBack() }}>
					{children}
				</ErrorBoundary>
			)}
		>
			<Stack.Screen name='DriverTabs' component={DriverTabs} />
			<Stack.Screen name='TripDetails' component={TripDetails} options={{ animation: 'slide_from_right' }} />
			<Stack.Screen name='ActiveTrip' component={ActiveTrip} options={{ animation: 'slide_from_right' }} />
			<Stack.Screen name='KycUpload' component={KycUpload} options={{ animation: 'slide_from_right' }} />
			{/*
			  New: none of these five were reachable from the driver app before — the gear
			  icon/settings drawer on DriverProfile now links into DriverEditProfile,
			  DriverChangePassword, DriverTripHistory, and Support; AccountPasswordReset is
			  the same shared screen the client app registers under that name, reused here so
			  DriverChangePassword's flow and driver login's "forgot password" both have
			  somewhere to go.
			*/}
			<Stack.Screen name='DriverEditProfile' component={DriverEditProfile} options={{ animation: 'slide_from_right' }} />
			<Stack.Screen name='DriverChangePassword' component={DriverChangePassword} options={{ animation: 'slide_from_right' }} />
			<Stack.Screen name='DriverTripHistory' component={DriverTripHistory} options={{ animation: 'slide_from_right' }} />
			<Stack.Screen name='Support' component={Support} options={{ animation: 'slide_from_right' }} />
			<Stack.Screen name='AccountPasswordReset' component={ForgotPasswordScreen} initialParams={{ accountMode: true }} options={{ animation: 'slide_from_right' }} />
			<Stack.Screen name='WalletRequests' component={WalletRequests} options={{ animation: 'slide_from_right' }} />
			<Stack.Screen name='TripChat' component={TripChatScreen} options={{ headerShown: false }} />
			<Stack.Screen name='TripRating' component={TripRatingScreen} options={{ animation: 'slide_from_right' }} />
		</Stack.Navigator>
	</>
	)
}

export default DriverNavigator