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
7. In the app, sign in, then open **Settings > Integrations > Gmail & Drive** and choose **Connect Google**.

## Good to know
- While the Google project is in "Testing" mode, Google signs you out every 7 days. Tap Connect again. Making it permanent needs Google's app verification, because reading Gmail is a restricted permission.
- Gmail access is read-only. Drive backups go to a hidden app folder that only SpendSense can open.
- Keep `android-debug.keystore` in the repository. If it changes, the SHA-1 changes and Google sign-in stops working.
- Imported emails are drafts you confirm first. Bank alerts are preselected; other receipts are unticked because the amount may be wrong.

## Sign in with Google and share Split with friends (no extra setup)
It uses the same client ID and Google project as above.
- **Continue with Google** on the sign-in screen opens your Google account and signs you into the matching SpendSense account. The first time, it creates one. To use Google with an account you already have, sign in normally and go to Settings > Security > Google sign-in > Link.
- **Share a Split group:** Split > open a group > enter your friend's Google email > Share. The app saves the group as a small file in your Google Drive ("SpendSense split - group name") and shares it with that email. Your friend opens Split > **Find groups shared with me** > tap the group, then picks their name under **I am**. Changes appear on both phones within about 15 seconds.
- Add every friend's Gmail under **Audience / Test users** in the consent screen while the project is in Testing mode, otherwise Google blocks them.
- Sharing asks for full Google Drive access, because Google only lets an app open a shared file with that permission. The app only touches files named "SpendSense split - ...". Google shows an "unverified app" warning in Testing mode: choose Advanced, then continue.
- If two people save at the very same moment, the app re-reads the newest copy first, so edits are merged and not lost. Deleting an entry at the same instant as someone else edits it can bring it back; delete it again.

## Everyone in the group keeps the same Split (v9.1)
- In the group, open **Members** and type each person's Google email next to their name, then tap **Share group with these members**. Do this once.
- Each friend installs the same APK, signs in, and taps **Connect Google** on the Split page once. After that the group appears on their phone by itself and "YOU" is already set to their name.
- From then on every phone can add, edit, delete and settle. A change shows on your own phone immediately and reaches everyone else within about 8 seconds while their app is open. If someone is offline, their changes wait on their phone and go out when they reconnect.
- When someone else changes something you see a short message, for example "Goa Trip: Ravi added Hotel ₹9,000". The Activity list keeps the full history with names.
- If two people save at the same instant, each phone notices a change that got overwritten and sends it again, so nothing is lost.
- Phones whose app is closed update the next time the app is opened. Pop-up notifications while the app is closed would need a server and are not included.
- Add every friend's Gmail under Test users on the Google consent screen while the project is in Testing mode.
