# Shared Split groups (v9.4)

SpendSense now supports the same Split group across phones, without using Google Drive. All other records and account login remain local. Existing groups stay local until you explicitly enable live sync.

## One-time setup for the app owner

1. Deploy this project to the existing Vercel site (including its `api` folder).
2. Connect an Upstash Redis database to that Vercel project via its Marketplace integration, or create a Redis database in the Upstash console and copy its REST URL and REST token into Vercel environment variables `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. The API also accepts the integration's `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Redeploy after changing environment variables. Keep the REST token server-side. Never put it in the Android app or share it with friends.
4. Rebuild and distribute the updated Android APK. Use the same application ID and signing key as the installed app. Back up data first, then install over the existing app where Android accepts the update. If the original app was built with a different signing key, do not uninstall it before exporting a backup.
5. All friends with the new app must use the same HTTPS Vercel domain. In **Split → Shared server**, enter the domain (without /api). Alternatively provide `VITE_SPLIT_SERVER_URL` when building the APK (in GitHub Actions, add a repository variable with that name) so nobody needs to enter it manually. The hosted website uses its own domain by default. The APK can also fall back to the previously configured Advisor server.

Official setup documentation: https://upstash.com/docs/redis/quickstarts/vite

## Create and join

1. Create a group or open your existing group in Split.
2. Open **Group info → Enable live sync**. Choose your existing member label and confirm. This publishes the selected group only.
3. In **Invite to SpendSense**, select a member, generate a code, then copy it or share it directly via WhatsApp.
4. Each friend opens **Split → Join group**, enters the same server address, and pastes their own code. An invitation expires in seven days or when used. Only the creator can issue invitations. A new join for an existing member replaces their previous phone's credential.
5. Add, edit or delete a shared expense, record a payment, change a member or group settings. All joined phones automatically refresh their group roughly every five seconds while Split is open, every thirty seconds on other app pages, and when they return to the foreground. Refresh is also available manually.

## Connectivity and privacy

- Sharing requires a deployed server, an available database and an internet connection. Cached groups can be viewed offline; edits require a successful server response. A conflicting edit is rejected and the latest state is fetched. Concurrent writes are checked by an atomic database operation. The app does not silently overwrite another phone's changes.
- The app does not sync in the background when closed and has no push notifications. Changes appear when it is opened again.
- Only the group data is uploaded: members, expenses, settlements, activity, lock state, WhatsApp link, phone numbers and UPI IDs. All invited members can view these shared details and edit group data. Private records, local passwords, tasks and other personal features are unchanged.
- Invitation and access tokens are random, membership-specific credentials. Codes must be sent privately. Tokens are stored on each phone separately from exported backups. Losing app storage loses access. The owner must keep their original device access and must not remove their shared group if they still need to manage invitations.
- A shared group's "Remove from this device" action removes local access only, leaving the group and its history on the server. For a friend to rejoin, ask the creator for a new invite. Existing groups independently created by friends are not automatically merged. Publish one authoritative group and invite friends to it.
- Each group supports up to 100 members and 3,000 entries. The existing app currency preference determines display formatting; use the same currency on every device.
- Server/database usage and availability depend on your hosting plan. Configure monitoring and backups according to your needs. This is intended for small private groups; it has no production account recovery or administrative hosting console.

## Testing

Run `npm test`, `npm run test:group-sync`, `npm run build` and `npm run verify-frozen`. The shared group tests use an in-memory repository to test invitation access, stale edits, concurrency and settlements, and verify that the REST adapter issues Redis commands. A real deployed database is required for live end-to-end testing.
