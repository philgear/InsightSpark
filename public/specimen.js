// ── Web Audio Synthesizer (Harmonic Glass Chimes) ───────────────
let audioCtx = null;
let soundEnabled = false;

function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function toggleSound() {
  initAudio();
  soundEnabled = !soundEnabled;
  const btn = document.getElementById('soundBtn');
  const label = document.getElementById('soundLabel');
  const icon = document.getElementById('soundIcon');
  if (soundEnabled) {
    btn.classList.add('active');
    label.innerText = 'Ambient Audio: ON';
    icon.innerText = '🔔';
    playChime(528, 0.45); // 528Hz Solfeggio Love frequency
  } else {
    btn.classList.remove('active');
    label.innerText = 'Ambient Audio: OFF';
    icon.innerText = '🎵';
  }
}

function playChime(freq, duration = 0.3) {
  if (!soundEnabled || !audioCtx) return;
  try {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);

    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (e) {
    console.warn('Audio play error', e);
  }
}

// ── Variable Font Engine ─────────────────────────────────────────
function updateFont(source) {
  const wght = document.getElementById('slider-wght').value;
  const wdth = document.getElementById('slider-wdth').value;
  const slnt = document.getElementById('slider-slnt').value;
  const opsz = document.getElementById('slider-opsz').value;
  const soft = document.getElementById('slider-soft').value;
  const grav = document.getElementById('slider-grav').value;

  document.getElementById('val-wght').innerText = wght;
  document.getElementById('val-wdth').innerText = wdth + '%';
  document.getElementById('val-slnt').innerText = slnt + '°';
  document.getElementById('val-opsz').innerText = opsz + 'pt';
  document.getElementById('val-soft').innerText = soft;
  document.getElementById('val-grav').innerText = grav;

  document.getElementById('tupleReadout').innerText =
    `tuple: wght=${wght} wdth=${wdth}% slnt=${slnt}° opsz=${opsz} SOFT=${soft} GRAV=${grav}`;

  const hero = document.getElementById('parchmentHero');
  const body = document.getElementById('parchmentBody');

  // Direct inline updates for instantaneous layout reflow
  hero.style.fontWeight = wght;
  hero.style.fontStretch = `${wdth}%`;
  hero.style.fontStyle = slnt < 0 ? `oblique ${slnt}deg` : 'normal';
  hero.style.fontVariationSettings = `'wght' ${wght}, 'wdth' ${wdth}, 'slnt' ${slnt}, 'opsz' ${opsz}, 'SOFT' ${soft}, 'GRAV' ${grav}`;

  body.style.fontWeight = Math.max(300, wght - 200);
  body.style.fontVariationSettings = `'wght' ${Math.max(300, wght - 200)}, 'wdth' ${wdth}, 'slnt' ${slnt}, 'opsz' 16, 'SOFT' ${soft}`;

  // Update Mandala Sacred Geometry
  updateMandala(wght, wdth, slnt, opsz);

  // Acoustic chime on user interaction
  if (source === 'user' && soundEnabled) {
    const pentatonicScale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
    const noteIndex = Math.floor(((wght - 100) / 800) * (pentatonicScale.length - 1));
    playChime(pentatonicScale[noteIndex], 0.22);
  }
}

function handleSliderChange() {
  document.querySelectorAll('.preset-pill').forEach((p) => p.classList.remove('active'));
  updateFont('user');
}

function updateMandala(wght, wdth, slnt) {
  const boundary = document.getElementById('mandalaBoundary');
  const orbit = document.getElementById('mandalaOrbit');
  const arc = document.getElementById('mandalaArc');
  const prism = document.getElementById('mandalaPrism');

  if (boundary) {
    boundary.setAttribute('stroke-width', (wght / 110).toFixed(1));
  }
  if (orbit) {
    orbit.setAttribute('r', (50 + (wdth - 75) * 0.85).toFixed(1));
  }
  if (arc) {
    const curveOffset = Math.abs(slnt) * 3.5;
    arc.setAttribute('d', `M 54 100 Q 100 ${48 - curveOffset} 146 100 Q 100 ${152 + curveOffset} 54 100`);
  }
  if (prism) {
    const rot = slnt * 3.2;
    prism.setAttribute('transform', `rotate(${rot} 100 100)`);
  }
}

function applyPreset(name, element) {
  document.querySelectorAll('.preset-pill').forEach((p) => p.classList.remove('active'));
  if (element) element.classList.add('active');

  initAudio();

  if (name === 'lateral') {
    setValues(750, 100, -8, 44, 0.3, 0.0);
    playChime(659.25, 0.4); // E5
  } else if (name === 'kinship') {
    setValues(400, 100, 0, 18, 1.0, 0.5);
    playChime(440.0, 0.4); // A4
  } else if (name === 'systems') {
    setValues(550, 88, 0, 24, 0.5, 0.0);
    playChime(523.25, 0.4); // C5
  } else if (name === 'clinical') {
    setValues(800, 100, 0, 32, 0.0, 0.0);
    playChime(587.33, 0.4); // D5
  } else if (name === 'elder') {
    setValues(500, 100, 0, 28, 0.9, 0.9);
    playChime(329.63, 0.5); // E4
  } else if (name === 'bionic') {
    setValues(650, 95, -2, 20, 0.4, 0.1);
    playChime(392.0, 0.3); // G4
  }
}

function setValues(wght, wdth, slnt, opsz, soft, grav) {
  document.getElementById('slider-wght').value = wght;
  document.getElementById('slider-wdth').value = wdth;
  document.getElementById('slider-slnt').value = slnt;
  document.getElementById('slider-opsz').value = opsz;
  document.getElementById('slider-soft').value = soft;
  document.getElementById('slider-grav').value = grav;
  updateFont('preset');
}

// ── Tab Switching ─────────────────────────────────────────────────
function switchTab(tabId) {
  document.querySelectorAll('.tab-pill').forEach((b) => b.classList.remove('active'));
  document.querySelectorAll('.tab-pane').forEach((c) => c.classList.remove('active'));

  const activeBtn = document.getElementById('tabBtn-' + tabId);
  const activeContent = document.getElementById('tab-' + tabId);
  if (activeBtn) activeBtn.classList.add('active');
  if (activeContent) activeContent.classList.add('active');

  if (soundEnabled) playChime(440, 0.15);
}

// ── Ambient Celestial Stardust Canvas ──────────────────────────────
const canvas = document.getElementById('stardustCanvas');
const ctx = canvas.getContext('2d');
const particles = [];
let w;
let h;

function resizeCanvas() {
  w = canvas.width = window.innerWidth;
  h = canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

class StardustParticle {
  constructor() {
    this.reset();
  }
  reset() {
    this.x = Math.random() * w;
    this.y = Math.random() * h;
    this.size = Math.random() * 2 + 0.5;
    this.speedX = (Math.random() - 0.5) * 0.25;
    this.speedY = (Math.random() - 0.5) * 0.25;
    this.opacity = Math.random() * 0.55 + 0.15;
    this.color = Math.random() > 0.6 ? '#9d7dfa' : Math.random() > 0.5 ? '#f6ad55' : '#9ae6b4';
  }
  update() {
    this.x += this.speedX;
    this.y += this.speedY;
    if (this.x < 0 || this.x > w || this.y < 0 || this.y > h) {
      this.reset();
    }
  }
  draw() {
    ctx.fillStyle = this.color;
    ctx.globalAlpha = this.opacity;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

for (let i = 0; i < 48; i++) {
  particles.push(new StardustParticle());
}

function animateStardust() {
  ctx.clearRect(0, 0, w, h);
  for (const p of particles) {
    p.update();
    p.draw();
  }
  requestAnimationFrame(animateStardust);
}
animateStardust();

// ── Typography & Icon Studio Functions ───────────────────────────
let autoStrokeEnabled = true;
let isTabular = true;
let isBalanced = true;

function updateIconSync() {
  const wght = parseInt(document.getElementById('syncWghtSlider').value, 10);
  document.getElementById('syncWghtVal').innerText = wght;

  if (autoStrokeEnabled) {
    // Linearly map wght 100..900 to stroke 1.2px..3.0px
    const stroke = (1.2 + ((wght - 100) / 800) * 1.8).toFixed(1);
    document.getElementById('syncStrokeSlider').value = stroke;
    document.getElementById('syncStrokeVal').innerText = stroke + 'px';
    applyIconStroke(stroke);
  }
}

function updateManualStroke() {
  const stroke = document.getElementById('syncStrokeSlider').value;
  document.getElementById('syncStrokeVal').innerText = stroke + 'px';
  autoStrokeEnabled = false;
  const btn = document.getElementById('autoStrokeBtn');
  btn.innerText = '🔗 Linked to Weight: OFF';
  btn.classList.remove('active');
  applyIconStroke(stroke);
}

function toggleAutoStroke() {
  autoStrokeEnabled = !autoStrokeEnabled;
  const btn = document.getElementById('autoStrokeBtn');
  if (autoStrokeEnabled) {
    btn.innerText = '🔗 Linked to Weight: ON';
    btn.classList.add('active');
    updateIconSync();
  } else {
    btn.innerText = '🔗 Linked to Weight: OFF';
    btn.classList.remove('active');
  }
}

function applyIconStroke(val) {
  document.querySelectorAll('#iconMatrix svg').forEach((svg) => {
    svg.style.strokeWidth = val + 'px';
  });
}

function inspectIcon(name, role) {
  initAudio();
  playChime(659.25, 0.25);
  const readout = document.getElementById('iconReadout');
  if (!readout) return;

  const safeName = String(name || '');
  const safeRole = String(role || '');

  const nameSpan = document.createElement('span');
  nameSpan.style.color = 'var(--gold-honey)';
  nameSpan.style.fontWeight = '700';
  nameSpan.textContent = safeName;

  const roleSpan = document.createElement('span');
  roleSpan.style.color = 'var(--cream)';
  roleSpan.textContent = safeRole;

  const markupCode = document.createElement('code');
  markupCode.textContent = `<app-icon name="${safeName}"></app-icon>`;

  readout.replaceChildren(
    nameSpan,
    document.createTextNode(' • Purpose: '),
    roleSpan,
    document.createTextNode(' • Markup: '),
    markupCode
  );
}

function toggleNumMode() {
  isTabular = !isTabular;
  const btn = document.getElementById('numModeBtn');
  const ticker = document.getElementById('liveTicker');
  if (isTabular) {
    btn.innerText = 'Mode: Tabular (tnum=1)';
    ticker.style.fontFeatureSettings = "'tnum' 1, 'lnum' 1";
  } else {
    btn.innerText = 'Mode: Proportional (tnum=0)';
    ticker.style.fontFeatureSettings = "'tnum' 0, 'lnum' 0";
  }
  playChime(440, 0.15);
}

function toggleTextBalance() {
  isBalanced = !isBalanced;
  const btn = document.getElementById('balanceBtn');
  const head = document.getElementById('balanceDemoHead');
  if (isBalanced) {
    btn.innerText = 'Balance: ON (text-wrap: balance)';
    head.style.textWrap = 'balance';
  } else {
    btn.innerText = 'Balance: OFF (ragged line endings)';
    head.style.textWrap = 'auto';
  }
  playChime(523.25, 0.15);
}

// Live Ticker simulation for tabular lining numbers
setInterval(() => {
  const ticker = document.getElementById('liveTicker');
  if (!ticker) return;
  const now = new Date();
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  const timeStr = now.toTimeString().split(' ')[0] + '.' + ms;
  const bpm = 70 + Math.floor(Math.sin(Date.now() / 1500) * 4);
  ticker.innerText = `${timeStr} • ${bpm} BPM`;
}, 60);

const SPECIMEN_HANDLERS = {
  toggleSound,
  updateFont,
  handleSliderChange,
  applyPreset,
  switchTab,
  updateIconSync,
  updateManualStroke,
  toggleAutoStroke,
  inspectIcon,
  toggleNumMode,
  toggleTextBalance,
};

// Initial render
updateFont('init');
updateIconSync();

// CSP-Safe Delegated Event Dispatcher (Zero inline event attributes / Zero eval)
(function initCspSafeEventDelegation() {
  function parseCspArg(rawToken, targetEl, eventObj) {
    const t = rawToken.trim();
    if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"'))) {
      return t.slice(1, -1);
    }
    if (t === 'this') return targetEl;
    if (t === 'this.value') return targetEl ? targetEl.value : '';
    if (t === 'event') return eventObj;
    if (t === 'true') return true;
    if (t === 'false') return false;
    if (t === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
    return t;
  }

  function splitTopLevel(str, sep) {
    const out = [];
    let cur = '';
    let inQuote = null;
    let depth = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (inQuote) {
        cur += ch;
        if (ch === inQuote && str[i - 1] !== '\\') inQuote = null;
      } else if (ch === "'" || ch === '"') {
        inQuote = ch;
        cur += ch;
      } else if (ch === '(') {
        depth++;
        cur += ch;
      } else if (ch === ')') {
        depth = Math.max(0, depth - 1);
        cur += ch;
      } else if (ch === sep && depth === 0) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) out.push(cur);
    return out;
  }

  function executeCspSafeExpr(expr, targetEl, eventObj) {
    if (!expr) return;
    const trimmedExpr = expr.trim();
    if (trimmedExpr === 'window.print()') {
      window.print();
      return;
    }
    if (trimmedExpr.startsWith('window.scrollTo(')) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const statements = splitTopLevel(trimmedExpr, ';');
    for (const stmt of statements) {
      const s = stmt.trim();
      if (!s) continue;
      const pOpen = s.indexOf('(');
      const pClose = s.lastIndexOf(')');
      if (pOpen === -1 || pClose === -1) continue;
      const fnName = s.slice(0, pOpen).trim();
      const fn = SPECIMEN_HANDLERS[fnName] || window[fnName];
      if (typeof fn !== 'function') continue;
      const argsStr = s.slice(pOpen + 1, pClose).trim();
      const args = argsStr ? splitTopLevel(argsStr, ',').map((a) => parseCspArg(a, targetEl, eventObj)) : [];
      fn.apply(targetEl, args);
    }
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-onclick]');
    if (!el) return;
    executeCspSafeExpr(el.getAttribute('data-onclick'), el, e);
  });

  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-oninput]');
    if (!el) return;
    executeCspSafeExpr(el.getAttribute('data-oninput'), el, e);
  });

  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-onchange]');
    if (!el) return;
    executeCspSafeExpr(el.getAttribute('data-onchange'), el, e);
  });
})();
