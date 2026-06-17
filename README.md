# CCatcher

![CCatcher Icon](https://raw.githubusercontent.com/planmarks/ccatcher/main/Creatives/icon.png)

**Gamified street-camera-spotting platform. For educational purposes only.**

CCatcher lets you tag street cameras (CCTV / IP / Flock) on a map, earn XP for
your finds, form teams, and climb global leaderboards.

⚠️ This project is provided for **educational purposes only**.

## Features
- Tag cameras with type, view-angle wedge, tags, and a comment
![Map Screen](https://github.com/planmarks/ccatcher/blob/main/Creatives/ccatcher-map-screen-screenshot.jpg)

- Edit/delete your own entries (long-press), public or private visibility
![Entry Edit](https://github.com/planmarks/ccatcher/blob/main/Creatives/ccatcher-adding-new-camera-entry-screenshot.jpg)

- Teams: create, invite, join, leave, dissolve, appoint admins
![Team Screen](https://github.com/planmarks/ccatcher/blob/main/Creatives/ccatcher-team-screen.jpg)

- Global user + team leaderboards and ranks
- ![Leaderboard](https://github.com/planmarks/ccatcher/blob/main/Creatives/ccatcher-leaderboard-screen.jpg)

- Dark, pixel-styled UI


## For Contributors & Modders

### Tech & structure
- `app/` — Expo Router screens (`(auth)` and `(tabs)`)
- `src/firebase.ts` — Firebase init
- `src/AuthContext.tsx` — auth state + sign up/in/out
- `src/firestore.ts` — all database reads/writes + scoring
- `src/geo.ts` — view-wedge math (GeoJSON for MapLibre)
- `src/theme.ts` — design tokens
- `firestore.rules` — security rules (publish these in the Firebase console)

> MapLibre is a native module, so the app runs as a **development build**
> (`npx expo run:android`), **not** in Expo Go.

### Getting started
```bash
git clone https://github.com/planmarks/<repo>.git
cd <repo>
npm install
```

### Configure your own Firebase project
The committed `src/firebase.ts` points at the maintainer's Firebase project.
Firebase **web config is not a secret** (it ships inside every built app), but to
run your own backend:

1. Create a Firebase project (Spark/free plan) at <https://console.firebase.google.com>.
2. Add a **Web app** and copy its config into `src/firebase.ts`.
3. **Authentication → Sign-in method → enable Email/Password.**
4. **Firestore Database → Create database**, then paste `firestore.rules` into
   **Firestore → Rules → Publish**.

### Run it (development build)
```bash
npx expo run:android      # builds + installs the dev client, then hot-reloads JS
```

### Building for distribution (EAS)
```bash
npm install -g eas-cli
eas login
eas build:configure                         # Android

eas build -p android --profile preview      # installable .apk (sideload / testers)
eas build -p android --profile production    # signed .aab (Google Play upload)
```
Profiles live in `eas.json`. Bump `android.versionCode` (in `app.json`) for each
Play upload — the production profile auto-increments it.

### Security notes
Because the app is open source and the client config is public, the real
security boundary is the **backend**, not the source:

- **Firestore rules** (`firestore.rules`) gate all data access — keep them
  published and tight.
- **Restrict the Firebase API key** in Google Cloud Console → *APIs & Services →
  Credentials* (limit to your Android app's package + SHA-1, and to the APIs you
  use).
- Consider enabling **Firebase App Check** to block requests from outside your
  app.
- **Scoring is client-side** (no Cloud Functions on the free plan), so it is not
  tamper-proof — fine for an educational MVP, not for competitive stakes.
- The map currently uses raw OpenStreetMap tiles; for a high-traffic deployment
  switch to a tile provider that permits app usage (e.g. MapTiler) to respect
  OSM's tile policy.

## Privacy
See [`PRIVACY_POLICY.md`](./PRIVACY_POLICY.md).

## License
[MIT](./LICENSE).

## Contact Creator
You can contact me either via e-mail aleks@planmarks.eu or via Instagram @papathought
