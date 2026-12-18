# bo-santa

A small web app for **Où est le Stulét?**, the annual Christmas pub hunt in Belfast.

- **Teams** (`/`) see a map with the live circle, every pub and bar (bold inside the circle, faded outside, 🍺 with names when zoomed in), a countdown to the next shrink, Santa's messages and their own blue dot. While someone on the team has the page open, it sends the team's location to Santa.
- **Santa & Rudolph** (`/santa.html`, PIN protected) pick their bar by tapping it on the map, generate a set of shrinking circles, seal the booby-trap bars and see every team on the map. They can message every team and, at the end, reveal the bar. The traps are for Santa and Rudolph only: teams never see them, not even at the end.

The circles are placed at random, so the bar is never at the centre. Each circle contains the bar and sits wholly inside the previous one. Only the circles are published. The bar, the upcoming circles, the traps and team locations are locked down by the database rules, so a curious team can't dig them out of the browser.

**No cheating, Santa included.** Once the traps are sealed, the database refuses any change to them until the game ends, and the bar can't move while a game is running. The bar is sealed when the game starts: teams' phones store a fingerprint of it, and when Santa ends the game each phone checks the revealed bar against it and shows a green tick, or a warning if it was changed.

It's plain HTML and JavaScript with no build step. It uses Leaflet and OpenStreetMap for the map and Firebase Realtime Database for live updates, all on free tiers.

## Setup (about 15 minutes)

### 1. Firebase

1. Go to <https://console.firebase.google.com>, **Create a project**, call it `bo-santa`, and turn Google Analytics off.
2. **Build > Authentication > Get started > Sign-in method > Anonymous > Enable > Save.**
3. **Build > Realtime Database > Create database**. Pick **Belgium (europe-west1)**, then **Start in locked mode**.
4. Open the **Rules** tab, replace everything with the contents of [`database.rules.json`](database.rules.json), then **Publish**. Do this again whenever `database.rules.json` changes.
5. Open the **Data** tab. Hover over the root, click **+** and add key `config`. Under `config`, add key `adminPin` with the PIN Santa and Rudolph will use. Make it long: anyone with the team link can try guesses.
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

Open the Santa page on one phone and the team page on another. Add a test team, set **Shrink every** to 2 minutes and the first circle to a minute from now, start the game, and walk round the block. Afterwards, end the game, then **Reset game** and remove the test team.

## On the night

**At Boundary (before 7:30pm)**
1. Santa and Rudolph open Santa HQ and enter the PIN.
2. After the draw, add the teams under **Teams** and share the team link in the group chat.
3. Under **Traps**, search for the 5 booby-trap bars (or tap them on the map and choose **💣 Add as trap**), then **🔒 Seal 5 traps**. After this nobody can change them until the game ends.
4. Each team: one person opens the link, picks their team and allows location.

**At the bar**
1. **Game > Your bar**: tap your bar on the map and choose **🎅 Our bar**. If it isn't on the map, use **🛰️ Use my GPS** or **📍 Pick on map**, then drag 🎅 to adjust.
2. Check the circle settings. The plan underneath shows when each circle goes out and how big it is. The defaults are a first circle at 20:00, a 1,200 m radius, each circle 65% of the last, a smallest circle of 150 m, and a shrink every 30 minutes.
3. Optionally tap **🎲 Preview / reroll** until the purple dashed circles look fair, then **🚀 Start game**. Your bar is sealed at this point.

**During the game**
- Circles go out automatically, **but only while Santa's or Rudolph's phone has Santa HQ open**. If a shrink is due while neither of you has it open, it goes out as soon as one of you opens the page. Tick **Keep screen on**, or check in every half hour.
- **⏩ Shrink now** sends the next circle early and restarts the timer.
- **Message to all teams** puts a yellow banner on every team's screen.
- **🍺 Show bars on teams' maps** turns the bars on or off on every team's phone. Santa HQ always shows them.
- Teams show as coloured dots with "x min ago". Dots fade after 15 minutes without an update.

**At the end**: **🏁 End game and reveal** shows every team your bar, checked against its seal. The traps stay hidden.

**Next year**: **Reset game** clears circles, locations and messages and unlocks the traps for a new list. It keeps the teams. A reset before the game has ended keeps the traps sealed.

## Known limits

- **Location only updates while the team page is open.** Phones stop web pages using GPS once the screen locks. Each time a team opens the app, Santa gets a fresh position. As a backup, teams can share WhatsApp Live Location with Santa.
- Automatic shrinks need a Santa phone with the page open (see above). There's no server, which keeps it free.
- Location over 4G inside a pub can be out by 50 m or more.
- Whoever owns the Firebase project can still edit the data from the Firebase console. The bar seal catches a changed bar, because it won't match the fingerprint teams saw. Nothing catches the owner editing the traps in the console, since teams never see them.
- The bar list comes from OpenStreetMap, so a pub that isn't mapped won't show. Run `npm run bars` to refresh it.

## Local development

```sh
npm test                        # geometry and seal tests
npm run test:rules              # database rules tests, in the Firebase emulator
npm run bars                    # refresh data/bars.json from OpenStreetMap
python3 -m http.server 8000     # serve the site
```

The emulators need Java. Recent `firebase-tools` versions need Java 25. With Java 17, the scripts here use `firebase-tools@13`.

To try everything without a Firebase project, run the emulators:

```sh
npx firebase-tools@13 emulators:start --only auth,database --project demo-bo-santa
curl -X PUT -H "Authorization: Bearer owner" -d '"1234"' \
  "http://127.0.0.1:9000/config/adminPin.json?ns=demo-bo-santa-default-rtdb"
```

Then open <http://localhost:8000/santa.html?emulator> (PIN `1234`) and <http://localhost:8000/?emulator>.
