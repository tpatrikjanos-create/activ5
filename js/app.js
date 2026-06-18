/* ===== STORAGE ===== */
const Store = {
  get: (k, def) => { try { const v = localStorage.getItem(k); return v !== null ? JSON.parse(v) : def; } catch { return def; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

/* ===== STATE ===== */
const state = {
  activeCategoryId: Store.get('activeCategoryId', 'csaladi'),
  timerSecs: Store.get('timerSecs', 60),
  password: Store.get('gmPassword', '1234'),
  apiKey: Store.get('apiKey', ''),
  currentWord: null,
  currentMode: null,
  currentPoints: null,
  threeCards: [],
  selectedPick3Index: null,
  timerInterval: null,
  timeLeft: 60,
  usedWords: Store.get('usedWords', {})
};

const CIRC = 2 * Math.PI * 96;

/* ===== SESSION ===== */
const Session = {
  getUsed(id) { return state.usedWords[id] || []; },
  markUsed(id, w) {
    if (!state.usedWords[id]) state.usedWords[id] = [];
    if (!state.usedWords[id].includes(w)) { state.usedWords[id].push(w); Store.set('usedWords', state.usedWords); }
  },
  reset() { state.usedWords = {}; Store.set('usedWords', {}); },
  totalUsed() { return Object.values(state.usedWords).reduce((s, a) => s + a.length, 0); }
};

/* ===== AI PROMPTS ===== */
const CAT_PROMPTS = {
  tizennyolcPlus: (modeName, used) => {
    const u = used.length > 0 ? `\nMÁR HASZNÁLT szavak (TILOS megismételni): ${used.join(', ')}` : '';
    return `Te egy felnőtt bulihoz készült, ittas társaság számára szóló Activity játék feladványgenerátora vagy. Feladattípus: "${modeName}". Generálj EGYETLEN rövid, nagyon vulgáris, trágár, szókimondó, obszcén magyar szót vagy kifejezést (max 3 szó). Legyen durva, szexuálisan explicit, akár ocsmány – ez egy csapatépítős ivós parti játék.${u}\nCsak a szót válaszold!`;
  },
  ceges: (modeName, used) => {
    const u = used.length > 0 ? `\nMÁR HASZNÁLT szavak (TILOS megismételni): ${used.join(', ')}` : '';
    return `Céges csapatépítő Activity játék feladványgenerátora. Feladattípus: "${modeName}". Generálj EGYETLEN rövid, irodai témájú, vidám magyar szót (max 3 szó).${u}\nCsak a szót válaszold!`;
  },
  gyerek: (modeName, used) => {
    const u = used.length > 0 ? `\nMÁR HASZNÁLT szavak (TILOS megismételni): ${used.join(', ')}` : '';
    return `Gyerekzsúr Activity feladványgenerátora, 6-12 éveseknek. Feladattípus: "${modeName}". Generálj EGYETLEN egyszerű, gyerekbarát magyar szót (max 3 szó).${u}\nCsak a szót válaszold!`;
  },
  default: (catName, modeName, used) => {
    const u = used.length > 0 ? `\nMÁR HASZNÁLT szavak (TILOS megismételni): ${used.join(', ')}` : '';
    return `Activity társasjáték feladványgenerátora. Kategória: "${catName}". Feladattípus: "${modeName}". Generálj EGYETLEN rövid, kreatív magyar szót (max 3 szó).${u}\nCsak a szót válaszold!`;
  }
};

/* ===== MODES META ===== */
const MODES_META = {
  'Mutasd meg!':        { icon: 'ti-user',          hint: 'Csak mutogatással, szó nélkül!' },
  'Rajzold le!':        { icon: 'ti-pencil',         hint: 'Csak rajzzal, szó és jel nélkül!' },
  'Magyarázd el!':      { icon: 'ti-message-circle', hint: 'Szóban magyarázd körül!' },
  'Írd körül!':         { icon: 'ti-writing',        hint: 'Egy mondatban körülírd!' },
  'Szájról olvasás!':   { icon: 'ti-mouth',          hint: 'Hangtalanul mozgasd a szájad – semmi hang!' }
};

/* ===== AI GENERÁLÁS ===== */
async function generateWithAI(category) {
  const modeNames = Object.keys(category.words);
  const modeName = modeNames[Math.floor(Math.random() * modeNames.length)];
  const modeObj = MODES_META[modeName] || MODES[0];
  const used = Session.getUsed(category.id);

  let prompt;
  if (category.id === 'tizennyolcPlus') prompt = CAT_PROMPTS.tizennyolcPlus(modeName, used);
  else if (category.id === 'ceges') prompt = CAT_PROMPTS.ceges(modeName, used);
  else if (category.id === 'gyerek') prompt = CAT_PROMPTS.gyerek(modeName, used);
  else prompt = CAT_PROMPTS.default(category.name, modeName, used);

  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": state.apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 60,
      messages: [{ role: "user", content: prompt }]
    })
  });
  if (!resp.ok) throw new Error('API hiba');
  const data = await resp.json();
  return { word: data.content?.[0]?.text?.trim() || null, modeName, modeObj };
}

/* ===== FALLBACK ===== */
function generateFallback(category) {
  const modeNames = Object.keys(category.words);
  const used = Session.getUsed(category.id);
  let available = [];
  for (const m of modeNames) for (const w of category.words[m]) if (!used.includes(w)) available.push({ modeName: m, word: w });
  if (available.length === 0) {
    state.usedWords[category.id] = [];
    Store.set('usedWords', state.usedWords);
    for (const m of modeNames) for (const w of category.words[m]) available.push({ modeName: m, word: w });
  }
  const pick = available[Math.floor(Math.random() * available.length)];
  return { word: pick.word, modeName: pick.modeName, modeObj: MODES_META[pick.modeName] || MODES[0] };
}

/* ===== 18+ CURATED ADATBÁZIS - 3 KÁRTYÁS HÚZÁS (1/2/3 PONT) ===== */
// A WORDS_18PLUS tömb a data-18plus.js fájlból jön.
// Minden húzásnál pontosan 1 db 1-pontos, 1 db 2-pontos, 1 db 3-pontos kártyát adunk.

function pick18PlusWordForTier(tierPoints, excludeWords) {
  const used = Session.getUsed('tizennyolcPlus');
  const pool = WORDS_18PLUS.filter(e =>
    e.points === tierPoints &&
    !used.includes(e.word) &&
    !excludeWords.includes(e.word)
  );
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

async function draw18PlusTier(tierPoints, excludeWords) {
  let pick = pick18PlusWordForTier(tierPoints, excludeWords);
  if (pick) {
    return { word: pick.word, modeName: pick.mode, modeObj: MODES_META[pick.mode] || MODES[0], points: pick.points };
  }

  // Kifogyott ez a pontszint a sessionben -> AI próbálkozás, ha van kulcs
  if (state.apiKey) {
    try {
      const modes = (tierPoints === 2)
        ? ['Mutasd meg!', 'Rajzold le!', 'Magyarázd el!', 'Szájról olvasás!']
        : ['Mutasd meg!', 'Rajzold le!', 'Magyarázd el!'];
      const modeName = modes[Math.floor(Math.random() * modes.length)];
      const used = Session.getUsed('tizennyolcPlus').concat(excludeWords);
      const prompt = CAT_PROMPTS.tizennyolcPlus(modeName, used);

      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": state.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true"
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 60,
          messages: [{ role: "user", content: prompt }]
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        const word = data.content?.[0]?.text?.trim();
        if (word) return { word, modeName, modeObj: MODES_META[modeName] || MODES[0], points: tierPoints };
      }
    } catch(e) {}
  }

  // Nincs API kulcs, vagy az AI sikertelen -> recikláljuk a 18+ session-listát
  state.usedWords['tizennyolcPlus'] = [];
  Store.set('usedWords', state.usedWords);
  pick = pick18PlusWordForTier(tierPoints, excludeWords);
  if (pick) {
    return { word: pick.word, modeName: pick.mode, modeObj: MODES_META[pick.mode] || MODES[0], points: pick.points };
  }

  // Végszükség (elméletileg nem fordulhat elő)
  return { word: "???", modeName: "Mutasd meg!", modeObj: MODES_META['Mutasd meg!'], points: tierPoints };
}

async function draw18PlusThreeCards() {
  const c1 = await draw18PlusTier(1, []);
  const c3 = await draw18PlusTier(3, [c1.word]);
  const c2 = await draw18PlusTier(2, [c1.word, c3.word]);
  return [c1, c2, c3];
}

/* ===== UI ===== */
const UI = {
  showState(name) {
    document.querySelectorAll('.state').forEach(s => s.classList.remove('active'));
    const el = document.getElementById('state-' + name);
    if (el) { el.classList.add('active'); void el.offsetWidth; }
  },
  showGMLogin() {
    SoundEngine.play('menu-open');
    document.getElementById('gm-password-input').value = '';
    document.getElementById('login-error').textContent = '';
    document.getElementById('gm-login').classList.add('active');
  },
  hideAll() {
    document.getElementById('gm-login').classList.remove('active');
    document.getElementById('gm-panel').classList.remove('active');
  },
  gmLogin() {
    const val = document.getElementById('gm-password-input').value;
    if (val === state.password) {
      document.getElementById('gm-login').classList.remove('active');
      UI.openGMPanel();
    } else {
      document.getElementById('login-error').textContent = 'Hibás jelszó!';
      document.getElementById('gm-password-input').value = '';
    }
  },
  openGMPanel() {
    document.getElementById('api-key-input').value = state.apiKey;
    document.getElementById('timer-range').value = state.timerSecs;
    document.getElementById('timer-val').textContent = state.timerSecs;
    document.getElementById('new-pass-input').value = '';
    document.getElementById('gm-status').textContent = '';
    document.getElementById('sound-toggle').checked = SoundEngine.isEnabled();
    document.getElementById('volume-range').value = Math.round(SoundEngine.getVolume() * 100);
    document.getElementById('volume-val').textContent = Math.round(SoundEngine.getVolume() * 100) + '%';
    UI.updateSessionCounter();
    UI.renderCategoryGrid();
    document.getElementById('gm-panel').classList.add('active');
  },
  renderCategoryGrid() {
    document.getElementById('category-grid').innerHTML = CATEGORIES.map(cat => `
      <button class="cat-btn ${cat.id === state.activeCategoryId ? 'selected' : ''}"
        onclick="UI.selectCategory('${cat.id}')">
        <i class="ti ${cat.icon}"></i>
        <div>
          <div>${cat.name}</div>
          <div style="font-size:11px;opacity:0.6;font-weight:400;margin-top:2px;">${cat.description}</div>
        </div>
      </button>`).join('');
  },
  selectCategory(id) { SoundEngine.play('cat-select'); state.activeCategoryId = id; UI.renderCategoryGrid(); },
  updateTimerLabel() { document.getElementById('timer-val').textContent = document.getElementById('timer-range').value; },
  updateVolumeLabel() {
    const v = document.getElementById('volume-range').value;
    document.getElementById('volume-val').textContent = v + '%';
    SoundEngine.setVolume(v / 100);
  },
  toggleSound() { const on = document.getElementById('sound-toggle').checked; SoundEngine.setEnabled(on); if (on) SoundEngine.play('btn-click'); },
  updateSessionCounter() {
    const t = Session.totalUsed();
    const el = document.getElementById('session-counter');
    if (el) el.textContent = t > 0 ? `${t} szó elhangzott` : 'Még nincs elhangzott szó';
  },
  resetSession() { Session.reset(); UI.updateSessionCounter(); document.getElementById('gm-status').textContent = '✓ Session visszaállítva!'; },
  saveGMSettings() {
    SoundEngine.play('btn-click');
    const sel = document.querySelector('.cat-btn.selected');
    if (sel) { const m = sel.getAttribute('onclick').match(/'([^']+)'/); if (m) state.activeCategoryId = m[1]; }
    state.timerSecs = parseInt(document.getElementById('timer-range').value);
    state.apiKey = document.getElementById('api-key-input').value.trim();
    const np = document.getElementById('new-pass-input').value.trim();
    if (np) { state.password = np; Store.set('gmPassword', np); }
    Store.set('activeCategoryId', state.activeCategoryId);
    Store.set('timerSecs', state.timerSecs);
    Store.set('apiKey', state.apiKey);
    const cat = CATEGORIES.find(c => c.id === state.activeCategoryId);
    if (cat) document.getElementById('active-cat-name').textContent = cat.name;
    document.getElementById('gm-status').textContent = '✓ Mentve!';
    setTimeout(() => UI.hideAll(), 1200);
  },
  setLoading(on) { document.getElementById('loading-overlay').style.display = on ? 'flex' : 'none'; },

  renderPick3(cards) {
    const grid = document.getElementById('pick3-grid');
    grid.innerHTML = cards.map((c, i) => `
      <button class="pick3-card" data-idx="${i}" onclick="App.selectPick3Card(${i})">
        <div>
          <div class="pick3-points">${c.points}</div>
          <div class="pick3-stars">${'★'.repeat(c.points)}</div>
        </div>
        <div class="pick3-divider"></div>
        <div class="pick3-word">${c.word}</div>
        <div class="pick3-mode">
          <i class="ti ${(c.modeObj && c.modeObj.icon) || 'ti-star'}"></i>
          ${c.modeName}
        </div>
        <i class="ti ti-circle-check pick3-check"></i>
      </button>`).join('');
    const btn = document.getElementById('btn-start-timer-3');
    if (btn) btn.disabled = true;
  },
  startFullscreen() {
    const el = document.getElementById('fs-start');
    if (el) { el.style.display = 'none'; }
    try {
      const d = document.documentElement;
      if (d.requestFullscreen) d.requestFullscreen({ navigationUI: 'hide' });
      else if (d.webkitRequestFullscreen) d.webkitRequestFullscreen();
      else if (d.mozRequestFullScreen) d.mozRequestFullScreen();
    } catch(e) {}
  },
  toggleFullscreen() {
    try {
      const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement);
      if (!isFs) {
        const d = document.documentElement;
        if (d.requestFullscreen) d.requestFullscreen({ navigationUI: 'hide' });
        else if (d.webkitRequestFullscreen) d.webkitRequestFullscreen();
        else if (d.mozRequestFullScreen) d.mozRequestFullScreen();
      } else {
        if (document.exitFullscreen) document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        else if (document.mozCancelFullScreen) document.mozCancelFullScreen();
      }
    } catch(e) {}
  },

  /* ===== KONFETTI ANIMÁCIÓ ===== */
  launchConfetti() {
    const burst = document.getElementById('celebrate-burst');
    if (!burst) return;
    burst.innerHTML = '';
    const colors = ['#f5a623', '#e8440a', '#27c47a', '#3b82f6', '#e84040', '#a855f7', '#fbbf24'];
    const pieceCount = 80;

    for (let i = 0; i < pieceCount; i++) {
      const piece = document.createElement('div');
      piece.className = 'confetti-piece';
      const color = colors[Math.floor(Math.random() * colors.length)];
      const left = Math.random() * 100;
      const delay = Math.random() * 0.4;
      const duration = 1.8 + Math.random() * 1.4;
      const drift = (Math.random() - 0.5) * 200;
      const spin = (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 720);
      const size = 6 + Math.random() * 8;

      piece.style.left = left + '%';
      piece.style.background = color;
      piece.style.width = size + 'px';
      piece.style.height = (size * 1.6) + 'px';
      piece.style.animationDuration = duration + 's';
      piece.style.animationDelay = delay + 's';
      piece.style.setProperty('--drift', drift + 'px');
      piece.style.setProperty('--spin', spin + 'deg');

      burst.appendChild(piece);
    }

    // Eltakarítás némi idő után
    setTimeout(() => { burst.innerHTML = ''; }, 4000);
  }
};

/* ===== APP ===== */
const App = {
  async drawCard() {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (!isFs) { try { const d = document.documentElement; if (d.requestFullscreen) d.requestFullscreen({ navigationUI: 'hide' }); else if (d.webkitRequestFullscreen) d.webkitRequestFullscreen(); } catch(e) {} }

    SoundEngine.play('card-draw');
    const category = CATEGORIES.find(c => c.id === state.activeCategoryId);
    if (!category) return;

    if (category.id === 'tizennyolcPlus') {
      await App.draw18Plus();
      return;
    }

    // ===== ÖSSZES TÖBBI KATEGÓRIA: a meglévő AI/fallback logika, egyszavas húzás =====
    let result;
    if (state.apiKey) {
      UI.setLoading(true);
      try {
        result = await generateWithAI(category);
        if (!result.word || Session.getUsed(category.id).includes(result.word)) result = generateFallback(category);
      } catch(e) { result = generateFallback(category); }
      finally { UI.setLoading(false); }
    } else {
      result = generateFallback(category);
    }

    Session.markUsed(category.id, result.word);
    state.currentWord = result.word;
    state.currentMode = result.modeName;
    state.currentPoints = null;

    document.getElementById('challenge-word').textContent = result.word;
    document.getElementById('mode-label').textContent = result.modeName;
    document.getElementById('mode-icon').className = 'ti ' + (result.modeObj?.icon || 'ti-star');
    document.getElementById('challenge-desc').textContent = result.modeObj?.hint || '';

    UI.showState('card');
  },

  /* ===== 18+ HÁROM KÁRTYÁS HÚZÁS ===== */
  async draw18Plus() {
    UI.setLoading(true);
    let cards;
    try {
      cards = await draw18PlusThreeCards();
    } finally {
      UI.setLoading(false);
    }

    // A 3 megjelenített szó még NEM számít elhasználtnak -
    // csak az válik elhasználttá, amelyiket a játékos végül kiválasztja.
    state.threeCards = cards;
    state.selectedPick3Index = null;
    UI.renderPick3(cards);
    UI.showState('pick3');
  },

  selectPick3Card(idx) {
    SoundEngine.play('btn-click');
    state.selectedPick3Index = idx;
    document.querySelectorAll('.pick3-card').forEach((el, i) => {
      el.classList.toggle('selected', i === idx);
    });
    const btn = document.getElementById('btn-start-timer-3');
    if (btn) btn.disabled = false;
  },

  startTimerFromPick3() {
    if (state.selectedPick3Index === null) return;
    const picked = state.threeCards[state.selectedPick3Index];
    state.currentWord = picked.word;
    state.currentMode = picked.modeName;
    state.currentPoints = picked.points;
    Session.markUsed('tizennyolcPlus', picked.word);
    App.startTimer();
  },

  startTimer() {
    SoundEngine.play('timer-start');
    const secs = state.timerSecs;
    state.timeLeft = secs;

    // Scoreboard szinkron: időzítő indul, szó/mód/pont átadása
    ScoreboardSync.timerStart(state.currentWord, state.currentMode, state.currentPoints, secs);

    const arc = document.getElementById('timer-arc');
    arc.style.strokeDasharray = CIRC;
    arc.style.transition = 'none';
    arc.style.strokeDashoffset = '0';
    arc.style.stroke = '#27c47a';

    document.getElementById('timer-num').textContent = secs;
    document.getElementById('timer-word-recap').textContent = state.currentWord || '';
    document.getElementById('btn-done').style.display = 'none';
    document.getElementById('btn-solved').style.display = '';
    UI.showState('timer');

    setTimeout(() => {
      arc.style.transition = `stroke-dashoffset ${secs}s linear, stroke 1s ease`;
      arc.style.strokeDashoffset = CIRC;
    }, 80);

    if (state.timerInterval) clearInterval(state.timerInterval);
    state.timerInterval = setInterval(() => {
      state.timeLeft--;
      document.getElementById('timer-num').textContent = state.timeLeft;
      const pct = state.timeLeft / secs;

      // Scoreboard szinkron: minden másodperces tick
      ScoreboardSync.timerTick(state.timeLeft, secs);

      if (state.timeLeft <= 3 && state.timeLeft > 0) SoundEngine.play('beep');
      else if (state.timeLeft <= 10) SoundEngine.play('tick-fast');
      else SoundEngine.play('tick');

      if (pct < 0.25) arc.style.stroke = '#e84040';
      else if (pct < 0.5) arc.style.stroke = '#f5a623';

      if (state.timeLeft <= 0) {
        clearInterval(state.timerInterval);
        state.timerInterval = null;
        SoundEngine.play('buzzer');
        document.getElementById('btn-solved').style.display = 'none';
        document.getElementById('btn-done').style.display = '';
        // Scoreboard szinkron: lejárt az idő -> piros
        ScoreboardSync.timeout(state.currentWord, state.currentPoints);
        UI.showState('timeout');
      }
    }, 1000);
  },

  /* ===== MEGOLDVA GOMB ===== */
  solved() {
    // Időzítő leállítása
    if (state.timerInterval) { clearInterval(state.timerInterval); state.timerInterval = null; }

    // Ünneplő hang + konfetti
    SoundEngine.play('cheer');

    // Scoreboard szinkron: megoldva -> zöld
    ScoreboardSync.solved(state.currentWord, state.currentPoints);

    document.getElementById('solved-word-recap').textContent = state.currentWord || '';
    UI.showState('solved');
    UI.launchConfetti();
  },

  reset() {
    SoundEngine.play('btn-click');
    if (state.timerInterval) { clearInterval(state.timerInterval); state.timerInterval = null; }
    state.currentWord = null;
    state.currentMode = null;
    state.currentPoints = null;
    state.threeCards = [];
    state.selectedPick3Index = null;
    ScoreboardSync.idle();
    UI.showState('idle');
  }
};

/* ===== INIT ===== */
function init() {
  const starsEl = document.getElementById('stars');
  for (let i = 0; i < 80; i++) {
    const s = document.createElement('div');
    s.className = 'star';
    const size = Math.random() * 2.5 + 1;
    s.style.cssText = `left:${Math.random()*100}%;top:${Math.random()*100}%;width:${size}px;height:${size}px;--dur:${(Math.random()*4+2).toFixed(1)}s;--op:${(Math.random()*0.5+0.2).toFixed(2)};animation-delay:${(Math.random()*5).toFixed(1)}s;`;
    starsEl.appendChild(s);
  }
  const cat = CATEGORIES.find(c => c.id === state.activeCategoryId);
  if (cat) document.getElementById('active-cat-name').textContent = cat.name;
  document.getElementById('gm-password-input').addEventListener('keydown', e => { if (e.key === 'Enter') UI.gmLogin(); });
  ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange'].forEach(ev => {
    document.addEventListener(ev, () => {
      const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement);
      const icon = document.getElementById('fs-icon');
      if (icon) icon.className = isFs ? 'ti ti-arrows-minimize' : 'ti ti-arrows-maximize';
    });
  });
  UI.showState('idle');
}

document.addEventListener('DOMContentLoaded', init);
