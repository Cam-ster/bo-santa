# bo-santa 🎅

A tiny web app for **Où est le Stulét?**, the annual Christmas pub hunt in Belfast.

- **Teams** (`/`) see a map with the current circle, a countdown to the next shrink, Santa's messages and their own blue dot. While someone on the team has the page open, it sends the team's location to Santa.
- **Santa & Rudolph** (`/santa.html`, PIN protected) privately set their bar, generate a set of shrinking circles, and see every team on the map. They also get a notes tab for the booby-trap bars and can send a message to all teams.

The circles are placed at random, so the bar is never at the centre. Each circle contains the bar and sits wholly inside the previous one. Only the circles are published. The bar, the upcoming circles, the traps and team locations are locked down by the database rules, so a curious team can't dig them out of the browser.

It's plain HTML and JavaScript with no build step. It uses Leaflet and OpenStreetMap for the map and Firebase Realtime Database for live updates, all on free tiers.

## Setup (about 15 minutes)

### 1. Firebase

1. Go to <https://console.firebase.google.com>, **Create a project**, call it `bo-santa`, and turn Google Analytics off.
2. **Build > Authentication > Get started > Sign-in method > Anonymous > Enable > Save.**
3. **Build > Realtime Database > Create database**. Pick **Belgium (europe-west1)**, then **Start in locked mode**.
4. Open the **Rules** tab, replace everything with the contents of [`database.rules.json`](database.rules.json), then **Publish**.
5. Open the **Data** tab. Hover over the root, click **+** and add key `config`. Under `config`, add key `adminPin` with the PIN Santa and Rudolph will use (for example `rudolph26`).
6. **Project settings (cog) > General > Your apps > Web (`</>`)**. Register an app (no Firebase Hosting needed), then copy the values from `firebaseConfig` into [`js/config.js`](js/config.js). Check `databaseURL` is there. If it isn't, copy it from the top of the Realtime Database **Data** tab.
7. **Authentication > Settings > Authorised domains > Add domain**: `cam-ster.github.io`.

The Firebase web config isn't secret. Access is controlled by the rules.

### 2. GitHub Pages

1. Push this repo to GitHub. On a free account, the repo needs to be public for Pages.
2. **Settings > Pages > Build and deployment**: Source **Deploy from a branch**, branch `main`, folder `/ (root)`, **Save**.
3. After a minute or so:
   - Teams: `https://cam-ster.github.io/bo-santa/`
   - Santa & Rudolph: `https://cam-ster.github.io/bo-santa/santa.html`

### 3. Test it

Open the Santa page on one phone and the team page on another. Walk around the block, shrink the circle and check both phones update.

## On the night

**At Boundary (before 7:30pm)**
1. Santa and Rudolph open Santa HQ and enter the PIN.
2. After the draw, add the teams under **Teams** and share the team link in the group chat.
3. Write the 5 booby-trap bars under **💣 Traps**.
4. Each team: one person opens the link, picks their team and allows location.

**At the bar**
1. **Game > Your bar**: tap **Use my GPS**, or tap **Tap map to place** and then the bar. Drag 🎅 to adjust.
2. Check the circle settings. The defaults are a first circle at 20:00, a 1,200 m radius, each circle 65% of the last, a smallest circle of 150 m, and a shrink every 30 minutes.
3. Optionally tap **🎲 Preview / reroll** until the purple circles look fair, then tap **🚀 Arm game**.

**During the game**
- Circles go out automatically, **but only while Santa's or Rudolph's phone has Santa HQ open**. If a shrink is due while neither of you has it open, it goes out as soon as one of you opens the page. Tick **Keep screen on**, or check in every half hour.
- **⏩ Shrink now** sends the next circle early and restarts the 30-minute timer.
- **Message to all teams** puts a yellow banner on every team's screen, for example "Photo clue is in the group chat!".
- Teams show as coloured dots with "x min ago". Dots fade after 15 minutes without an update.

**Next year**: **Reset game** clears circles, locations and messages but keeps teams, the bar and the traps.

## Known limits

- **Location only updates while the team page is open.** Phones stop web pages using GPS once the screen locks. Each time a team opens the app, Santa gets a fresh position. As a backup, teams can share WhatsApp Live Location with Santa.
- Automatic shrinks need a Santa phone with the page open (see above). There's no server, which keeps it free.
- Location over 4G inside a pub can be out by 50 m or more.

## Local development

```sh
npm test                        # circle geometry tests
python3 -m http.server 8000     # serve the site
```

To try everything without a Firebase project, run the emulators. Recent `firebase-tools` versions need Java 25. With Java 17, use `npx firebase-tools@13`.

```sh
npx firebase-tools@13 emulators:start --project demo-bo-santa
curl -X PUT -H "Authorization: Bearer owner" -d '"1234"' \
  "http://127.0.0.1:9000/config/adminPin.json?ns=demo-bo-santa-default-rtdb"
```

Then open <http://localhost:8000/santa.html?emulator> (PIN `1234`) and <http://localhost:8000/?emulator>.
