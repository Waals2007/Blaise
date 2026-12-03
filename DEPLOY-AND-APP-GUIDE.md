# BLAISE: put it online and turn it into an app

## What you need
- A GitHub account (free), your BLAISE folder, and a payment card for hosting.
- A strong admin password. NOT 18415.

## PART A: PUT IT ONLINE (Render, easiest)
IMPORTANT: Render's FREE plan has no persistent disk. Every restart wipes users, posts, photos and voice notes,
and it sleeps after 15 minutes. Use it only to test. For a real site use the paid "Starter" plan + a disk (about $7/month plus $0.25 per GB). Check current prices at render.com/pricing.

1. Install Git from git-scm.com. In the VS Code terminal, inside the blaise folder:
   ```
   git config --global user.name "YOUR NAME"
   git config --global user.email "YOUR-EMAIL"
   git init
   git add .
   git commit -m "BLAISE v6"
   git branch -M main
   ```
   (.gitignore already keeps `node_modules` and your private `data` folder out of GitHub.)
2. On github.com create a NEW PRIVATE repository named `blaise` (no README). Then run the two lines GitHub shows:
   ```
   git remote add origin https://github.com/YOUR-NAME/blaise.git
   git push -u origin main
   ```
3. On render.com sign up (use "Sign in with GitHub"). Choose New > Blueprint, pick your `blaise` repository.
   Render reads `render.yaml`, which sets up the server and a 2 GB disk.
4. When it asks for ADMIN_PASS, type your long admin password. Click Apply.
5. Wait for "Live". Open the https://blaise-xxxx.onrender.com link. Log in as ADMIN with your password.
6. Updating later: change files, then `git add .`, `git commit -m "update"`, `git push`. Render redeploys by itself and keeps your data.

Manual alternative (no Blueprint): New > Web Service, Build `npm install`, Start `npm start`, plan Starter,
add a Disk mounted at `/var/data`, and set environment variables: NODE_ENV=production, DATA_DIR=/var/data,
ADMIN_PASS=your-password, SESSION_SECRET=any-long-random-text.

### Your own domain (optional)
Buy a domain (for example blaise.co.ke or blaise.com). In Render open your service > Settings > Custom Domains > Add,
then add the DNS records Render shows at your domain registrar. HTTPS is set up automatically.

### Cheaper alternative: a VPS (about $4-6/month, needs more technical steps)
Rent a small Ubuntu server, install Node 20, upload the folder, run it with `pm2`, put Nginx in front, and get free HTTPS with Certbot.
Set the same environment variables. Ask me and I will write exact commands.

### Backups (do this!)
Everything lives in the DATA folder (`/var/data` on Render): db.json and uploads. In Render: your service > Disks > Snapshots,
or download copies regularly.

## PART B: TURN IT INTO AN APP
Your site is now a PWA (installable web app). Nothing else is needed for phones and computers.

### B1. Install from the browser (free, takes 10 seconds)
- Android (Chrome): open your site, tap "Install app" (the button at the bottom) or Menu (3 dots) > Install app / Add to Home screen.
- iPhone (Safari): tap Share > Add to Home Screen.
- Computer (Chrome/Edge): click the install icon at the right of the address bar.
It opens full screen with the BLAISE icon, like a real app. Share your link with users and tell them to do this.
It only installs on an https:// address (your Render link is fine).

### B2. Google Play Store app (optional, needs your live https site)
1. Pay the one-time Google Play developer fee (about $25) at play.google.com/console and verify your identity.
2. Go to pwabuilder.com, paste your site address, click Start, then Package for stores > Android.
3. Fill in: Package ID (for example com.yourname.blaise), app name BLAISE, version 1. Let PWABuilder create a new signing key.
   DOWNLOAD and SAVE the signing key file and its passwords somewhere safe. If you lose it you cannot update the app.
4. Download the package. It contains the app file (.aab) and a file called assetlinks.json (or a SHA-256 fingerprint).
5. Put assetlinks.json inside `public/well-known/` in your project (this folder already exists), then push to GitHub
   so https://YOURSITE/.well-known/assetlinks.json opens in a browser. This proves the app and website belong together.
6. In Play Console create the app, upload the .aab, add screenshots, a privacy policy link, and complete the content and
   age-rating forms (you have chat and photos, so answer honestly). Submit for review.
Apple App Store is possible too but needs an Apple developer account (about $99/year) and a Mac. Most people just use B1 on iPhones.

## Before you invite the public
- Write a short privacy policy and terms page (Play Store needs a privacy policy link).
- Change the admin password; check the Admin panel daily for reports.
- Test on 2 real phones: register, post a photo, send a voice note (needs https), install the app.
