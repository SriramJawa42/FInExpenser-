# Use FinExpenser on a phone

## Why HTTPS matters
Sign-in hashes passwords with the browser's crypto API, which only works on HTTPS (or localhost).
A plain `http://192.168.x.x` address will not let you sign in. Both options below use HTTPS.

## Option A: same Wi-Fi, from your PC (quick test)
1. In the project folder: `npm install` then `npm run dev:phone`
2. Vite prints a **Network** address such as `https://192.168.1.25:5173/`.
   (Not shown? On Windows run `ipconfig` and use your IPv4 address.)
3. Phone and PC must be on the same Wi-Fi. Open that address on the phone.
4. The browser warns the certificate is not trusted (it is self-signed for development).
   Choose Advanced, then Proceed. This is expected.
5. If the page does not load, allow Node.js through Windows Firewall for Private networks.
For a faster, production-like test: `npm run preview:phone` (address uses port 4173).
The PC must stay on and running the command.

## Option B: put it online (works anywhere, no PC needed)
1. Push the project to GitHub.
2. In Vercel: Add New, Project, import the repo. Framework preset Vite, build `npm run build`, output `dist`.
3. Open the `https://....vercel.app` address on your phone.
Netlify and Cloudflare Pages work the same way.

## Install it like an app
- Android (Chrome): menu, Install app (or Add to Home screen).
- iPhone (Safari): Share, Add to Home Screen.
After the first visit over HTTPS the app also opens offline. Scanning receipts still needs internet the first time, to download the reading engine.

## Important: data does not sync between devices
Everything is stored in the browser on each device. The phone starts with its own empty data and its own
default admin account (`admin` / `Admin@123`). Users created on the PC do not exist on the phone.
To move transactions: PC Settings, General, Backup JSON; then on the phone Settings, General, Import File.
(That carries transactions, recurring rules, tasks, groups, budget and currency. It does not carry user accounts or receipt images; use Scan, Backup with images for those.)
Real syncing across devices needs a server, which is the next step if you want it.
