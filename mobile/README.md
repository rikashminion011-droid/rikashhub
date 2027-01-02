# My Hub for Android

A native Android app (Capacitor) for https://rikashhub.vercel.app. The pages load from the live site; this project adds the phone's part:

- reminders and schedule alerts set as phone alarms, so they ring while the app is closed (`src/features/native-app` in the website hands them over)
- home-screen widgets for payments, food, balances, Monthly Due and sleep (what the last two show is chosen in Settings › Monthly Due and Settings › Sleep Tracker) (`Widgets.java`, `EntryActivity.java`), which save through the website's `/api/app` with the app's own sign-in; the payment box (`PaymentActivity.java`) shows the website's own Quick Entry form at `/quick-pay/box`
- a bank SMS shared to My Hub opens the payment box with the amount, day and bank filled in; the website reads it on the phone (`src/features/quick-pay/payment-sms.ts`) and it is never sent anywhere. The app must not ask to read SMS or notifications: Play Protect then blocks its file
- reminders with Completed, Decline and Snooze (`Reminders.java`): a notification with buttons, and a box (`ReminderActivity.java`) when it is tapped or the screen is off or locked; it vibrates for about five seconds
- challenge notifications with a Done button (`Challenges.java`), set in Settings › Challenges on the website
- App Lock (`AppLock.java`): the whole app or chosen pages are covered until the phone confirms its owner by fingerprint, face, PIN or pattern; chosen in Settings › App Lock and kept on the phone
- reading aloud with the phone's own voices (`Speaker.java`) and voice typing through the phone's own box, for the AI Reading Lounge
- the Back button, icon shortcuts, saving files to Downloads, bars in the page's colour, a screen for no internet

`www/hub.js` runs before each page. `android/app/src/main/java` holds the native code. Android 10 or later.

## Build

Needs JDK 21 (`JAVA_HOME`) and the Android SDK (`ANDROID_HOME`).

    npm ci
    npx cap sync android
    cd android && ./gradlew assembleRelease

Set `HUB_KEYSTORE_PROPERTIES` to the signing details file, which is kept outside this repository. Every update must be signed with the same key and have a higher `versionCode` (`android/app/build.gradle`).
