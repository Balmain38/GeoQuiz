'use strict';

/* ---------------------------------------------------------------
   ÉTAT GLOBAL
--------------------------------------------------------------- */
const state = {
  pays: [],
  departements: [],
  currentScreen: 'screen-home',
  screenStack: [],
  quiz: {
    mode: 'capitales',      // 'capitales' | 'departements'
    direction: 0,           // 0 = question->réponse par défaut, 1 = inversé
    filter: 'all',
    pool: [],
    current: null,
    score: 0,
    total: 0,
    answered: false
  },
  map: {
    mode: 'monde',          // 'monde' | 'france'
    filter: 'all',
    pool: [],
    current: null,
    guess: null,
    answered: false,
    score: 0,
    total: 0
  }
};

/* ---------------------------------------------------------------
   CONTOURS APPROXIMATIFS (schématiques, non topographiques)
   Utilisés uniquement comme repère visuel pour le jeu de localisation.
--------------------------------------------------------------- */
const FRANCE_OUTLINE = [
  [51.03, 2.38], [50.95, 1.85], [50.73, 1.61], [50.52, 1.59], [49.93, 1.08],
  [49.49, 0.11], [49.65, -1.62], [48.65, -2.03], [48.39, -4.49], [47.99, -4.10],
  [47.75, -3.37], [47.28, -2.21], [46.16, -1.15], [45.63, -1.03], [44.66, -1.17],
  [43.49, -1.48], [43.36, -1.77], [43.00, -0.50], [42.97, 1.61], [42.70, 2.90],
  [43.18, 3.00], [43.61, 3.88], [43.30, 5.37], [43.12, 5.93], [43.70, 7.27],
  [43.78, 7.50], [44.60, 6.80], [45.19, 5.72], [46.20, 6.15], [46.80, 6.30],
  [47.24, 6.02], [47.55, 7.10], [47.75, 7.34], [48.58, 7.75], [49.02, 8.10],
  [49.11, 7.07], [49.52, 5.76], [49.77, 4.72], [50.28, 3.97], [50.63, 3.06],
  [51.03, 2.38]
];
const CORSE_OUTLINE = [
  [43.02, 9.45], [42.60, 9.50], [42.15, 9.55], [41.58, 9.23], [41.38, 8.77],
  [41.75, 8.60], [42.25, 8.75], [42.68, 8.75], [43.02, 9.35], [43.02, 9.45]
];

const WORLD_BOUNDS = { latMin: -58, latMax: 78, lngMin: -170, lngMax: 180 };

/* ---------------------------------------------------------------
   UTILITAIRES
--------------------------------------------------------------- */
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function pickRandom(arr, n) { return shuffle(arr).slice(0, n); }
function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}
function $(id) { return document.getElementById(id); }

/* ---------------------------------------------------------------
   CHARGEMENT DES DONNÉES
--------------------------------------------------------------- */
async function loadData() {
  const [pays, deps] = await Promise.all([
    fetch('data/pays.json').then(r => r.json()),
    fetch('data/departements.json').then(r => r.json())
  ]);
  state.pays = pays;
  state.departements = deps;
}

/* ---------------------------------------------------------------
   NAVIGATION
--------------------------------------------------------------- */
function showScreen(id, opts = {}) {
  document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
  $(id).classList.remove('hidden');
  state.currentScreen = id;

  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  const matchingTab = [...document.querySelectorAll('.tab')].find(t => t.dataset.nav === id);
  if (matchingTab) matchingTab.classList.add('active');

  $('btnBack').classList.toggle('hidden', id === 'screen-home');
  $('scorePill').hidden = true;

  const titles = {
    'screen-home': 'GeoQuiz',
    'screen-quiz': opts.mode === 'departements' ? 'Départements' : 'Capitales',
    'screen-map': opts.mode === 'france' ? 'Carte de France' : 'Carte du monde'
  };
  $('screenTitle').textContent = titles[id] || 'GeoQuiz';

  if (id === 'screen-quiz') {
    initQuiz(opts.mode || state.quiz.mode);
    $('scorePill').hidden = false;
  }
  if (id === 'screen-map') {
    initMap(opts.mode || state.map.mode);
    $('scorePill').hidden = false;
  }
}

$('btnBack').addEventListener('click', () => showScreen('screen-home'));

document.querySelectorAll('[data-screen]').forEach(btn => {
  btn.addEventListener('click', () => showScreen(btn.dataset.screen, { mode: btn.dataset.mode }));
});
document.querySelectorAll('.tab[data-nav]').forEach(btn => {
  btn.addEventListener('click', () => showScreen(btn.dataset.nav, { mode: btn.dataset.mode }));
});

/* ---------------------------------------------------------------
   QUIZ (capitales / départements)
--------------------------------------------------------------- */
const CONTINENTS = ['all', 'Europe', 'Asie', 'Afrique', 'Amérique', 'Océanie'];

function buildQuizFilterOptions() {
  const sel = $('quizFilter');
  sel.innerHTML = '';
  if (state.quiz.mode === 'capitales') {
    CONTINENTS.forEach(c => {
      const o = document.createElement('option');
      o.value = c;
      o.textContent = c === 'all' ? 'Tous les continents' : c;
      sel.appendChild(o);
    });
  } else {
    const o1 = document.createElement('option');
    o1.value = 'all'; o1.textContent = 'Tous les départements (101)';
    const o2 = document.createElement('option');
    o2.value = 'metro'; o2.textContent = 'Métropole uniquement (96)';
    const o3 = document.createElement('option');
    o3.value = 'dom'; o3.textContent = 'Outre-mer uniquement (5)';
    sel.append(o1, o2, o3);
  }
  sel.value = state.quiz.filter;
}

function directionLabels() {
  if (state.quiz.mode === 'capitales') return ['Pays → Capitale', 'Capitale → Pays'];
  return ['N° → Préfecture', 'Préfecture → N° / Nom'];
}

function initQuiz(mode) {
  state.quiz.mode = mode;
  state.quiz.filter = 'all';
  state.quiz.score = 0;
  state.quiz.total = 0;
  buildQuizFilterOptions();
  const labels = directionLabels();
  const segs = document.querySelectorAll('#quizDirectionToggle .seg');
  segs[0].textContent = labels[0];
  segs[1].textContent = labels[1];
  segs.forEach(s => s.classList.toggle('active', Number(s.dataset.dir) === state.quiz.direction));
  buildQuizPool();
  nextQuestion();
}

function buildQuizPool() {
  if (state.quiz.mode === 'capitales') {
    state.quiz.pool = state.quiz.filter === 'all'
      ? state.pays
      : state.pays.filter(p => p.continent === state.quiz.filter);
  } else {
    if (state.quiz.filter === 'all') state.quiz.pool = state.departements;
    else if (state.quiz.filter === 'metro') state.quiz.pool = state.departements.filter(d => !d.num.startsWith('97') && !d.num.startsWith('98'));
    else state.quiz.pool = state.departements.filter(d => d.num.startsWith('97') || d.num.startsWith('98'));
  }
}

$('quizFilter').addEventListener('change', e => {
  state.quiz.filter = e.target.value;
  buildQuizPool();
  nextQuestion();
});

document.querySelectorAll('#quizDirectionToggle .seg').forEach(seg => {
  seg.addEventListener('click', () => {
    state.quiz.direction = Number(seg.dataset.dir);
    document.querySelectorAll('#quizDirectionToggle .seg').forEach(s =>
      s.classList.toggle('active', s === seg));
    nextQuestion();
  });
});

function questionAnswerFor(item) {
  const cap = state.quiz.mode === 'capitales';
  if (cap) {
    return state.quiz.direction === 0
      ? { q: item.nom, a: item.capitale }
      : { q: item.capitale, a: item.nom };
  } else {
    return state.quiz.direction === 0
      ? { q: `Département n°${item.num}`, a: item.prefecture }
      : { q: `Préfecture : ${item.prefecture}`, a: `${item.nom} (n°${item.num})` };
  }
}

function nextQuestion() {
  if (state.quiz.pool.length < 4) return;
  const item = pickRandom(state.quiz.pool, 1)[0];
  state.quiz.current = item;
  state.quiz.answered = false;

  const { q, a } = questionAnswerFor(item);
  $('quizQuestion').textContent = q;
  $('quizAnswerReveal').classList.add('hidden');
  $('quizAnswerReveal').textContent = '';
  $('btnShowAnswer').classList.remove('hidden');
  $('btnNext').classList.add('hidden');

  // Choix multiples : 1 bonne + 3 mauvaises du même pool
  const others = state.quiz.pool.filter(p => p !== item);
  const wrongItems = pickRandom(others, Math.min(3, others.length));
  const choices = shuffle([item, ...wrongItems]);

  const box = $('quizChoices');
  box.innerHTML = '';
  choices.forEach(choice => {
    const { a: choiceAnswer } = questionAnswerFor(choice);
    const btn = document.createElement('button');
    btn.className = 'choice-btn';
    btn.textContent = choiceAnswer;
    btn.addEventListener('click', () => selectAnswer(btn, choiceAnswer, a));
    box.appendChild(btn);
  });

  $('scoreVal').textContent = state.quiz.score;
  $('scoreTotal').textContent = state.quiz.total;
}

function selectAnswer(btn, chosen, correct) {
  if (state.quiz.answered) return;
  state.quiz.answered = true;
  state.quiz.total++;
  const isCorrect = chosen === correct;
  if (isCorrect) state.quiz.score++;

  document.querySelectorAll('.choice-btn').forEach(b => {
    b.disabled = true;
    const { textContent } = b;
    if (textContent === correct) b.classList.add('correct');
    else if (b === btn) b.classList.add('wrong');
  });

  $('scoreVal').textContent = state.quiz.score;
  $('scoreTotal').textContent = state.quiz.total;
  $('btnShowAnswer').classList.add('hidden');
  $('btnNext').classList.remove('hidden');
}

$('btnShowAnswer').addEventListener('click', () => {
  const { a } = questionAnswerFor(state.quiz.current);
  $('quizAnswerReveal').textContent = a;
  $('quizAnswerReveal').classList.remove('hidden');
  document.querySelectorAll('.choice-btn').forEach(b => {
    b.disabled = true;
    if (b.textContent === a) b.classList.add('correct');
  });
  state.quiz.answered = true;
  state.quiz.total++;
  $('scoreTotal').textContent = state.quiz.total;
  $('btnShowAnswer').classList.add('hidden');
  $('btnNext').classList.remove('hidden');
});

$('btnNext').addEventListener('click', nextQuestion);

/* ---------------------------------------------------------------
   CARTE (localisation)
--------------------------------------------------------------- */
const MAP_VIEW = { w: 1000, h: 560 };

function project(lat, lng, mode) {
  if (mode === 'france') {
    const latRef = 46.5;
    const lngMin = -5.4, lngMax = 9.8, latMin = 41.0, latMax = 51.3;
    const cos = Math.cos(latRef * Math.PI / 180);
    const x0 = lngMin * cos, x1 = lngMax * cos;
    const px = ((lng * cos) - x0) / (x1 - x0);
    const py = 1 - (lat - latMin) / (latMax - latMin);
    const pad = 40;
    return {
      x: pad + px * (MAP_VIEW.w - pad * 2),
      y: pad + py * (MAP_VIEW.h - pad * 2)
    };
  }
  // monde : équirectangulaire simple
  const px = (lng - WORLD_BOUNDS.lngMin) / (WORLD_BOUNDS.lngMax - WORLD_BOUNDS.lngMin);
  const py = 1 - (lat - WORLD_BOUNDS.latMin) / (WORLD_BOUNDS.latMax - WORLD_BOUNDS.latMin);
  return { x: px * MAP_VIEW.w, y: py * MAP_VIEW.h };
}

function outlineToPoints(outline, mode) {
  return outline.map(([lat, lng]) => {
    const { x, y } = project(lat, lng, mode);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

function drawMapBackground(mode) {
  const svg = $('mapSvg');
  svg.innerHTML = '';
  svg.setAttribute('viewBox', `0 0 ${MAP_VIEW.w} ${MAP_VIEW.h}`);

  const bg = svgEl('rect', { x: 0, y: 0, width: MAP_VIEW.w, height: MAP_VIEW.h, fill: '#0e1a17' });
  svg.appendChild(bg);

  if (mode === 'france') {
    svg.appendChild(svgEl('polygon', {
      points: outlineToPoints(FRANCE_OUTLINE, 'france'),
      fill: '#1c2e28', stroke: '#3a5c50', 'stroke-width': 2, 'stroke-linejoin': 'round'
    }));
    svg.appendChild(svgEl('polygon', {
      points: outlineToPoints(CORSE_OUTLINE, 'france'),
      fill: '#1c2e28', stroke: '#3a5c50', 'stroke-width': 2, 'stroke-linejoin': 'round'
    }));
  } else {
    // graticule monde (repère, pas un contour de côtes)
    for (let lat = -60; lat <= 90; lat += 30) {
      const a = project(lat, WORLD_BOUNDS.lngMin, 'monde');
      const b = project(lat, WORLD_BOUNDS.lngMax, 'monde');
      const isEq = lat === 0;
      svg.appendChild(svgEl('line', {
        x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        stroke: isEq ? '#3a5c50' : '#1c2e28', 'stroke-width': isEq ? 1.5 : 1
      }));
    }
    for (let lng = -180; lng <= 180; lng += 30) {
      const a = project(WORLD_BOUNDS.latMin, lng, 'monde');
      const b = project(WORLD_BOUNDS.latMax, lng, 'monde');
      svg.appendChild(svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: '#1c2e28', 'stroke-width': 1 }));
    }
    const labels = [
      ['EUROPE', 50, 20], ['ASIE', 55, 95], ['AFRIQUE', 5, 20],
      ['AMÉRIQUE DU NORD', 45, -100], ['AMÉRIQUE DU SUD', -15, -60], ['OCÉANIE', -25, 135]
    ];
    labels.forEach(([txt, lat, lng]) => {
      const { x, y } = project(lat, lng, 'monde');
      svg.appendChild(svgEl('text', {
        x, y, fill: '#3a5c50', 'font-size': 13, 'text-anchor': 'middle', 'font-weight': 600, 'letter-spacing': 1
      })).textContent = txt;
    });
  }
}

function mapPoolFor(mode) {
  if (mode === 'france') return state.departements;
  return state.pays;
}

function buildMapFilterOptions() {
  const sel = $('mapFilter');
  sel.innerHTML = '';
  const o1 = document.createElement('option');
  o1.value = 'monde'; o1.textContent = '🌍 Pays du monde';
  const o2 = document.createElement('option');
  o2.value = 'france'; o2.textContent = '🇫🇷 Départements français';
  sel.append(o1, o2);
  sel.value = state.map.mode;
}

$('mapFilter').addEventListener('change', e => {
  initMap(e.target.value);
});

function initMap(mode) {
  state.map.mode = mode;
  state.map.score = 0;
  state.map.total = 0;
  buildMapFilterOptions();
  state.map.pool = mapPoolFor(mode);
  drawMapBackground(mode);
  nextMapQuestion();
}

function labelFor(item, mode) {
  return mode === 'france' ? `${item.nom} (${item.num})` : item.nom;
}

function nextMapQuestion() {
  const pool = state.map.pool;
  const item = pickRandom(pool, 1)[0];
  state.map.current = item;
  state.map.answered = false;
  state.map.guess = null;
  $('mapTargetName').textContent = labelFor(item, state.map.mode);
  $('mapFeedback').textContent = '';
  $('mapFeedback').className = 'map-feedback';
  $('btnMapNext').classList.add('hidden');
  $('btnMapReveal').classList.remove('hidden');
  drawMapBackground(state.map.mode);
  $('scoreVal').textContent = state.map.score;
  $('scoreTotal').textContent = state.map.total;
}

function toleranceKm(mode) {
  return mode === 'france' ? 45 : 450;
}

$('mapSvg').addEventListener('click', e => {
  if (state.map.answered) return;
  const svg = $('mapSvg');
  const pt = svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  const loc = pt.matrixTransform(svg.getScreenCTM().inverse());
  handleMapGuess(loc.x, loc.y);
});

function handleMapGuess(x, y) {
  state.map.answered = true;
  state.map.total++;
  const item = state.map.current;
  const mode = state.map.mode;
  const truth = project(item.lat, item.lng, mode);

  // reconvertir le clic (x,y) en lat/lng approx pour calcul de distance réelle
  const guessLatLng = unproject(x, y, mode);
  const distKm = haversineKm(guessLatLng.lat, guessLatLng.lng, item.lat, item.lng);
  const tol = toleranceKm(mode);
  const good = distKm <= tol;
  if (good) state.map.score++;

  const svg = $('mapSvg');
  svg.appendChild(svgEl('circle', { cx: x, cy: y, r: 7, fill: good ? '#2a9d8f' : '#e76f51', stroke: '#0b1210', 'stroke-width': 2 }));
  svg.appendChild(svgEl('circle', { cx: truth.x, cy: truth.y, r: 6, fill: '#e9c46a', stroke: '#0b1210', 'stroke-width': 2 }));
  svg.appendChild(svgEl('line', { x1: x, y1: y, x2: truth.x, y2: truth.y, stroke: '#e9c46a', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }));

  const fb = $('mapFeedback');
  fb.textContent = good
    ? `✅ ${labelFor(item, mode)} — à ${Math.round(distKm)} km de ta réponse`
    : `❌ ${labelFor(item, mode)} — à ${Math.round(distKm)} km de ta réponse`;
  fb.className = 'map-feedback ' + (good ? 'good' : 'bad');

  $('scoreVal').textContent = state.map.score;
  $('scoreTotal').textContent = state.map.total;
  $('btnMapNext').classList.remove('hidden');
  $('btnMapReveal').classList.add('hidden');
}

function unproject(x, y, mode) {
  if (mode === 'france') {
    const latRef = 46.5;
    const lngMin = -5.4, lngMax = 9.8, latMin = 41.0, latMax = 51.3;
    const cos = Math.cos(latRef * Math.PI / 180);
    const x0 = lngMin * cos, x1 = lngMax * cos;
    const pad = 40;
    const px = (x - pad) / (MAP_VIEW.w - pad * 2);
    const py = (y - pad) / (MAP_VIEW.h - pad * 2);
    const lng = ((px * (x1 - x0)) + x0) / cos;
    const lat = latMin + (1 - py) * (latMax - latMin);
    return { lat, lng };
  }
  const px = x / MAP_VIEW.w;
  const py = y / MAP_VIEW.h;
  const lng = WORLD_BOUNDS.lngMin + px * (WORLD_BOUNDS.lngMax - WORLD_BOUNDS.lngMin);
  const lat = WORLD_BOUNDS.latMax - py * (WORLD_BOUNDS.latMax - WORLD_BOUNDS.latMin);
  return { lat, lng };
}

$('btnMapReveal').addEventListener('click', () => {
  if (state.map.answered) return;
  const item = state.map.current;
  const truth = project(item.lat, item.lng, state.map.mode);
  const svg = $('mapSvg');
  svg.appendChild(svgEl('circle', { cx: truth.x, cy: truth.y, r: 7, fill: '#e9c46a', stroke: '#0b1210', 'stroke-width': 2 }));
  $('mapFeedback').textContent = `📍 ${labelFor(item, state.map.mode)}`;
  state.map.answered = true;
  state.map.total++;
  $('scoreTotal').textContent = state.map.total;
  $('btnMapNext').classList.remove('hidden');
  $('btnMapReveal').classList.add('hidden');
});

$('btnMapNext').addEventListener('click', nextMapQuestion);

/* ---------------------------------------------------------------
   INIT
--------------------------------------------------------------- */
async function main() {
  await loadData();
  showScreen('screen-home');

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js').catch(() => {});
  }
}
main();
