/* =====================================================
   SCOREBOARD SZINKRONIZÁCIÓ (Firebase Realtime Database)
   =====================================================
   Ez a fájl köti össze a játék appot egy külön táblet/kijelzőn
   futó "scoreboard" alkalmazással valós időben.

   BEÁLLÍTÁS:
   1. Menj a https://console.firebase.google.com oldalra
   2. "Add project" → adj neki egy nevet (pl. "activity-centrum")
   3. Bal oldali menü → "Build" → "Realtime Database" → "Create Database"
      → válassz egy régiót → indulj "Test mode"-ban (publikus olvasás/írás)
   4. A "Project settings" (fogaskerék ikon) → "General" fülön görgess le
      a "Your apps" részhez → kattints a "</>" (Web) ikonra → regisztrálj egy appot
   5. Onnan kimásolod a config objektumot (apiKey, databaseURL, stb.)
      és ide lent BEILLESZTED a FIREBASE_CONFIG helyére.

   FONTOS: A Realtime Database "Test mode" szabályai 30 nap után lejárnak.
   Hosszú távú használathoz a Database "Rules" fülön állítsd be:
   {
     "rules": {
       "activityGame": {
         ".read": true,
         ".write": true
       }
     }
   }
   (Ez nyilvánosan írható/olvasható - jelszó nélküli, egyszerű demóhoz
   megfelelő, de ne tárolj benne érzékeny adatot.)
========================================================= */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCaQYwKXkmTyKX-oUDYnvYmXeyP9PR8WEU",
  authDomain: "activity-centrum.firebaseapp.com",
  databaseURL: "https://activity-centrum-default-rtdb.firebaseio.com",
  projectId: "activity-centrum",
  storageBucket: "activity-centrum.firebasestorage.app",
  messagingSenderId: "1008452626252",
  appId: "1:1008452626252:web:2f5f542e7b4785fa4551e9"
};

const ScoreboardSync = (() => {
  let db = null;
  let ready = false;
  const PATH = "activityGame";

  function init() {
    if (!FIREBASE_CONFIG.apiKey || !FIREBASE_CONFIG.databaseURL) {
      // Nincs beállítva Firebase - az app simán működik szinkron nélkül
      ready = false;
      return;
    }
    try {
      if (!window.firebase) { ready = false; return; }
      if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
      db = firebase.database();
      ready = true;
      console.log("[ScoreboardSync] Kapcsolódva a Firebase-hez.");

      // ── KÜLSŐ "MEGOLDVA" PARANCS FIGYELÉSE ─────────────────────────
      // Ha egy MÁSIK app (pl. a soundboard) solved/timeout-ot ír a közös
      // állapotba, ÉS nálunk épp FUT az időzítő, akkor itt is állítsuk le
      // ugyanúgy, mint a helyi "Megoldva" gomb.
      // A `state.timerInterval` feltétel garantálja, hogy a SAJÁT írásainkra
      // ne reagáljunk (azoknál már nincs futó időzítő) → nincs végtelen ciklus.
      db.ref(PATH + "/status").on("value", snap => {
        const st = snap.val();
        if (typeof state === "undefined" || !state.timerInterval) return;
        if (st === "solved") {
          if (typeof App !== "undefined" && App.solved) App.solved();
        } else if (st === "timeout") {
          clearInterval(state.timerInterval);
          state.timerInterval = null;
          if (typeof SoundEngine !== "undefined") SoundEngine.play("buzzer");
          const bs = document.getElementById("btn-solved");
          const bd = document.getElementById("btn-done");
          if (bs) bs.style.display = "none";
          if (bd) bd.style.display = "";
          if (typeof UI !== "undefined") UI.showState("timeout");
        }
      });
      // ───────────────────────────────────────────────────────────────
    } catch (e) {
      console.warn("[ScoreboardSync] Firebase init hiba:", e);
      ready = false;
    }
  }

  function push(data) {
    if (!ready || !db) return;
    try {
      db.ref(PATH).set({
        ...data,
        updatedAt: Date.now()
      });
    } catch (e) {
      console.warn("[ScoreboardSync] push hiba:", e);
    }
  }

  // ===== Publikus API-k, amiket az app.js hív =====

  function idle() {
    push({ status: "idle" });
  }

  function timerStart(word, mode, points, totalTime) {
    push({
      status: "running",
      word: word || "",
      mode: mode || "",
      points: (points === null || points === undefined) ? null : points,
      timeLeft: totalTime,
      totalTime: totalTime
    });
  }

  function timerTick(timeLeft, totalTime) {
    if (!ready) return;
    try {
      db.ref(PATH).update({ timeLeft, totalTime, updatedAt: Date.now() });
    } catch (e) {}
  }

  function solved(word, points) {
    push({
      status: "solved",
      word: word || "",
      points: (points === null || points === undefined) ? null : points
    });
  }

  function timeout(word, points) {
    push({
      status: "timeout",
      word: word || "",
      points: (points === null || points === undefined) ? null : points
    });
  }

  return { init, idle, timerStart, timerTick, solved, timeout, isReady: () => ready };
})();

document.addEventListener('DOMContentLoaded', () => {
  // Kis késleltetés, hogy a Firebase SDK script biztosan betöltődjön előbb
  setTimeout(() => ScoreboardSync.init(), 200);
});
