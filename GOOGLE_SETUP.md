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

## Sign in with Google (no extra setup)
It uses the same client ID and Google project as above.
- **Continue with Google** on the sign-in screen opens your Google account and signs you into the matching SpendSense account. The first time, it creates one. To use Google with an account you already have, sign in normally and go to Settings > Security > Google sign-in > Link.

## Split groups use WhatsApp, not Google (v9.2)
Split no longer uses Google Drive or Gmail. Nothing in Split needs a Google account or any Google setup.
- **Link your WhatsApp group (optional):** in WhatsApp open the group, tap its name, then **Invite via link > Copy link**. In Split, open the group and paste it under **WhatsApp group**. The **Open group chat** button then takes you straight to that chat.
- **Send to the group:** **Send balances** (and the **WhatsApp** button next to Share) opens WhatsApp with the balances written out. Pick your group chat and tap Send. After you add an expense or record a payment, a **Tell the group** button appears for a few seconds.
- **Remind someone:** each payment under Settle up has a **Remind** button. If you saved that person's WhatsApp number under **Members**, it opens their own chat; otherwise WhatsApp asks you to pick one.
- **Numbers:** a 10-digit number is taken as India (+91). For any other country, type the country code first, for example +44.
- WhatsApp does not let an app read or post in a group chat, so SpendSense only opens WhatsApp with the message ready, and nothing is sent until you tap Send. Each phone keeps its own copy of a group; phones are no longer kept in step automatically.
- Groups that were shared through Google Drive earlier keep all their data and now behave like any other group on that phone. Their old Drive files are not deleted; remove them from Google Drive yourself if you wish.
