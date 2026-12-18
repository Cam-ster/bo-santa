// Paste your Firebase web app config here (Project settings > Your apps > Web app).
// These values are not secret: access is controlled by database.rules.json.
export const firebaseConfig = {
  apiKey: "PASTE_ME",
  authDomain: "PASTE_ME.firebaseapp.com",
  databaseURL: "https://PASTE_ME-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "PASTE_ME",
  appId: "PASTE_ME",
};

export const GAME_TITLE = "Où est le Stulét?";

// Belfast City Hall
export const MAP_CENTRE = [54.5966, -5.9301];
export const MAP_ZOOM = 14;

// Starting values for Santa's settings. All can be changed on the night before arming the game.
export const DEFAULTS = {
  startRadius: 1200, // metres
  shrinkPercent: 65, // each new circle's radius as a % of the last
  minRadius: 150, // metres, the smallest circle
  intervalMins: 30,
  firstCircle: "20:00",
};
