/* ==========================================================================
   3T — Test Time Tracker
   "Fiscal de prova digital" para simulados de vestibular.
   Versão standalone (fora do claude.ai): React via globais UMD,
   persistência via localStorage.
   ========================================================================== */
const {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback
} = React;

/* ----------------------------- Dados de provas ---------------------------- */
const EXAMS = [{
  id: "enem",
  name: "ENEM",
  days: [{
    id: "d1",
    label: "1º dia",
    duration: 330,
    hint: "Duração sugerida: 5h30 (edite se necessário)"
  }, {
    id: "d2",
    label: "2º dia",
    duration: 300,
    hint: "Duração sugerida: 5h (edite se necessário)"
  }]
}, {
  id: "unb",
  name: "UnB",
  selectorLabel: "Modalidade",
  days: [{
    id: "vest",
    label: "Vestibular",
    duration: 300,
    hint: "Duração: 5h (os dois dias têm a mesma duração — sem seleção de dia)"
  }, {
    id: "pas",
    label: "PAS",
    duration: 300,
    hint: "Duração: 5h — as três etapas são idênticas; indique PAS 1, 2 ou 3 no nome da sessão"
  }]
}, {
  id: "ufg",
  name: "UFG",
  selectorLabel: "Turno",
  days: [{
    id: "manha",
    label: "Manhã",
    duration: 180,
    hint: "Bloco da manhã: 3h (mesmo dia do bloco da tarde)"
  }, {
    id: "tarde",
    label: "Tarde",
    duration: 240,
    hint: "Bloco da tarde: 4h (mesmo dia do bloco da manhã)"
  }]
}, {
  id: "fuvest",
  name: "FUVEST",
  days: [{
    id: "f1",
    label: "1ª fase",
    duration: 300,
    hint: "Duração sugerida: 5h (edite se necessário)"
  }, {
    id: "f2d1",
    label: "2ª fase — dia 1",
    duration: 240,
    hint: "Duração sugerida: 4h (edite se necessário)"
  }, {
    id: "f2d2",
    label: "2ª fase — dia 2",
    duration: 240,
    hint: "Duração sugerida: 4h (edite se necessário)"
  }]
}, {
  id: "custom",
  name: "Personalizar",
  days: [{
    id: "livre",
    label: "Sessão livre",
    duration: null,
    hint: "Monte sua grade do zero"
  }]
}];
const STORE_KEYS = {
  presets: "t3-presets",
  sessions: "t3-sessions"
};

/* ------------------------------- Utilitários ------------------------------ */
const pad = n => String(n).padStart(2, "0");
const minToLabel = min => `${Math.floor(min / 60)}:${pad(min % 60)}`;
const secToHMS = s => {
  s = Math.max(0, Math.floor(s));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`;
};
const uid = () => Math.random().toString(36).slice(2, 9);
function genMarks(durationMin, stepMin, finalStepMin, finalFromMin) {
  if (!durationMin || !stepMin || stepMin <= 0) return [];
  const set = new Set();
  const cut = Math.max(0, Number(finalFromMin) || 0);
  for (let m = durationMin; m >= Math.max(cut, stepMin); m -= stepMin) set.add(m);
  if (finalStepMin > 0 && cut > 0) {
    for (let m = Math.min(cut, durationMin); m >= finalStepMin; m -= finalStepMin) set.add(m);
  }
  if (set.size === 0) for (let m = durationMin; m >= stepMin; m -= stepMin) set.add(m);
  return [...set].sort((a, b) => b - a);
}

/* ------------------------- Armazenamento persistente ----------------------
   Fora do claude.ai usamos localStorage, com a mesma interface async e
   try/catch: se o navegador bloquear, o app segue em memória.            */
async function storeGet(key) {
  try {
    const v = window.localStorage.getItem(key);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}
async function storeSet(key, val) {
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------- Web Audio -------------------------------- */
let _audioCtx = null;
function getCtx() {
  try {
    if (!_audioCtx) _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (_audioCtx.state === "suspended") _audioCtx.resume();
    return _audioCtx;
  } catch {
    return null;
  }
}
function playTick() {
  const ctx = getCtx();
  if (!ctx) return;
  const click = (freq, t) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.09);
  };
  const t0 = ctx.currentTime + 0.02;
  click(1250, t0);
  click(880, t0 + 0.22);
  click(1250, t0 + 0.44);
}
function playNotifTan() {
  const ctx = getCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.02;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = 740;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.45, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + 0.32);
}
function playPencil() {
  const ctx = getCtx();
  if (!ctx) return;
  const dur = 0.55;
  const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const p = i / data.length;
    data[i] = (Math.random() * 2 - 1) * Math.pow(Math.sin(Math.PI * p), 0.7);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 1.1;
  const t0 = ctx.currentTime + 0.02;
  bp.frequency.setValueAtTime(2100, t0);
  bp.frequency.linearRampToValueAtTime(3100, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.55, t0);
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

/* --------------------------------- Estilos -------------------------------- */
const CSS = `
.t3, .t3 * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
.t3 {
  --paper: #FBFAF4;
  --board: #FFFFFF;
  --ink: #22314F;
  --ink-soft: #5C6B8A;
  --line: #DCD9CC;
  --strike: #C4362F;
  --accent: #22314F;
  --tape: #F2D06B;
  --done-bg: #F4F1E6;
  min-height: 100vh;
  background: var(--paper);
  color: var(--ink);
  font-family: 'Public Sans', system-ui, sans-serif;
  display: flex; flex-direction: column; align-items: center;
}
.t3.dark {
  --paper: #12151C;
  --board: #1A1F2A;
  --ink: #E8E4D8;
  --ink-soft: #9AA3B5;
  --line: #303747;
  --strike: #E06055;
  --accent: #E8E4D8;
  --tape: #B08D3E;
  --done-bg: #161A22;
}
.t3 .shell { width: 100%; max-width: 480px; padding: 16px 16px 96px; flex: 1; }
.t3 h1.logo {
  font-family: 'Caveat', cursive; font-weight: 700; font-size: 56px;
  margin: 8px 0 0; line-height: 1; letter-spacing: 1px;
}
.t3 .logo small { font-family: 'Public Sans'; font-size: 12px; font-weight: 700;
  letter-spacing: 2.5px; text-transform: uppercase; color: var(--ink-soft); display:block; margin-top:2px; }
.t3 .sub { color: var(--ink-soft); font-size: 14px; margin: 6px 0 20px; }

.t3 button { font-family: inherit; cursor: pointer; }
.t3 .btn {
  width: 100%; border: 2px solid var(--ink); background: var(--board); color: var(--ink);
  border-radius: 14px; padding: 16px 18px; font-size: 17px; font-weight: 700;
  display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;
  box-shadow: 3px 3px 0 var(--line); transition: transform .06s;
}
.t3 .btn:active { transform: translate(2px,2px); box-shadow: 0 0 0 var(--line); }
.t3 .btn .arrow { font-family:'Caveat'; font-size: 24px; }
.t3 .btn.ghost { border-style: dashed; font-weight: 600; box-shadow: none; }
.t3 .btn.primary { background: var(--ink); color: var(--paper); border-color: var(--ink); justify-content: center; font-size:18px; letter-spacing:1px; }
.t3.dark .btn.primary { background: var(--tape); color:#12151C; border-color: var(--tape); }

.t3 .back { background:none; border:none; color: var(--ink-soft); font-size:15px; font-weight:600; padding:8px 0; margin-bottom:4px; }
.t3 .card { background: var(--board); border:1.5px solid var(--line); border-radius:14px; padding:14px; margin-bottom:14px; }
.t3 .card h3 { margin:0 0 10px; font-size:13px; text-transform:uppercase; letter-spacing:1.5px; color:var(--ink-soft); }
.t3 label.f { display:block; font-size:13px; font-weight:600; color:var(--ink-soft); margin:10px 0 4px; }
.t3 input[type=text], .t3 input[type=number], .t3 textarea {
  width:100%; border:1.5px solid var(--line); background:var(--paper); color:var(--ink);
  border-radius:10px; padding:11px 12px; font-size:16px; font-family:inherit;
}
.t3 input:focus, .t3 textarea:focus { outline:2px solid var(--ink-soft); }
.t3 .row { display:flex; gap:10px; }
.t3 .row > * { flex:1; }

.t3 .chip { border:1.5px solid var(--line); background:var(--paper); color:var(--ink);
  border-radius:999px; padding:9px 14px; font-size:14px; font-weight:600; margin:0 8px 8px 0; }
.t3 .chip.on { background:var(--ink); color:var(--paper); border-color:var(--ink); }
.t3.dark .chip.on { background:var(--tape); color:#12151C; border-color:var(--tape); }

.t3 .opt { display:flex; align-items:flex-start; gap:10px; padding:10px 8px; border-radius:10px; }
.t3 .opt input { margin-top:3px; width:18px; height:18px; accent-color:var(--strike); }
.t3 .opt .t { flex:1; font-size:15px; font-weight:700; }
.t3 .opt .d { display:block; font-size:13px; color:var(--ink-soft); font-weight:400; margin-top:5px; line-height:1.4; }
.t3 .qmark { border:1.5px solid var(--ink-soft); color:var(--ink-soft); background:none; border-radius:50%;
  width:22px; height:22px; font-size:13px; font-weight:700; line-height:1; flex-shrink:0; }
.t3 .hintbox { background:var(--done-bg); border:1px dashed var(--line); border-radius:10px;
  padding:10px 12px; font-size:13px; color:var(--ink-soft); margin:6px 0 4px; }

.t3 .markchip { display:inline-flex; align-items:center; gap:6px; font-family:'Caveat'; font-size:22px; font-weight:700;
  border:1.5px solid var(--line); border-radius:10px; padding:2px 6px 2px 10px; margin:0 8px 8px 0; background:var(--paper); }
.t3 .markchip button { background:none; border:none; color:var(--strike); font-size:16px; font-weight:800; padding:2px 6px; }

.t3 .notifitem { border:1.5px solid var(--line); border-radius:10px; padding:10px 12px; margin-bottom:8px; background:var(--paper); }
.t3 .notifitem b { display:block; }
.t3 .notifitem i { color:var(--ink-soft); font-size:14px; }
.t3 .notifitem .when { font-size:12px; font-weight:700; color:var(--strike); margin-top:4px; }
.t3 .mini { background:none; border:none; color:var(--ink-soft); font-size:13px; font-weight:700; text-decoration:underline; padding:4px 8px 4px 0; }

.t3 .boardwrap { position:relative; background:var(--board); border:2px solid var(--ink);
  border-radius:6px; padding:26px 14px 18px; box-shadow: 5px 5px 0 var(--line); }
.t3 .tape { position:absolute; top:-12px; left:50%; transform:translateX(-50%) rotate(-2deg);
  background:var(--tape); width:110px; height:24px; opacity:.9; border-radius:2px; }
.t3 .boardtitle { text-align:center; font-family:'Caveat'; font-size:26px; font-weight:700; margin-bottom:10px; }
.t3 .plaques { display:flex; flex-wrap:wrap; gap:10px; justify-content:center; }
.t3 .plq { position:relative; font-family:'Caveat'; font-weight:700; font-size:34px; line-height:1;
  padding:10px 14px 8px; border:2px solid var(--ink); border-radius:8px; min-width:86px; text-align:center;
  background:var(--paper); transition: opacity .4s, background .4s; }
.t3 .plq.done { opacity:.45; background:var(--done-bg); }
.t3 .plq svg { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
.t3 .plq svg line { stroke: var(--strike); stroke-width:4; stroke-linecap:round;
  stroke-dasharray: 160; stroke-dashoffset: 160; }
.t3 .plq.done svg line { animation: t3strike .5s ease-out forwards; }
@keyframes t3strike { to { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) {
  .t3 .plq.done svg line { animation:none; stroke-dashoffset:0; }
}

.t3 .fab { position:fixed; bottom:20px; right:18px; z-index:40; display:flex; flex-direction:column; align-items:flex-end; gap:10px; }
.t3 .fabbtn { width:56px; height:56px; border-radius:50%; border:2px solid var(--ink); background:var(--board);
  color:var(--ink); font-size:24px; box-shadow:3px 3px 0 var(--line); }
.t3 .fabmenu { background:var(--board); border:2px solid var(--ink); border-radius:14px; padding:10px;
  box-shadow:3px 3px 0 var(--line); width:230px; }
.t3 .fabmenu .chip { display:block; width:100%; text-align:left; margin:0 0 6px; }
.t3 .sessiontop { display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; gap:8px; }
.t3 .iconbtn { border:1.5px solid var(--line); background:var(--board); color:var(--ink);
  border-radius:10px; padding:8px 12px; font-size:14px; font-weight:700; }
.t3 .clock { text-align:center; font-variant-numeric: tabular-nums; font-size:44px; font-weight:800; letter-spacing:1px; margin:8px 0 2px; }
.t3 .clocksub { text-align:center; color:var(--ink-soft); font-size:13px; margin-bottom:12px; }

.t3 .flash { position:fixed; inset:0; z-index:90; pointer-events:none; }
.t3 .toast { position:fixed; left:50%; transform:translateX(-50%); bottom:96px; z-index:95;
  background:var(--ink); color:var(--paper); border-radius:14px; padding:14px 18px; width:min(92vw,420px);
  box-shadow:4px 4px 0 rgba(0,0,0,.25); }
.t3.dark .toast { background:var(--tape); color:#12151C; }
.t3 .toast b { display:block; font-size:16px; }
.t3 .toast i { font-size:14px; opacity:.9; }
.t3 .toast button { margin-top:8px; background:none; border:1.5px solid currentColor; color:inherit;
  border-radius:999px; padding:5px 14px; font-weight:700; font-size:13px; }

.t3 .timeline { border-left:2px solid var(--line); margin-left:8px; padding-left:16px; }
.t3 .tl { position:relative; margin-bottom:12px; }
.t3 .tl::before { content:""; position:absolute; left:-21px; top:5px; width:8px; height:8px; border-radius:50%; background:var(--strike); }
.t3 .tl .tt { font-size:12px; font-weight:800; color:var(--ink-soft); font-variant-numeric: tabular-nums; }
.t3 .tl .tx { font-size:15px; }
.t3 .empty { color:var(--ink-soft); font-size:14px; text-align:center; padding:24px 8px; }
.t3 details.sess { border:1.5px solid var(--line); border-radius:12px; background:var(--board); margin-bottom:10px; padding:0 14px; }
.t3 details.sess summary { padding:14px 0; font-weight:700; font-size:15px; cursor:pointer; list-style:none; display:flex; justify-content:space-between; gap:8px; }
.t3 details.sess summary .meta { color:var(--ink-soft); font-weight:600; font-size:13px; white-space:nowrap; }
.t3 .help p { font-size:15px; line-height:1.55; }
.t3 .help h4 { margin:18px 0 4px; font-size:15px; }
.t3 .modal { position:fixed; inset:0; z-index:80; background:rgba(0,0,0,.45); display:flex; align-items:flex-end; justify-content:center; }
.t3 .modal .box { background:var(--board); color:var(--ink); width:100%; max-width:480px; border-radius:18px 18px 0 0; padding:18px 16px 24px; }
.t3 .colorrow { display:flex; align-items:center; gap:12px; margin-top:8px; }
.t3 .colorrow input[type=color] { width:48px; height:36px; border:1.5px solid var(--line); border-radius:8px; background:none; padding:2px; }
.t3 .colorrow span { font-size:13px; color:var(--ink-soft); font-weight:600; }
`;

/* ============================== COMPONENTE ================================ */
function T3App() {
  const [screen, setScreen] = useState("home");
  const [dark, setDark] = useState(false);
  const [storageOk, setStorageOk] = useState(null);
  const [presets, setPresets] = useState({});
  const [sessions, setSessions] = useState([]);
  const [config, setConfig] = useState(null);
  const [live, setLive] = useState(null);
  const [lastSummary, setLastSummary] = useState(null);
  useEffect(() => {
    (async () => {
      const p = await storeGet(STORE_KEYS.presets);
      const s = await storeGet(STORE_KEYS.sessions);
      if (p) setPresets(p);
      if (s) setSessions(s);
      const ok = await storeSet(STORE_KEYS.presets, p || {});
      setStorageOk(ok);
    })();
  }, []);
  const savePresets = useCallback(async next => {
    setPresets(next);
    await storeSet(STORE_KEYS.presets, next);
  }, []);
  const saveSessions = useCallback(async next => {
    setSessions(next);
    await storeSet(STORE_KEYS.sessions, next);
  }, []);
  function openConfig(exam) {
    const day = exam.days[0];
    setConfig(buildConfig(exam, day, presets));
    setScreen("config");
  }
  function buildConfig(exam, day, presetMap) {
    const key = `${exam.id}:${day.id}`;
    const saved = presetMap[key];
    const base = {
      examId: exam.id,
      examName: exam.name,
      dayId: day.id,
      dayLabel: day.label,
      dayHint: day.hint,
      sessionName: exam.id === "custom" ? "" : `${exam.name} ${day.label}`,
      durationMin: day.duration ?? "",
      stepMin: 30,
      finalStepMin: 15,
      finalFromMin: 60,
      extraMarks: [],
      removedMarks: [],
      warnMode: "none",
      colorA: "#FFF6D8",
      colorB: "#22314F",
      soundVariant: "tick",
      progression: "exact",
      notifications: [],
      fromPreset: false
    };
    if (saved) {
      return {
        ...base,
        ...saved,
        sessionName: saved.sessionName || base.sessionName,
        fromPreset: true
      };
    }
    return base;
  }
  function switchDay(dayId) {
    const exam = EXAMS.find(e => e.id === config.examId);
    const day = exam.days.find(d => d.id === dayId);
    setConfig(buildConfig(exam, day, presets));
  }
  const marks = useMemo(() => {
    if (!config) return [];
    const dur = Number(config.durationMin) || 0;
    const base = genMarks(dur, Number(config.stepMin) || 30, Number(config.finalStepMin) || 0, Number(config.finalFromMin) || 0);
    const all = [...new Set([...base, ...config.extraMarks])].filter(m => m > 0 && m <= dur && !config.removedMarks.includes(m)).sort((a, b) => b - a);
    return all;
  }, [config]);
  async function startSession() {
    if (!marks.length) return;
    getCtx();
    const key = `${config.examId}:${config.dayId}`;
    const {
      fromPreset,
      ...toSave
    } = config;
    await savePresets({
      ...presets,
      [key]: toSave
    });
    const durSec = Number(config.durationMin) * 60;
    const plan = marks.map((m, i) => {
      const exactAt = durSec - m * 60;
      const delayedAt = i < marks.length - 1 ? durSec - marks[i + 1] * 60 : durSec;
      return {
        min: m,
        exactAt,
        delayedAt
      };
    });
    setLive({
      cfg: {
        ...config
      },
      plan,
      durSec,
      startTs: Date.now(),
      notes: [],
      firedNotifs: [],
      crossedCount: 0
    });
    setScreen("session");
  }
  async function endSession(liveState, elapsedSec) {
    const summary = {
      id: uid(),
      name: liveState.cfg.sessionName || `${liveState.cfg.examName} ${liveState.cfg.dayLabel}`,
      examName: liveState.cfg.examName,
      dayLabel: liveState.cfg.dayLabel,
      endedAtISO: new Date().toISOString(),
      elapsedSec: Math.floor(elapsedSec),
      durationMin: Number(liveState.cfg.durationMin),
      notes: liveState.notes,
      notifications: liveState.cfg.notifications
    };
    await saveSessions([summary, ...sessions].slice(0, 40));
    setLastSummary(summary);
    setLive(null);
    setScreen("summary");
  }
  return /*#__PURE__*/React.createElement("div", {
    className: `t3 ${dark ? "dark" : ""}`
  }, /*#__PURE__*/React.createElement("style", null, CSS), /*#__PURE__*/React.createElement("div", {
    className: "shell"
  }, screen === "home" && /*#__PURE__*/React.createElement(Home, {
    storageOk: storageOk,
    onPick: openConfig,
    go: setScreen
  }), screen === "config" && config && /*#__PURE__*/React.createElement(Config, {
    config: config,
    setConfig: setConfig,
    marks: marks,
    switchDay: switchDay,
    onBack: () => setScreen("home"),
    onStart: startSession
  }), screen === "session" && live && /*#__PURE__*/React.createElement(Session, {
    live: live,
    setLive: setLive,
    dark: dark,
    setDark: setDark,
    onEnd: endSession
  }), screen === "summary" && lastSummary && /*#__PURE__*/React.createElement(Summary, {
    summary: lastSummary,
    storageOk: storageOk,
    go: setScreen
  }), screen === "history" && /*#__PURE__*/React.createElement(History, {
    sessions: sessions,
    storageOk: storageOk,
    onBack: () => setScreen("home")
  }), screen === "help" && /*#__PURE__*/React.createElement(Help, {
    onBack: () => setScreen("home")
  })));
}

/* ================================ TELA 1 ================================== */
function Home({
  storageOk,
  onPick,
  go
}) {
  const regular = EXAMS.filter(e => e.id !== "custom");
  const custom = EXAMS.find(e => e.id === "custom");
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("h1", {
    className: "logo"
  }, "3T", /*#__PURE__*/React.createElement("small", null, "Test Time Tracker")), /*#__PURE__*/React.createElement("p", {
    className: "sub"
  }, "Seu fiscal de prova digital. Escolha a prova do simulado:"), regular.map(e => /*#__PURE__*/React.createElement("button", {
    key: e.id,
    className: "btn",
    onClick: () => onPick(e)
  }, e.name, " ", /*#__PURE__*/React.createElement("span", {
    className: "arrow"
  }, "→"))), /*#__PURE__*/React.createElement("button", {
    className: "btn ghost",
    onClick: () => onPick(custom)
  }, "Personalizar (grade em branco) ", /*#__PURE__*/React.createElement("span", {
    className: "arrow"
  }, "→")), /*#__PURE__*/React.createElement("div", {
    style: {
      height: 10
    }
  }), /*#__PURE__*/React.createElement("button", {
    className: "btn ghost",
    onClick: () => go("history")
  }, "Sessões anteriores ", /*#__PURE__*/React.createElement("span", {
    className: "arrow"
  }, "→")), /*#__PURE__*/React.createElement("button", {
    className: "btn ghost",
    onClick: () => go("help")
  }, "Instruções do app ", /*#__PURE__*/React.createElement("span", {
    className: "arrow"
  }, "→")), storageOk === false && /*#__PURE__*/React.createElement("div", {
    className: "hintbox"
  }, "Armazenamento persistente indisponível neste momento. O app funciona normalmente, mas presets e histórico não serão salvos entre sessões."));
}

/* ================================ TELA 2 ================================== */
function Config({
  config,
  setConfig,
  marks,
  switchDay,
  onBack,
  onStart
}) {
  const exam = EXAMS.find(e => e.id === config.examId);
  const [tab, setTab] = useState("geral");
  const [tip, setTip] = useState(null);
  const [newMark, setNewMark] = useState("");
  const set = patch => setConfig(c => ({
    ...c,
    ...patch
  }));
  const canStart = marks.length > 0;
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("button", {
    className: "back",
    onClick: onBack
  }, "← Início"), /*#__PURE__*/React.createElement("h2", {
    style: {
      margin: "0 0 2px",
      fontSize: 24
    }
  }, config.examName), /*#__PURE__*/React.createElement("p", {
    className: "sub",
    style: {
      marginTop: 2
    }
  }, "Configure a sessão antes de iniciar."), config.fromPreset && /*#__PURE__*/React.createElement("div", {
    className: "hintbox"
  }, "Preset anterior de ", /*#__PURE__*/React.createElement("b", null, config.examName, " — ", config.dayLabel), " recarregado automaticamente. Edite o que quiser antes de iniciar."), /*#__PURE__*/React.createElement("div", {
    style: {
      margin: "8px 0 14px"
    }
  }, /*#__PURE__*/React.createElement("button", {
    className: `chip ${tab === "geral" ? "on" : ""}`,
    onClick: () => setTab("geral")
  }, "Geral"), /*#__PURE__*/React.createElement("button", {
    className: `chip ${tab === "notifs" ? "on" : ""}`,
    onClick: () => setTab("notifs")
  }, "Notificações personalizadas (", config.notifications.length, ")")), tab === "geral" && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("h3", null, "Sessão"), /*#__PURE__*/React.createElement("label", {
    className: "f"
  }, "Nome da sessão"), /*#__PURE__*/React.createElement("input", {
    type: "text",
    value: config.sessionName,
    placeholder: "Ex: \"Simulado ENEM SAS 2º dia\"",
    onChange: e => set({
      sessionName: e.target.value
    })
  }), exam.days.length > 1 && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("label", {
    className: "f"
  }, exam.selectorLabel || "Dia / fase da prova"), /*#__PURE__*/React.createElement("div", null, exam.days.map(d => /*#__PURE__*/React.createElement("button", {
    key: d.id,
    className: `chip ${config.dayId === d.id ? "on" : ""}`,
    onClick: () => switchDay(d.id)
  }, d.label)))), config.dayHint && /*#__PURE__*/React.createElement("div", {
    className: "hintbox"
  }, config.dayHint), /*#__PURE__*/React.createElement("div", {
    className: "row"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", {
    className: "f"
  }, "Duração total (min)"), /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "1",
    inputMode: "numeric",
    value: config.durationMin,
    placeholder: "Ex: 330",
    onChange: e => set({
      durationMin: e.target.value,
      removedMarks: [],
      extraMarks: []
    })
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", {
    className: "f"
  }, "Intervalo padrão (min)"), /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "5",
    inputMode: "numeric",
    value: config.stepMin,
    onChange: e => set({
      stepMin: e.target.value,
      removedMarks: []
    })
  }))), /*#__PURE__*/React.createElement("div", {
    className: "row"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", {
    className: "f"
  }, "Intervalo na reta final (min)"), /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "1",
    inputMode: "numeric",
    value: config.finalStepMin,
    onChange: e => set({
      finalStepMin: e.target.value,
      removedMarks: []
    })
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", {
    className: "f"
  }, "Reta final a partir de (min restantes)"), /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "0",
    inputMode: "numeric",
    value: config.finalFromMin,
    onChange: e => set({
      finalFromMin: e.target.value,
      removedMarks: []
    })
  }))), /*#__PURE__*/React.createElement("div", {
    className: "hintbox"
  }, "Padrão: plaquinhas a cada 30 min até restar 1h, e a cada 15 min daí em diante (ex.: 5:00 … 1:30 – 1:00 – 0:45 – 0:30 – 0:15). Ajuste se a sua banca/sala usar outro ritmo.")), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("h3", null, "Grade de horários (tempo restante)"), marks.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "empty"
  }, "Informe a duração para gerar a grade — ou monte manualmente adicionando horários abaixo.") : /*#__PURE__*/React.createElement("div", null, marks.map(m => /*#__PURE__*/React.createElement("span", {
    key: m,
    className: "markchip"
  }, minToLabel(m), /*#__PURE__*/React.createElement("button", {
    "aria-label": `Remover ${minToLabel(m)}`,
    onClick: () => set({
      removedMarks: [...config.removedMarks, m],
      extraMarks: config.extraMarks.filter(x => x !== m)
    })
  }, "×")))), /*#__PURE__*/React.createElement("div", {
    className: "row",
    style: {
      marginTop: 8
    }
  }, /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "1",
    inputMode: "numeric",
    placeholder: "Adicionar marco (min restantes, ex: 5)",
    value: newMark,
    onChange: e => setNewMark(e.target.value)
  }), /*#__PURE__*/React.createElement("button", {
    className: "iconbtn",
    style: {
      flex: "0 0 auto"
    },
    onClick: () => {
      const v = Number(newMark);
      if (v > 0) {
        set({
          extraMarks: [...new Set([...config.extraMarks, v])],
          removedMarks: config.removedMarks.filter(x => x !== v),
          durationMin: config.durationMin || v
        });
        setNewMark("");
      }
    }
  }, "+ Adicionar"))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("h3", null, "Modo de troca de horário"), [{
    v: "none",
    t: "Sem aviso",
    d: "Apenas risca o horário, sem chamar atenção."
  }, {
    v: "visual",
    t: "Aviso visual",
    d: "Troca de placa: a tela inteira pisca entre duas cores (1,3 s no total). Notificação: só o balão oscila nas mesmas cores."
  }, {
    v: "sound",
    t: "Aviso sonoro",
    d: "Troca de placa: som sintetizado (escolha abaixo). Notificação: um único toque curto, mais simples."
  }].map(o => /*#__PURE__*/React.createElement("label", {
    key: o.v,
    className: "opt"
  }, /*#__PURE__*/React.createElement("input", {
    type: "radio",
    name: "warn",
    checked: config.warnMode === o.v,
    onChange: () => set({
      warnMode: o.v
    })
  }), /*#__PURE__*/React.createElement("span", {
    className: "t"
  }, o.t, /*#__PURE__*/React.createElement("span", {
    className: "d"
  }, o.d)))), config.warnMode === "visual" && /*#__PURE__*/React.createElement("div", {
    className: "colorrow"
  }, /*#__PURE__*/React.createElement("span", null, "Cores:"), /*#__PURE__*/React.createElement("input", {
    type: "color",
    value: config.colorA,
    onChange: e => set({
      colorA: e.target.value
    })
  }), /*#__PURE__*/React.createElement("input", {
    type: "color",
    value: config.colorB,
    onChange: e => set({
      colorB: e.target.value
    })
  }), /*#__PURE__*/React.createElement("span", null, "claro / escuro (ou as que preferir)")), config.warnMode === "sound" && /*#__PURE__*/React.createElement("div", {
    style: {
      paddingLeft: 8
    }
  }, [{
    v: "tick",
    t: "Tique-taque",
    d: "Beep curto, como relógio analógico."
  }, {
    v: "pencil",
    t: "Lápis riscando",
    d: "Ruído de grafite, junto da animação de riscar."
  }].map(o => /*#__PURE__*/React.createElement("label", {
    key: o.v,
    className: "opt"
  }, /*#__PURE__*/React.createElement("input", {
    type: "radio",
    name: "snd",
    checked: config.soundVariant === o.v,
    onChange: () => set({
      soundVariant: o.v
    })
  }), /*#__PURE__*/React.createElement("span", {
    className: "t"
  }, o.t, /*#__PURE__*/React.createElement("span", {
    className: "d"
  }, o.d)))), /*#__PURE__*/React.createElement("button", {
    className: "mini",
    onClick: () => config.soundVariant === "tick" ? playTick() : playPencil()
  }, "▶ Testar som"))), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("h3", null, "Progressão do risco"), [{
    v: "exact",
    t: "Riscar no momento exato",
    d: "Recomendado."
  }, {
    v: "delayed",
    t: "Riscar com atraso",
    d: ""
  }].map(o => /*#__PURE__*/React.createElement("div", {
    key: o.v,
    style: {
      display: "flex",
      alignItems: "center",
      gap: 6
    }
  }, /*#__PURE__*/React.createElement("label", {
    className: "opt",
    style: {
      flex: 1
    }
  }, /*#__PURE__*/React.createElement("input", {
    type: "radio",
    name: "prog",
    checked: config.progression === o.v,
    onChange: () => set({
      progression: o.v
    })
  }), /*#__PURE__*/React.createElement("span", {
    className: "t"
  }, o.t, o.d && /*#__PURE__*/React.createElement("span", {
    className: "d"
  }, o.d))), /*#__PURE__*/React.createElement("button", {
    className: "qmark",
    onClick: () => setTip(tip === o.v ? null : o.v),
    "aria-label": "Explicação"
  }, "?"))), tip && /*#__PURE__*/React.createElement("div", {
    className: "hintbox"
  }, tip === "exact" ? 'A plaquinha é riscada assim que aquele tempo restante chega. Ex.: numa prova de 5h, "5:00" é riscada no instante em que a prova começa.' : 'A plaquinha anterior só é riscada quando o próximo tempo começa. Ex.: "5:00" só é riscada depois de passados 30 min do início.'))), tab === "notifs" && /*#__PURE__*/React.createElement(NotifEditor, {
    config: config,
    setConfig: setConfig
  }), /*#__PURE__*/React.createElement("button", {
    className: "btn primary",
    disabled: !canStart,
    style: {
      opacity: canStart ? 1 : 0.5
    },
    onClick: onStart
  }, "INICIAR"), !canStart && /*#__PURE__*/React.createElement("div", {
    className: "empty"
  }, "Defina a duração (ou adicione marcos) para iniciar."));
}
function NotifEditor({
  config,
  setConfig
}) {
  const [draft, setDraft] = useState({
    title: "",
    body: "",
    minutes: ""
  });
  const [editing, setEditing] = useState(null);
  const set = patch => setConfig(c => ({
    ...c,
    ...patch
  }));
  function save() {
    if (!draft.title.trim() || !Number(draft.minutes)) return;
    const item = {
      id: editing || uid(),
      title: draft.title.trim(),
      body: draft.body.trim(),
      minutes: Number(draft.minutes)
    };
    const list = editing ? config.notifications.map(n => n.id === editing ? item : n) : [...config.notifications, item];
    set({
      notifications: list.sort((a, b) => a.minutes - b.minutes)
    });
    setDraft({
      title: "",
      body: "",
      minutes: ""
    });
    setEditing(null);
  }
  return /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("h3", null, "Notificações personalizadas"), /*#__PURE__*/React.createElement("p", {
    className: "sub",
    style: {
      marginTop: 0
    }
  }, "Disparam por ", /*#__PURE__*/React.createElement("b", null, "tempo decorrido"), " desde o início da prova."), config.notifications.length === 0 && /*#__PURE__*/React.createElement("div", {
    className: "empty"
  }, "Nenhuma notificação criada ainda."), config.notifications.map(n => /*#__PURE__*/React.createElement("div", {
    key: n.id,
    className: "notifitem"
  }, /*#__PURE__*/React.createElement("b", null, n.title), n.body && /*#__PURE__*/React.createElement("i", null, n.body), /*#__PURE__*/React.createElement("div", {
    className: "when"
  }, n.minutes, " min após o início"), /*#__PURE__*/React.createElement("button", {
    className: "mini",
    onClick: () => {
      setDraft({
        title: n.title,
        body: n.body,
        minutes: String(n.minutes)
      });
      setEditing(n.id);
    }
  }, "Editar"), /*#__PURE__*/React.createElement("button", {
    className: "mini",
    onClick: () => set({
      notifications: config.notifications.filter(x => x.id !== n.id)
    })
  }, "Remover"))), /*#__PURE__*/React.createElement("label", {
    className: "f"
  }, "Título (aparece em negrito)"), /*#__PURE__*/React.createElement("input", {
    type: "text",
    value: draft.title,
    placeholder: "Ex: \"Hora de começar a redação\"",
    onChange: e => setDraft({
      ...draft,
      title: e.target.value
    })
  }), /*#__PURE__*/React.createElement("label", {
    className: "f"
  }, "Corpo (aparece em itálico)"), /*#__PURE__*/React.createElement("textarea", {
    rows: 2,
    value: draft.body,
    placeholder: "Ex: Deixe 1h30 para a redação.",
    onChange: e => setDraft({
      ...draft,
      body: e.target.value
    })
  }), /*#__PURE__*/React.createElement("label", {
    className: "f"
  }, "Disparar após (minutos do início)"), /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "1",
    inputMode: "numeric",
    value: draft.minutes,
    placeholder: "Ex: 30",
    onChange: e => setDraft({
      ...draft,
      minutes: e.target.value
    })
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 10
    }
  }, /*#__PURE__*/React.createElement("button", {
    className: "iconbtn",
    onClick: save
  }, editing ? "Salvar edição" : "+ Adicionar notificação"), editing && /*#__PURE__*/React.createElement("button", {
    className: "mini",
    style: {
      marginLeft: 8
    },
    onClick: () => {
      setEditing(null);
      setDraft({
        title: "",
        body: "",
        minutes: ""
      });
    }
  }, "Cancelar")));
}

/* ================================ TELA 3 ================================== */
function Session({
  live,
  setLive,
  dark,
  setDark,
  onEnd
}) {
  const [now, setNow] = useState(Date.now());
  const [showTimer, setShowTimer] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [flashColor, setFlashColor] = useState(null);
  const [toast, setToast] = useState(null);
  const [toastFlash, setToastFlash] = useState(null);
  const toastFlashTimers = useRef([]);
  const [wakeMsg, setWakeMsg] = useState(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const wakeRef = useRef(null);
  const flashTimers = useRef([]);
  const liveRef = useRef(live);
  liveRef.current = live;
  const elapsed = (now - live.startTs) / 1000;
  const cfg = live.cfg;
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    let released = false;
    async function acquire() {
      try {
        if ("wakeLock" in navigator) {
          wakeRef.current = await navigator.wakeLock.request("screen");
        } else {
          setWakeMsg("Seu navegador não suporta manter a tela acesa automaticamente. Aumente o tempo de inatividade da tela nas configurações do aparelho.");
        }
      } catch {
        setWakeMsg("Não foi possível manter a tela acesa automaticamente. Aumente o tempo de inatividade da tela nas configurações do aparelho.");
      }
    }
    acquire();
    const onVis = () => {
      if (document.visibilityState === "visible" && !released) acquire();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", onVis);
      try {
        wakeRef.current && wakeRef.current.release();
      } catch {}
    };
  }, []);
  const crossed = live.plan.filter(p => elapsed >= (cfg.progression === "exact" ? p.exactAt : p.delayedAt)).length;
  useEffect(() => {
    if (crossed > live.crossedCount) {
      setLive(l => ({
        ...l,
        crossedCount: crossed
      }));
      fireWarning();
    }
  }, [crossed]);
  function fireWarning() {
    const c = liveRef.current.cfg;
    if (c.warnMode === "sound") {
      c.soundVariant === "tick" ? playTick() : playPencil();
    } else if (c.warnMode === "visual") {
      flashTimers.current.forEach(clearTimeout);
      flashTimers.current = [];
      for (let i = 0; i < 10; i++) {
        const color = i % 2 === 0 ? c.colorA : c.colorB;
        flashTimers.current.push(setTimeout(() => setFlashColor(color), i * 130));
      }
      flashTimers.current.push(setTimeout(() => setFlashColor(null), 1300));
    }
  }
  useEffect(() => () => {
    flashTimers.current.forEach(clearTimeout);
    toastFlashTimers.current.forEach(clearTimeout);
  }, []);
  useEffect(() => {
    const due = cfg.notifications.find(n => elapsed >= n.minutes * 60 && !live.firedNotifs.includes(n.id));
    if (due) {
      setLive(l => ({
        ...l,
        firedNotifs: [...l.firedNotifs, due.id]
      }));
      setToast(due);
      const c = liveRef.current.cfg;
      if (c.warnMode === "sound") {
        playNotifTan();
      } else if (c.warnMode === "visual") {
        toastFlashTimers.current.forEach(clearTimeout);
        toastFlashTimers.current = [];
        for (let i = 0; i < 10; i++) {
          const color = i % 2 === 0 ? c.colorA : c.colorB;
          toastFlashTimers.current.push(setTimeout(() => setToastFlash(color), i * 130));
        }
        toastFlashTimers.current.push(setTimeout(() => setToastFlash(null), 1300));
      }
      try {
        navigator.vibrate && navigator.vibrate([120, 60, 120]);
      } catch {}
    }
  }, [Math.floor(elapsed)]);
  function addNote() {
    if (!noteText.trim()) return;
    setLive(l => ({
      ...l,
      notes: [...l.notes, {
        t: Math.floor(elapsed),
        text: noteText.trim()
      }]
    }));
    setNoteText("");
  }
  const remaining = Math.max(0, live.durSec - elapsed);
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "sessiontop"
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      minWidth: 0
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 800,
      fontSize: 16,
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis"
    }
  }, cfg.sessionName || `${cfg.examName} ${cfg.dayLabel}`), /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      color: "var(--ink-soft)"
    }
  }, crossed, "/", live.plan.length, " riscados · modo ", cfg.warnMode === "none" ? "silencioso" : cfg.warnMode === "visual" ? "visual" : "sonoro")), /*#__PURE__*/React.createElement("button", {
    className: "iconbtn",
    onClick: () => setDark(!dark),
    "aria-label": "Modo escuro"
  }, dark ? "☀︎" : "☾")), wakeMsg && /*#__PURE__*/React.createElement("div", {
    className: "hintbox"
  }, wakeMsg), showTimer && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "clock"
  }, secToHMS(elapsed)), /*#__PURE__*/React.createElement("div", {
    className: "clocksub"
  }, "decorrido · restante ", secToHMS(remaining))), /*#__PURE__*/React.createElement("div", {
    className: "boardwrap"
  }, /*#__PURE__*/React.createElement("div", {
    className: "tape"
  }), /*#__PURE__*/React.createElement("div", {
    className: "boardtitle"
  }, "TEMPO RESTANTE"), /*#__PURE__*/React.createElement("div", {
    className: "plaques"
  }, live.plan.map((p, i) => {
    const done = i < crossed;
    return /*#__PURE__*/React.createElement("div", {
      key: p.min,
      className: `plq ${done ? "done" : ""}`
    }, minToLabel(p.min), /*#__PURE__*/React.createElement("svg", {
      viewBox: "0 0 100 50",
      preserveAspectRatio: "none",
      "aria-hidden": "true"
    }, /*#__PURE__*/React.createElement("line", {
      x1: "6",
      y1: "40",
      x2: "94",
      y2: "12"
    })));
  })), elapsed >= live.durSec && /*#__PURE__*/React.createElement("div", {
    style: {
      textAlign: "center",
      fontFamily: "Caveat",
      fontSize: 30,
      marginTop: 12,
      color: "var(--strike)",
      fontWeight: 700
    }
  }, "Tempo esgotado!")), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      gap: 10,
      marginTop: 16
    }
  }, /*#__PURE__*/React.createElement("button", {
    className: "iconbtn",
    style: {
      flex: 1
    },
    onClick: () => setShowTimer(!showTimer)
  }, showTimer ? "Ocultar cronômetro" : "💡 Dica (cronômetro)"), /*#__PURE__*/React.createElement("button", {
    className: "iconbtn",
    style: {
      flex: 1
    },
    onClick: () => setNotesOpen(true)
  }, "✎ Notas (", live.notes.length, ")")), /*#__PURE__*/React.createElement("div", {
    className: "fab"
  }, menuOpen && /*#__PURE__*/React.createElement("div", {
    className: "fabmenu"
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 12,
      fontWeight: 800,
      color: "var(--ink-soft)",
      margin: "2px 0 8px"
    }
  }, "MODO DE AVISO"), [{
    v: "none",
    t: "Sem aviso"
  }, {
    v: "visual",
    t: "Aviso visual"
  }, {
    v: "sound",
    t: "Aviso sonoro"
  }].map(o => /*#__PURE__*/React.createElement("button", {
    key: o.v,
    className: `chip ${cfg.warnMode === o.v ? "on" : ""}`,
    onClick: () => setLive(l => ({
      ...l,
      cfg: {
        ...l.cfg,
        warnMode: o.v
      }
    }))
  }, o.t)), cfg.warnMode === "sound" && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("button", {
    className: `chip ${cfg.soundVariant === "tick" ? "on" : ""}`,
    onClick: () => setLive(l => ({
      ...l,
      cfg: {
        ...l.cfg,
        soundVariant: "tick"
      }
    }))
  }, "↳ tique-taque"), /*#__PURE__*/React.createElement("button", {
    className: `chip ${cfg.soundVariant === "pencil" ? "on" : ""}`,
    onClick: () => setLive(l => ({
      ...l,
      cfg: {
        ...l.cfg,
        soundVariant: "pencil"
      }
    }))
  }, "↳ lápis riscando")), /*#__PURE__*/React.createElement("div", {
    style: {
      borderTop: "1px solid var(--line)",
      margin: "8px 0"
    }
  }), /*#__PURE__*/React.createElement("button", {
    className: "chip",
    style: {
      color: "var(--strike)"
    },
    onClick: () => {
      setMenuOpen(false);
      setConfirmEnd(true);
    }
  }, "■ Encerrar sessão")), /*#__PURE__*/React.createElement("button", {
    className: "fabbtn",
    "aria-label": "Opções rápidas",
    onClick: () => setMenuOpen(!menuOpen)
  }, menuOpen ? "×" : "⚙")), flashColor && /*#__PURE__*/React.createElement("div", {
    className: "flash",
    style: {
      background: flashColor
    }
  }), toast && /*#__PURE__*/React.createElement("div", {
    className: "toast",
    role: "alert",
    style: toastFlash ? {
      background: toastFlash,
      transition: "background .05s"
    } : undefined
  }, /*#__PURE__*/React.createElement("b", null, toast.title), toast.body && /*#__PURE__*/React.createElement("i", null, toast.body), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("button", {
    onClick: () => setToast(null)
  }, "OK"))), notesOpen && /*#__PURE__*/React.createElement("div", {
    className: "modal",
    onClick: () => setNotesOpen(false)
  }, /*#__PURE__*/React.createElement("div", {
    className: "box",
    onClick: e => e.stopPropagation()
  }, /*#__PURE__*/React.createElement("h3", {
    style: {
      margin: "0 0 8px",
      fontSize: 18
    }
  }, "Notas da sessão"), live.notes.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "empty"
  }, "Nenhum marco registrado ainda.") : /*#__PURE__*/React.createElement("div", {
    className: "timeline",
    style: {
      maxHeight: "32vh",
      overflowY: "auto"
    }
  }, live.notes.map((n, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    className: "tl"
  }, /*#__PURE__*/React.createElement("div", {
    className: "tt"
  }, secToHMS(n.t)), /*#__PURE__*/React.createElement("div", {
    className: "tx"
  }, n.text)))), /*#__PURE__*/React.createElement("label", {
    className: "f"
  }, "Novo marco"), /*#__PURE__*/React.createElement("div", {
    className: "row"
  }, /*#__PURE__*/React.createElement("input", {
    type: "text",
    value: noteText,
    placeholder: "Ex: \"Acabei a redação agora\"",
    onChange: e => setNoteText(e.target.value),
    onKeyDown: e => e.key === "Enter" && addNote()
  }), /*#__PURE__*/React.createElement("button", {
    className: "iconbtn",
    style: {
      flex: "0 0 auto"
    },
    onClick: addNote
  }, "Registrar")), /*#__PURE__*/React.createElement("button", {
    className: "mini",
    style: {
      marginTop: 10
    },
    onClick: () => setNotesOpen(false)
  }, "Fechar"))), confirmEnd && /*#__PURE__*/React.createElement("div", {
    className: "modal",
    onClick: () => setConfirmEnd(false)
  }, /*#__PURE__*/React.createElement("div", {
    className: "box",
    onClick: e => e.stopPropagation()
  }, /*#__PURE__*/React.createElement("h3", {
    style: {
      margin: "0 0 8px",
      fontSize: 18
    }
  }, "Encerrar a sessão?"), /*#__PURE__*/React.createElement("p", {
    className: "sub"
  }, "Tempo decorrido: ", /*#__PURE__*/React.createElement("b", null, secToHMS(elapsed)), ". A sessão será salva no histórico (quando disponível)."), /*#__PURE__*/React.createElement("div", {
    className: "row"
  }, /*#__PURE__*/React.createElement("button", {
    className: "iconbtn",
    onClick: () => setConfirmEnd(false)
  }, "Continuar prova"), /*#__PURE__*/React.createElement("button", {
    className: "iconbtn",
    style: {
      borderColor: "var(--strike)",
      color: "var(--strike)"
    },
    onClick: () => onEnd(live, elapsed)
  }, "Encerrar e salvar")))));
}

/* ============================ RESUMO PÓS-SESSÃO =========================== */
function Summary({
  summary,
  storageOk,
  go
}) {
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("button", {
    className: "back",
    onClick: () => go("home")
  }, "← Início"), /*#__PURE__*/React.createElement("h2", {
    style: {
      margin: "0 0 4px",
      fontSize: 24
    }
  }, "Sessão encerrada"), /*#__PURE__*/React.createElement("p", {
    className: "sub"
  }, summary.name), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("h3", null, "Resumo"), /*#__PURE__*/React.createElement("p", {
    style: {
      margin: "4px 0"
    }
  }, "Finalizada com ", /*#__PURE__*/React.createElement("b", null, secToHMS(summary.elapsedSec)), " de prova", summary.durationMin ? /*#__PURE__*/React.createElement(React.Fragment, null, " (duração configurada: ", minToLabel(summary.durationMin), ")") : null, ".")), /*#__PURE__*/React.createElement("div", {
    className: "card"
  }, /*#__PURE__*/React.createElement("h3", null, "Linha do tempo (notas)"), summary.notes.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "empty"
  }, "Nenhum marco registrado nesta sessão.") : /*#__PURE__*/React.createElement("div", {
    className: "timeline"
  }, summary.notes.map((n, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    className: "tl"
  }, /*#__PURE__*/React.createElement("div", {
    className: "tt"
  }, secToHMS(n.t)), /*#__PURE__*/React.createElement("div", {
    className: "tx"
  }, n.text))))), storageOk === false && /*#__PURE__*/React.createElement("div", {
    className: "hintbox"
  }, "Sem armazenamento persistente: este resumo não ficará salvo após fechar o app."), /*#__PURE__*/React.createElement("button", {
    className: "btn ghost",
    onClick: () => go("history")
  }, "Ver sessões anteriores ", /*#__PURE__*/React.createElement("span", {
    className: "arrow"
  }, "→")));
}

/* ================================ TELA 4 ================================== */
function History({
  sessions,
  storageOk,
  onBack
}) {
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("button", {
    className: "back",
    onClick: onBack
  }, "← Início"), /*#__PURE__*/React.createElement("h2", {
    style: {
      margin: "0 0 4px",
      fontSize: 24
    }
  }, "Sessões anteriores"), storageOk === false && /*#__PURE__*/React.createElement("div", {
    className: "hintbox"
  }, "Armazenamento persistente indisponível — o histórico abaixo mostra apenas sessões desta visita e será perdido ao fechar o app."), sessions.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "empty"
  }, "Nenhuma sessão registrada ainda. Encerre uma sessão para vê-la aqui.") : sessions.map(s => /*#__PURE__*/React.createElement("details", {
    key: s.id,
    className: "sess"
  }, /*#__PURE__*/React.createElement("summary", null, /*#__PURE__*/React.createElement("span", {
    style: {
      minWidth: 0,
      overflow: "hidden",
      textOverflow: "ellipsis"
    }
  }, s.name), /*#__PURE__*/React.createElement("span", {
    className: "meta"
  }, secToHMS(s.elapsedSec))), /*#__PURE__*/React.createElement("div", {
    style: {
      paddingBottom: 14
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      fontSize: 13,
      color: "var(--ink-soft)",
      marginBottom: 10
    }
  }, s.examName, " · ", s.dayLabel, " · encerrada em ", new Date(s.endedAtISO).toLocaleString("pt-BR")), /*#__PURE__*/React.createElement("h3", {
    style: {
      fontSize: 12,
      textTransform: "uppercase",
      letterSpacing: 1.5,
      color: "var(--ink-soft)",
      margin: "0 0 6px"
    }
  }, "Notas"), s.notes.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "empty",
    style: {
      padding: "6px 0"
    }
  }, "Sem notas.") : /*#__PURE__*/React.createElement("div", {
    className: "timeline"
  }, s.notes.map((n, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    className: "tl"
  }, /*#__PURE__*/React.createElement("div", {
    className: "tt"
  }, secToHMS(n.t)), /*#__PURE__*/React.createElement("div", {
    className: "tx"
  }, n.text)))), /*#__PURE__*/React.createElement("h3", {
    style: {
      fontSize: 12,
      textTransform: "uppercase",
      letterSpacing: 1.5,
      color: "var(--ink-soft)",
      margin: "10px 0 6px"
    }
  }, "Notificações configuradas"), s.notifications.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "empty",
    style: {
      padding: "6px 0"
    }
  }, "Nenhuma.") : s.notifications.map(n => /*#__PURE__*/React.createElement("div", {
    key: n.id,
    className: "notifitem"
  }, /*#__PURE__*/React.createElement("b", null, n.title), n.body && /*#__PURE__*/React.createElement("i", null, n.body), /*#__PURE__*/React.createElement("div", {
    className: "when"
  }, n.minutes, " min após o início")))))));
}

/* ================================ TELA 5 ================================== */
function Help({
  onBack
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "help"
  }, /*#__PURE__*/React.createElement("button", {
    className: "back",
    onClick: onBack
  }, "← Início"), /*#__PURE__*/React.createElement("h2", {
    style: {
      margin: "0 0 4px",
      fontSize: 24
    }
  }, "Instruções do app"), /*#__PURE__*/React.createElement("p", {
    className: "sub"
  }, "O 3T reproduz o quadro de horários que o fiscal risca na sala de prova — no seu celular, durante simulados."), /*#__PURE__*/React.createElement("h4", null, "1 · Escolher a prova"), /*#__PURE__*/React.createElement("p", null, "Na tela inicial, toque na prova do seu simulado (ENEM, UnB, UFG, FUVEST) ou em ", /*#__PURE__*/React.createElement("b", null, "Personalizar"), " para montar uma grade do zero. A grade de horários só é definida na tela seguinte, depois que você escolhe o dia, a fase ou o turno — porque cada um pode ter duração diferente. Na UFG, os dois blocos (manhã, 3h; tarde, 4h) acontecem no mesmo dia. Na UnB, o PAS tem um preset único (as três etapas são idênticas) — indique \"PAS 1/2/3\" no nome da sessão."), /*#__PURE__*/React.createElement("h4", null, "2 · Configurar a sessão"), /*#__PURE__*/React.createElement("p", null, "Dê um nome à sessão, confirme (ou edite) a duração e os intervalos das plaquinhas — por padrão, uma a cada 30 min até restar 1h e, daí em diante, uma a cada 15 min — e escolha:"), /*#__PURE__*/React.createElement("p", null, /*#__PURE__*/React.createElement("b", null, "Modo de troca de horário"), " — o que acontece quando uma plaquinha é riscada: nada (silencioso), um aviso visual (a tela pisca entre duas cores que você escolhe) ou um aviso sonoro (tique-taque de relógio ou som de lápis riscando, ambos gerados pelo próprio app)."), /*#__PURE__*/React.createElement("p", null, /*#__PURE__*/React.createElement("b", null, "Progressão"), " — \"no momento exato\" risca a plaquinha assim que aquele tempo restante chega; \"com atraso\" só risca quando o próximo tempo começa, como fazem alguns fiscais."), /*#__PURE__*/React.createElement("p", null, /*#__PURE__*/React.createElement("b", null, "Notificações personalizadas"), " — lembretes seus, com título e texto, disparados por tempo decorrido (ex.: \"30 min após o início: comece a redação\"). Elas têm avisos próprios, mais discretos que os da troca de placa: no modo sonoro, um único toque curto (\"tan\"); no modo visual, só o balão da notificação oscila entre as suas duas cores — assim você distingue de ouvido (e de olho) o que foi placa e o que foi notificação."), /*#__PURE__*/React.createElement("p", null, "Se você já usou aquela prova e dia antes, o app recarrega automaticamente seu último preset — é só editar o que quiser e iniciar."), /*#__PURE__*/React.createElement("h4", null, "3 · Durante a prova"), /*#__PURE__*/React.createElement("p", null, "O quadro central mostra as plaquinhas de tempo restante; as já passadas aparecem riscadas. O botão ", /*#__PURE__*/React.createElement("b", null, "⚙"), " no canto abre atalhos rápidos (trocar o modo de aviso ou encerrar) sem sair da tela. Há também botão de ", /*#__PURE__*/React.createElement("b", null, "modo escuro"), " para economizar bateria, ", /*#__PURE__*/React.createElement("b", null, "💡 Dica"), " para ver o cronômetro exato com segundos, e ", /*#__PURE__*/React.createElement("b", null, "✎ Notas"), " para registrar marcos livres (\"acabei a redação agora\")."), /*#__PURE__*/React.createElement("p", null, "Ao iniciar, o app tenta manter a tela sempre acesa. Se o navegador não permitir, ele avisa para você aumentar o tempo de inatividade nas configurações do aparelho."), /*#__PURE__*/React.createElement("h4", null, "4 · Depois da prova"), /*#__PURE__*/React.createElement("p", null, "Ao encerrar, você vê um resumo com a linha do tempo das suas notas. Em ", /*#__PURE__*/React.createElement("b", null, "Sessões anteriores"), " ficam as sessões passadas, com nome, tempo de finalização, notas e notificações usadas. Se o armazenamento persistente não estiver disponível, o app continua funcionando normalmente — apenas sem guardar histórico entre visitas."));
}

/* ------------------------------- Montagem -------------------------------- */
ReactDOM.createRoot(document.getElementById("root")).render(/*#__PURE__*/React.createElement(T3App, null));

/* Registro do service worker (instalável / offline) */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
