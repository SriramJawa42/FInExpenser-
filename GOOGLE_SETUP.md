# Gmail import and Google Drive backup: one-time setup (about 10 minutes, free)

The app signs in with Google directly. You need your own "OAuth client ID" so Google knows this app is yours.

1. Open https://console.cloud.google.com and create a project (any name, for example SpendSense).
2. **APIs & Services, Library**: enable **Gmail API** and **Google Drive API**.
3. **APIs & Services, OAuth consent screen**: choose External, fill in the app name and your email.
   Under **Audience / Test users**, add your own Gmail address (and anyone else who will use the app).
4. **APIs & Services, Credentials, Create credentials, OAuth client ID**:
   - Application type: **Android**
   - Package name: `app.spendsense.mobile`
   - SHA-1 certificate fingerprint: `1A:80:12:81:47:D2:33:A5:95:61:15:40:FA:51:96:B6:FD:6A:53:06`
     (this is the key stored in `android-debug.keystore`; the GitHub build prints the same value)
   - Open **Advanced settings** and turn on **Enable custom URI scheme**.
5. Copy the Client ID (ends in `.apps.googleusercontent.com`) into `google.config.json`:
   ```
   { "clientId": "1234567890-abcdefg.apps.googleusercontent.com" }
   ```
6. Push to GitHub (`publish-to-github.bat`), run **Build Android APK**, install the new APK.
7. In the app, sign in, then tap the round mail button (bottom left) and choose **Connect Google**.

## Good to know
- While the Google project is in "Testing" mode, Google signs you out every 7 days. Tap Connect again. Making it permanent needs Google's app verification, because reading Gmail is a restricted permission.
- Gmail access is read-only. Drive backups go to a hidden app folder that only SpendSense can open.
- Keep `android-debug.keystore` in the repository. If it changes, the SHA-1 changes and Google sign-in stops working.
- Imported emails are drafts you confirm first. Bank alerts are preselected; other receipts are unticked because the amount may be wrong.
