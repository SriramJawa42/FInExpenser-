# Get SpendSense as an Android app (APK)

An APK has to be built with the Android toolkit, which is not available on your PC by default.
Use one of these. Option 1 builds it for you in the cloud, free, with no Android tools to install.

## Option 1: GitHub builds the APK for you (recommended)
1. Double-click `publish-to-github.bat`. It clones your repository, copies this project in (folders intact), commits and pushes.
   Sign in to GitHub in the window that opens. Afterwards GitHub must show the folders `src`, `public`, `scripts`, `.github`.
2. On GitHub open your repository, then the **Actions** tab, then **Build Android APK**, then **Run workflow**.
   (It also runs by itself on every push to `main`.) The first build takes about 8 to 10 minutes.
3. Open the finished run and download the artifact **SpendSense-apk** at the bottom. Unzip it to get `app-debug.apk`.
4. Send `app-debug.apk` to your phone (USB, Google Drive, email or WhatsApp) and open it.
   Android asks you to allow "Install unknown apps" for the app you opened it from. Allow it once.
   Google Play Protect may warn about an unknown developer. This is expected for a personal build: choose Install anyway.

## Option 2: no GitHub, from your live website
1. Deploy to Vercel (`deploy-to-vercel.bat`) so you have an `https://....vercel.app` address.
2. Open https://www.pwabuilder.com, enter that address, choose **Package for stores**, then **Android**, then download.
   The zip contains a signed APK for installing directly. It opens your website inside an app shell, so it needs internet.

## Option 3: Android Studio on your PC
Install Node 22 and Android Studio, then in this folder:
```
npm install
npm run build
npx cap add android
npm run android:prepare
npx cap sync android
npm run android:open
```
In Android Studio choose Build, Build APK(s).

## What is different inside the APK
- Scanning works offline in English (engine bundled). Other languages download a language pack once. AI reading needs your server address (Advisor settings).
- Daily reminders work (Android notification permission is requested).
- Exports (CSV, backups, receipt images) open the Android share sheet so you can save them to Files, Drive or WhatsApp.
- The PDF button is hidden (Android's web view cannot print). Use CSV instead.
- Data lives only on that phone. Use Settings, General, Backup JSON to move it.
- This is a debug-signed APK for your own use. It is not suitable for the Play Store.

## Voice and fingerprint (v7.1)
- Voice entry in the app uses the phone's speech recogniser and asks for microphone permission the first time. The RECORD_AUDIO permission is added by `npm run android:prepare`.
- Fingerprint sign-in: sign in with your password once, then Settings > Security > Fingerprint sign-in. The sign-in screen and the app lock then offer your fingerprint. The password and PIN always still work.
- Gmail & Drive now lives in Settings > Integrations (the floating mail button is gone).
- After pulling these changes run `npm install` so the two new plugins are added, then rebuild the APK.

## Split (v7.2)
- Split shows the total group spend, each member's spend with a percentage bar, and a member filter (tap a name) that shows that person's total, share of the group and their own entries.
- The dashboard has a Split card (total shared spend, your balance per group) and Split is in the main navigation.

## Google sign-in and shared Split (v7.4)
- "Continue with Google" on the sign-in screen, and live shared Split groups through Google Drive. Setup notes are at the end of GOOGLE_SETUP.md. Firebase is not used.

## New look and smarter AI (v8)
- New logo and app icons (rising bars with an AI sparkle), a refreshed colour theme, floating bottom bar and quick-action tiles on Home. After pulling, run `npm install` (adds the text-to-speech plugin) and rebuild the APK so the new icon is generated.
- The bar on Home and the AI chat now do four things: answer questions about your own spending ("how much did I spend on food this month?"), calculate (EMI, SIP, FD, GST, discount, savings goal, split a bill, 50/30/20, plain sums such as "5 lakh * 2"), open the Add form from "add coffee 120", and give advice.
- Tap the mic to speak. Turn on the speaker icon in the chat header to hear answers read aloud.
- Everything above runs on the phone. The optional AI server (ADVISOR.md) is still used for open-ended advice when it is set up.

## Split upgrade (v9)
- Unequal splits: equally, exact amounts, percent or shares. Rounding never loses a paisa.
- Edit any expense, pick a category and date. Deleting is soft: tap Undo, or open Deleted at the bottom of History to restore.
- Lock a group to freeze expenses (you can still settle up). Every change is kept in an Activity log with who made it.
- Settle up: fewest payments, part payments, one-tap UPI pay links (add each person's UPI ID), Mark paid, share summary, and CSV export of expenses or the summary.
- All of this is also stored in the shared Drive copy, so friends see the same lock, history and UPI IDs.
