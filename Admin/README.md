# Getting Started with Create React App

## Admin dashboard

Configure `REACT_APP_API_URL` to the backend API base (including `/api`), then sign in with an existing user whose role is `ADMIN` at `POST /api/admin/auth/login`. The dashboard provides pending-driver reviews, wallet request decisions, report review, suggested-location review, special coupon issuance, recharge settings, and withdrawal fee configuration.

If the admin UI is unavailable, the pending-driver endpoints can be used directly:

```powershell
$login = Invoke-RestMethod -Method Post -Uri "$env:API_URL/admin/auth/login" -ContentType "application/json" -Body (@{ phone = $env:ADMIN_PHONE; password = $env:ADMIN_PASSWORD } | ConvertTo-Json)
$token = $login.data.token
Invoke-RestMethod -Method Get -Uri "$env:API_URL/admin/drivers/pending" -Headers @{ Authorization = "Bearer $token" }
Invoke-RestMethod -Method Patch -Uri "$env:API_URL/admin/drivers/$env:DRIVER_ID/review" -Headers @{ Authorization = "Bearer $token" } -ContentType "application/json" -Body '{"decision":"ACTIVE"}'
```

For emergency manual approval only, first verify all KYC documents in the `Car` and `User` records, then run:

```sql
UPDATE "User"
SET "accountStatus" = 'ACTIVE', "isOnline" = false
WHERE "id" = '<driver-id>' AND "role" = 'DRIVER' AND "accountStatus" = 'PENDING';
```

Legacy pending withdrawals with insufficient reserved balance are recorded for manual review by the `20261201003000_reserve_legacy_withdrawals` migration:

If the previous reservation build (which reserved funds when a withdrawal was requested but did not yet have the `reserved` column) was deployed, run this pre-step before `prisma migrate deploy`. Replace `<deploy timestamp>` with that build's deployment timestamp:

```sql
UPDATE "WithdrawalRequest"
SET reserved=true, "reservedAmount"=amount
WHERE status='PENDING' AND "createdAt" >= '<deploy timestamp>';
```

```sql
SELECT "userId", "withdrawalRequestId", "requestedAmount", "availableBalance", "createdAt"
FROM "WithdrawalReservationShortfall"
ORDER BY "createdAt", "userId";
```

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in your browser.

The page will reload when you make changes.\
You may also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can't go back!**

If you aren't satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you're on your own.

You don't have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn't feel obligated to use this feature. However we understand that this tool wouldn't be useful if you couldn't customize it when you are ready for it.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

### Code Splitting

This section has moved here: [https://facebook.github.io/create-react-app/docs/code-splitting](https://facebook.github.io/create-react-app/docs/code-splitting)

### Analyzing the Bundle Size

This section has moved here: [https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size](https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size)

### Making a Progressive Web App

This section has moved here: [https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app](https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app)

### Advanced Configuration

This section has moved here: [https://facebook.github.io/create-react-app/docs/advanced-configuration](https://facebook.github.io/create-react-app/docs/advanced-configuration)

### Deployment

This section has moved here: [https://facebook.github.io/create-react-app/docs/deployment](https://facebook.github.io/create-react-app/docs/deployment)

### `npm run build` fails to minify

This section has moved here: [https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify](https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify)
