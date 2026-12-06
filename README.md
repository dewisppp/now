# now — site + daily 10h notification

This folder is the full site: the app (index.html, sw.js, manifest.json, now-icon.png)
plus a small backend that sends one push notification every day at 10:00 Brussels time.

## Why a backend is needed
iOS cannot schedule a notification by itself for a web app. So a tiny server
(here: Netlify Functions) must send the push at 10h. Netlify runs it for free.

IMPORTANT: this part cannot be deployed by drag-and-drop, because Netlify has to
install the dependencies and register the scheduled function. You connect the
folder to Netlify once via Git (or the Netlify CLI). After that, every push to the
repo redeploys automatically.

## One-time setup

1. Put this folder in a new GitHub repository (GitHub Desktop or the web UI both work).

2. On Netlify: "Add new site" -> "Import an existing project" -> pick that repo.
   - Publish directory: `.`  (a dot)
   - Build command: leave empty
   Deploy.

3. In Netlify, Site settings -> Environment variables, add these three:
   - `VAPID_PUBLIC`  = BCh098rQGiyHcSP5_24XvMeEG9t0NWj7IV2hzAdp9nRVr650UaSPrKH0eKrwm15sDeQKDJDBkuAJJUmcTCX5tK4
   - `VAPID_PRIVATE` = T0BYsH_mjAzvafGf6uTzEXoGy_lXs51egA1YPsyRb_0
   - `VAPID_SUBJECT` = mailto:callmeq@quentindewispelaere.com
   Then "Deploy" again so the variables are picked up.

   The public key is already embedded in the app; keep the private key secret.

4. On the iPhone: open the deployed site in Safari, add it to the Home Screen,
   open the installed app, then tap "notify" in the footer and allow notifications.
   (On iPhone, notifications only work from the Home-Screen app, not a Safari tab.)

That's it. At 10:00 Brussels time the "now" phrase of the day arrives.

## Notes
- Phrases: netlify/functions/phrases.js (365 lines). Edit freely and redeploy.
- The scheduler runs at 08:00 and 09:00 UTC and only sends when it is 10h in
  Brussels, so it stays correct through daylight saving.
- To test now without waiting: Netlify dashboard -> Functions -> send-daily -> you
  can trigger scheduled functions from the Netlify UI / CLI (`netlify functions:invoke send-daily`).
- Turning "notify" off in the app removes your device from the list.
