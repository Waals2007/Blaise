# BLAISE: setup guide

## 1. Folder layout (where each code goes)
```
blaise/
├── package.json
├── server.js         <- core backend: registration, login, admin, security
├── features.js       <- backend: memories, daily question, rooms and room answers, reports
├── social.js         <- backend: profiles, follow, status, messages, photo posts, likes, comments, notifications, voice notes
├── groups.js         <- NEW backend: group chats
├── questions.json
├── data/             <- created automatically: database + data/uploads (photos and voice notes). BACK THIS UP.
└── public/
    ├── index.html    <- page shell (sidebar + content)
    ├── style.css
    ├── app.js  features.js  social.js  feed.js   <- front end, loaded in this order
    └── img/          <- pictures on the game tiles (see section 1d)
```
There are two `features.js` and two `social.js` files (backend in the main folder, front end in `public/`). Keep each where it is.

## 0. Going online and making the app
See DEPLOY-AND-APP-GUIDE.md. New files for this: `render.yaml`, `Procfile`, `.gitignore`, `public/manifest.webmanifest`, `public/sw.js`, `public/pwa.js`, `public/icons/`, `public/favicon.svg`, `public/well-known/`.
Environment variables: ADMIN_PASS, ADMIN_USER, SESSION_SECRET, NODE_ENV=production, DATA_DIR (where data is stored), PORT.

## 1b. What is new in version 5
- **Group chats:** create a group from people you follow (up to 30 people). Send text, photos and voice notes.
  The owner can rename, add or remove people, or delete the group. Anyone can leave.
  New members only see messages sent after they joined. Groups appear in the same chat list as private chats.
- **Voice notes:** tap the 🎤 button, speak (up to 60 seconds), then tap Send. Works in private chats and groups.
- **Notifications:** a 🔔 bell in the top bar with a count. You are notified when someone follows you, likes or comments
  on your post, or adds you to a group. Tap a notification to jump to it. Unread messages (including groups) show on the Messages tab.
  Turn on "desktop alerts" in the Notifications page to get a pop-up when BLAISE is open in a background tab.

### Things to know
- **Voice notes need a secure connection.** Browsers only allow the microphone on `https://` sites or on `localhost`.
  Testing on your own computer works. On a phone over your home Wi-Fi (`http://192.168...`) the microphone will be blocked;
  once the site is online with HTTPS (Render and similar hosts provide it) it works everywhere.
- **Alerts only work while BLAISE is open** in a browser tab. Alerts when the site is fully closed (true push notifications) are
  not included yet; they need extra setup (HTTPS, a service worker and push keys).
- Video clips are not included (they need much more storage). Photos and voice notes are.

## 1c. Safety rules (enforced on the server)
- Under-18s and adults cannot find, follow, message, or see posts, photos or statuses of each other.
- Under-18s never see romantic relationships or the spicy decks.
- Private messages, group chats, chat photos and voice notes are visible only to the people in that chat, not even to the admin.
- Groups can only contain people from the same age group as the person who made the group.
  Users report people or posts to you, and you act on them in the Admin panel.
- Photos are limited to JPEG, resized in the browser, and rate-limited (15 posts per hour per user).
- Publish a privacy notice and follow the data-protection laws where your users live. Moderate reports promptly.

## 1d. Replacing the game pictures with real photos
The site ships with illustrated pictures (SVG). To use real photographs, put a JPG with the SAME NAME in `public/img/`.
The site tries `name.jpg` first and falls back to `name.svg`. No code changes needed.

| File name | Suggested photo (search words) |
|---|---|
| fiancee.jpg | engagement ring couple |
| lovers.jpg | couple holding hands sunset |
| married.jpg | wedding couple laughing |
| besties.jpg | best friends laughing |
| friends.jpg | group of friends outdoors |
| family.jpg | family dinner together |
| teacher_student.jpg | classroom teacher students |
| colleagues.jpg | team meeting office |
| newfriends.jpg | two people shaking hands smiling |
| g-cards.jpg | conversation cards on a table |
| g-tod.jpg | dice or party game night |
| g-words.jpg | word search puzzle |
| g-online.jpg | video call with friends |

Use photos you have the right to use: your own, or free-to-use sites such as Unsplash, Pexels or Pixabay (read each license).
Use landscape photos about 900x600 pixels. Resize big photos first so pages load fast.
After replacing files, refresh the browser with Ctrl + Shift + R.

## 2. Run it on your computer
1. Install Node.js (version 18 or newer) from https://nodejs.org
2. Open a terminal inside the `blaise` folder.
3. Run: `npm install`
4. Run: `npm start`
5. Open http://localhost:3000 in your browser.

Admin login: username `ADMIN`, password `18415`.
The server creates this account the first time it runs and stores the password hashed (never as plain text).

## 3. IMPORTANT: change the admin password
A 5-digit password can be guessed quickly. Before putting the site online, set your own:
- Delete the `data` folder (if it exists), then start the server with:
  - Mac/Linux: `ADMIN_USER=ADMIN ADMIN_PASS="a-long-password" npm start`
  - Windows (PowerShell): `$env:ADMIN_PASS="a-long-password"; npm start`
The admin account is only created when none exists, so do this on the very first run.

## 4. Put it online
Deploy the whole folder to a Node host such as Render, Railway, or a VPS.
- Start command: `npm start`
- Set environment variables: `NODE_ENV=production`, `ADMIN_PASS=your-password`, `SESSION_SECRET=any-long-random-text`
- Use HTTPS (these hosts provide it) so passwords are encrypted in transit.
- Keep the `data` folder on persistent storage, or user accounts will be lost when the host restarts.
  (For a larger site, move users to a real database such as PostgreSQL.)

## 5. What the site does
- Register (name, username, email, date of birth, gender, password) and log in. Nobody can see any game without logging in.
- Under-13s cannot register. Users under 18 never see the romantic relationships (Fiancé(e), Lovers, Married)
  or the spicy decks. This is enforced on the server, not just hidden in the page.
- 9 relationship options, each with Question Cards, Truth or Dare, Word Search and Play Online.
- Fiancé(e) contains all 910 earlier questions plus the honeymoon and anniversary decks.
- Admin panel: see all users, block/unblock, delete, and add or remove custom questions in any deck.

## 6. Adding more questions yourself
Easiest: log in as admin and use "Add a question". To add many at once, edit `questions.json` (each deck has a `qs` list).

## 7. Upgrading from an earlier version
Copy the new files over the old ones (keep your `data` folder!). Existing users keep working.
Restart with `npm start`.

## 8. Good to know
- Online rooms live in the server's memory and close after 6 hours without activity or when the server restarts.
- Rooms refresh every 2 seconds. This is simple and reliable for small groups (up to 6 people).
