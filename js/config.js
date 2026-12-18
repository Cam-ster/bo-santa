// Paste your Firebase web app config here (Project settings > Your apps > Web app).
// These values are not secret: access is controlled by database.rules.json.
export const firebaseConfig = {
  apiKey: "AIzaSyBW7OniGEPmqXNDBPE4Q7jBguu3pUHZbs0",
  authDomain: "bo-santa.firebaseapp.com",
  databaseURL: "https://bo-santa-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "bo-santa",
  appId: "1:679890995384:web:58d97ece9fa2eaa38e0c4d",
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

// How many booby-trap bars Santa seals before the game.
export const TRAP_COUNT = 5;
