# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Conventions

SafeAreaView / useSafeAreaInsets / SafeAreaProvider are ALWAYS imported from 'react-native-safe-area-context'. Use SafeAreaView from that package with explicit edges (e.g. edges={['top','bottom']}) on every full screen; screens inside the tab navigator must also add the tab bar space (useTabBarSpace).

The app uses real RTL: use `row` for reading-order layouts, never `row-reverse` / `flex-row-reverse`, and use logical `start` / `end` and `marginStart` / `marginEnd` / `paddingStart` / `paddingEnd` instead of physical-side layout props. Keep LTR direction only for OTP boxes, phone digits, and numeric inputs.

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.

## Manual client trip tracking check

1. Sign in on a client device and an approved driver device, create a trip, and accept it from the driver.
2. Verify the client sees the booked trip and can leave and re-enter tracking with **تتبع الرحلة**.
3. Start the trip from the driver device; verify the client updates to started and shows the live driver location.
4. End the trip from the driver device; verify the client sees the completed state, the required rating prompt appears, and location sharing stops after rating.
5. Repeat with the driver cancelling a booked trip; verify the client sees the cancellation alert and returns Home with a fresh pending trip state.

## Manual OTP and RTL check

1. Launch the client and driver development builds. On first launch, confirm the app reloads at most once to apply RTL, then opens with right-to-left layout on later launches.
2. Open sign-up and verify name, username, phone, email, referral code, and password fields use the expected keyboards. Use the keyboard Next/Done actions to move through the form without dismissing it.
3. Open forgot password, request a code, and verify resend remains disabled during the 60-second countdown. Request again after the countdown and confirm the server's cooldown response shows a countdown.
4. Enter an OTP using both Arabic-Indic and Latin digits. Confirm digits are normalized, wrong codes show attempts remaining, and a valid code opens the password-reset screen.
5. Try five incorrect codes and verify the code locks and cannot be reused. Request a fresh code and confirm a successful password reset returns to login.
6. Sign in with the new password, then repeat the reset flow from the authenticated account screen. Verify errors remain visible, the keyboard does not obscure the submit action, and every numeric field accepts Arabic-Indic digits.

## Manual theme, keyboard, trip, chat, and leaderboard regression check

1. Switch through VernaDark, NightRide, DesertMocha, and VernaLight. Check that field backgrounds contrast with their cards and placeholder text is readable.
2. Open each long form (sign-up, KYC upload, profile editing, support, password changes, wallet requests, trip booking details, trip rating, login, and password recovery). Focus the first field and scroll down while the keyboard is open. The keyboard must stay open and every field must be reachable above it.
3. Send a driver offer. Confirm the driver returns to Home with **تم إرسال عرضك**, and that the destination screen fills the display without a half-black background.
4. Accept an offer as the client. Confirm the driver sees the full trip map and both parties' markers instead of a blank gray screen.
5. Try to end a booked trip as the driver and confirm it is rejected. Start and then end it; confirm both parties reach TripRating from the app and from a tapped completion notification.
6. Keep both phones stationary during an active trip. Confirm each party sees the other party's labeled marker; check the back and map-layer controls do not overlap the status bar.
7. Send and receive chat messages. Confirm the Chats tab shows the conversation and unread badge, and that tapping a chat notification or a Notifications-list item opens the matching trip chat.
8. Check the client and driver leaderboards. Confirm names, @usernames, trip counts, and the current user's rank display correctly.

## Manual map and RTL regression check

1. Open Suggest Place. Confirm the map loads, tapping moves the pin, dragging the pin updates its location, and the back/layers controls stay level above the status bar.
2. Open Request Trip, choose a start point, close and reopen the app, and confirm the draft restores without a gray map. Verify the back and layers controls are the same size and share a top row.
3. Check Driver Home, client Home, Request Trip, Trip Tracking, Chats, Notifications, and Profile in both light and dark themes. Confirm headers, icons, labels, and actions follow the same reading-start alignment in RTL.
