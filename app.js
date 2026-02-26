'use strict';

// ─── DYNAMIC DATA (populated from Supabase user_configs) ──────────────────────
// These are populated by loadAllData() before any rendering occurs.
let QUADS      = {};
let CHALLENGES = {};

// ─── SUPABASE DATA LAYER ──────────────────────────────────────────────────────
// Strategy: load all data once into memory cache on init; write async to
// Supabase on every user action. All render functions read from cache (sync).

let _cache = {
  checkins:   null,   // array of { date, morning, evening }
  challenges: null,   // flat flags object { c30_1: true, ... }
  quadrants:  null,   // { mente: { level, history }, ... }
  userId:     null,
};

// ── Reads (from cache) ────────────────────────────────────────────────────────
function getCheckins()   { return _cache.checkins  || []; }
function getChallenges() { return _cache.challenges || {}; }

function getQuadrantData() {
  const stored = _cache.quadrants || {};
  const result = {};
  for (const [k, v] of Object.entries(QUADS)) {
    result[k] = { level: v.defaultLevel, history: [], ...stored[k] };
  }
  return result;
}

// ── Writes (async, cache-first) ───────────────────────────────────────────────
async function saveCheckin(date, updatedEntry) {
  const idx = _cache.checkins.findIndex(c => c.date === date);
  if (idx >= 0) _cache.checkins[idx] = updatedEntry;
  else _cache.checkins.push(updatedEntry);

  const { error } = await supabase.from('checkins').upsert({
    user_id: _cache.userId,
    date,
    morning: updatedEntry.morning || null,
    evening: updatedEntry.evening || null,
  }, { onConflict: 'user_id,date' });

  if (error) console.error('saveCheckin:', error);
}

async function saveChallenges(flags) {
  _cache.challenges = flags;
  const { error } = await supabase.from('challenges').upsert(
    { user_id: _cache.userId, flags },
    { onConflict: 'user_id' }
  );
  if (error) console.error('saveChallenges:', error);
}

let _quadDebounce = null;
async function saveQuadrants(quadData) {
  _cache.quadrants = quadData;
  clearTimeout(_quadDebounce);
  _quadDebounce = setTimeout(async () => {
    const { error } = await supabase.from('quadrants').upsert(
      { user_id: _cache.userId, data: quadData },
      { onConflict: 'user_id' }
    );
    if (error) console.error('saveQuadrants:', error);
  }, 800);
}

// ── Load all data from Supabase ───────────────────────────────────────────────
async function loadAllData() {
  const { data: { user } } = await supabase.auth.getUser();
  _cache.userId = user.id;

  const [configRes, checkinsRes, challengesRes, quadrantsRes] = await Promise.all([
    supabase.from('user_configs').select('quads_data, challenges').eq('id', user.id).single(),
    supabase.from('checkins').select('date, morning, evening').eq('user_id', user.id).order('date', { ascending: true }),
    supabase.from('challenges').select('flags').eq('user_id', user.id).maybeSingle(),
    supabase.from('quadrants').select('data').eq('user_id', user.id).maybeSingle(),
  ]);

  // Build dynamic QUADS from user_configs
  const QUAD_LABELS = {
    mente: 'MENTE', cuerpo: 'CUERPO', espiritu: 'ESPÍRITU', vocacion: 'VOCACIÓN',
  };
  const quadsData = configRes.data?.quads_data || {};
  for (const [key, qd] of Object.entries(quadsData)) {
    QUADS[key] = {
      label:        QUAD_LABELS[key] || key.toUpperCase(),
      archetype:    qd.archetype    || '',
      phase:        qd.phase        || '',
      defaultLevel: qd.level        || 2.0,
      color:        key,  // CSS var --mente, --cuerpo, etc.
      strengths:    qd.strengths    || [],
      gaps:         qd.gaps         || [],
    };
  }

  // Build dynamic CHALLENGES from user_configs
  CHALLENGES = configRes.data?.challenges || {};

  // Checkins
  _cache.checkins = (checkinsRes.data || []).map(row => ({
    date:    row.date,
    morning: row.morning || {},
    evening: row.evening || {},
  }));

  // Challenge flags
  _cache.challenges = challengesRes.data?.flags || {};

  // Quadrant history
  _cache.quadrants = quadrantsRes.data?.data || {};
}

// ─── DATE HELPERS ─────────────────────────────────────────────────────────────
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function getWeekStart() {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function dateAdd(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m-1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
}

function isInCurrentWeek(dateStr) {
  const ws = getWeekStart();
  const we = dateAdd(ws, 6);
  return dateStr >= ws && dateStr <= we;
}

function formatDisplayDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m-1, d).toLocaleDateString('es-AR', {
    weekday: 'long', day: 'numeric', month: 'long',
  });
}

// ─── STATS ────────────────────────────────────────────────────────────────────
function getWeeklyStats() {
  let blocks = 0, contacts = 0;
  for (const c of getCheckins()) {
    if (!isInCurrentWeek(c.date)) continue;
    if (c.morning?.deepWork) blocks++;
    contacts += c.evening?.contactCount || 0;
  }
  return { blocks, contacts };
}

function getTodayCheckin() {
  return getCheckins().find(c => c.date === today()) || null;
}

function getStreak() {
  const checkins = getCheckins();
  const datesSet = new Set(checkins.filter(c => c.morning?.savedAt).map(c => c.date));
  let streak = 0;
  const d = new Date();
  if (!datesSet.has(today())) d.setDate(d.getDate() - 1);
  for (let i = 0; i < 365; i++) {
    const ds = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    if (datesSet.has(ds)) { streak++; d.setDate(d.getDate() - 1); }
    else break;
  }
  return streak;
}

// ─── NUDGE ENGINE ─────────────────────────────────────────────────────────────
function computeNudge() {
  const checkin = getTodayCheckin();
  const { blocks, contacts } = getWeeklyStats();
  const hour = new Date().getHours();
  const dow  = new Date().getDay();
  const daysLeft = dow === 0 ? 0 : 7 - dow;

  if (!checkin?.morning?.savedAt && hour >= 20) {
    return { text: `Son las ${hour}hs y todavía no abriste tu día. ¿Qué hiciste hoy?`, urgency: 'high' };
  }
  if (blocks === 0 && dow >= 3) {
    return { text: 'Esta semana: 0/3 bloques profundos. Hoy es un buen momento para el primero.', urgency: 'high' };
  }
  if (blocks < 3 && daysLeft <= 2) {
    const needed = 3 - blocks;
    return {
      text: `Te ${needed === 1 ? 'falta 1 bloque' : `faltan ${needed} bloques`} para completar la semana. ¿Lo hacés hoy?`,
      urgency: 'medium',
    };
  }
  if (contacts === 0 && dow >= 3) {
    return { text: '0 contactos esta semana. ¿A quién podés escribirle hoy?', urgency: 'medium' };
  }
  if (!checkin?.morning?.savedAt && hour >= 8) {
    return { text: 'Todavía no registraste tu día. Escribí tus 3 tareas de hoy.', urgency: 'low' };
  }
  if (checkin?.morning?.savedAt && !checkin?.evening?.savedAt && hour >= 19) {
    return { text: 'Todavía no cerraste el día. ¿Qué aprendiste hoy?', urgency: 'medium' };
  }
  if (checkin?.morning?.savedAt && checkin?.evening?.savedAt) {
    return { text: `Día completado ✓  —  ${blocks}/3 bloques esta semana.`, urgency: 'ok' };
  }
  if (checkin?.morning?.savedAt) {
    return { text: `Mañana registrada. Acordate de cerrar el día esta noche.`, urgency: 'ok' };
  }
  return { text: 'Bienvenido a Human 3.0. Empezá registrando tu día.', urgency: 'ok' };
}

function renderNudge() {
  const banner = document.getElementById('nudge-banner');
  const textEl = document.getElementById('nudge-text');
  const iconEl = document.getElementById('nudge-icon');
  const { text, urgency } = computeNudge();

  textEl.textContent = text;
  banner.className   = `nudge-banner nudge-${urgency}`;
  iconEl.textContent = { high: '⚡', medium: '◎', low: '◉', ok: '✓' }[urgency];
}

// ─── STATUS BAR ───────────────────────────────────────────────────────────────
function renderStatusBar() {
  const streak = getStreak();
  const { blocks, contacts } = getWeeklyStats();

  document.getElementById('stat-streak').textContent = streak;

  const blocksEl   = document.getElementById('stat-blocks');
  const contactsEl = document.getElementById('stat-contacts');
  blocksEl.textContent   = `${blocks}/3`;
  contactsEl.textContent = `${contacts}/5`;

  blocksEl.className   = `stat-val ${blocks >= 3 ? 'stat-ok' : blocks >= 1 ? 'stat-warn' : 'stat-low'}`;
  contactsEl.className = `stat-val ${contacts >= 5 ? 'stat-ok' : contacts >= 2 ? 'stat-warn' : 'stat-low'}`;

  const streakEl = document.getElementById('stat-streak');
  streakEl.className = `stat-val ${streak >= 7 ? 'stat-ok' : streak >= 3 ? 'stat-warn' : ''}`;
}

// ─── TAB: HOY ─────────────────────────────────────────────────────────────────
function renderHoy() {
  const el = document.getElementById('hoy-content');
  const c  = getTodayCheckin() || {};
  const m  = c.morning || {};
  const ev = c.evening || {};
  const morningDone = !!m.savedAt;
  const eveningDone = !!ev.savedAt;

  document.getElementById('date-display').textContent = formatDisplayDate(today());

  el.innerHTML = `
    <div class="hoy-section card ${morningDone ? 'card-done' : ''}">
      <div class="section-head">
        <span class="section-tag">MAÑANA</span>
        ${morningDone ? '<span class="done-badge">✓ GUARDADO</span>' : ''}
      </div>

      <div class="form-group">
        <label class="form-label"><span class="emoji">💰</span> Tarea de ingreso</label>
        <input type="text" id="task-ingreso" class="form-input"
          placeholder="¿Qué hacés hoy para acercarte a un ingreso?"
          value="${escHtml(m.taskIngreso || '')}">
      </div>
      <div class="form-group">
        <label class="form-label"><span class="emoji">📚</span> Tarea de aprendizaje</label>
        <input type="text" id="task-aprendizaje" class="form-input"
          placeholder="¿Qué aprendés o aplicás hoy?"
          value="${escHtml(m.taskAprendizaje || '')}">
      </div>
      <div class="form-group">
        <label class="form-label"><span class="emoji">🤝</span> Tarea de relación</label>
        <input type="text" id="task-relacion" class="form-input"
          placeholder="¿Con quién conectás hoy?"
          value="${escHtml(m.taskRelacion || '')}">
      </div>

      <div class="deep-work-toggle ${m.deepWork ? 'active' : ''}" id="deep-work-btn">
        <div class="dw-indicator"></div>
        <div class="dw-text">
          <span class="dw-label">BLOQUE PROFUNDO HOY</span>
          <span class="dw-sub">90 min sin celular — modo No Molestar</span>
        </div>
        <div class="dw-status">${m.deepWork ? 'ON' : 'OFF'}</div>
      </div>

      <button class="btn-primary" id="save-morning">
        ${morningDone ? 'Actualizar mañana' : 'Guardar mañana'}
      </button>
    </div>

    <div class="hoy-section card ${eveningDone ? 'card-done' : ''}">
      <div class="section-head">
        <span class="section-tag">NOCHE</span>
        ${eveningDone ? '<span class="done-badge">✓ GUARDADO</span>' : ''}
      </div>

      <div class="form-group">
        <label class="form-label">¿Qué aprendiste hoy?</label>
        <textarea id="journal-learned" class="form-textarea"
          placeholder="Una frase alcanza.">${escHtml(ev.learned || '')}</textarea>
      </div>
      <div class="form-group">
        <label class="form-label">¿Qué vendiste o avanzaste?</label>
        <textarea id="journal-sold" class="form-textarea"
          placeholder="Cualquier movimiento cuenta.">${escHtml(ev.sold || '')}</textarea>
      </div>
      <div class="form-group">
        <label class="form-label">¿A quién contactaste?</label>
        <input type="text" id="journal-contacted" class="form-input"
          placeholder="Nombre / empresa / perfil"
          value="${escHtml(ev.contacted || '')}">
      </div>
      <div class="form-group">
        <label class="form-label"># de personas contactadas hoy</label>
        <div class="counter-row">
          <button class="counter-btn" id="contact-minus">−</button>
          <span class="counter-val" id="contact-count">${ev.contactCount || 0}</span>
          <button class="counter-btn" id="contact-plus">+</button>
        </div>
      </div>

      <button class="btn-primary btn-evening" id="save-evening">
        ${eveningDone ? 'Actualizar noche' : 'Cerrar el día'}
      </button>
    </div>
  `;

  bindHoyEvents();
}

function bindHoyEvents() {
  let deepWork     = getTodayCheckin()?.morning?.deepWork || false;
  let contactCount = getTodayCheckin()?.evening?.contactCount || 0;

  const dwBtn    = document.getElementById('deep-work-btn');
  const dwStatus = dwBtn.querySelector('.dw-status');
  dwBtn.addEventListener('click', () => {
    deepWork = !deepWork;
    dwBtn.classList.toggle('active', deepWork);
    dwStatus.textContent = deepWork ? 'ON' : 'OFF';
  });

  const countEl = document.getElementById('contact-count');
  document.getElementById('contact-minus').addEventListener('click', () => {
    if (contactCount > 0) { contactCount--; countEl.textContent = contactCount; }
  });
  document.getElementById('contact-plus').addEventListener('click', () => {
    contactCount++;
    countEl.textContent = contactCount;
  });

  document.getElementById('save-morning').addEventListener('click', async () => {
    const t      = today();
    const existing = getTodayCheckin() || { date: t, morning: {}, evening: {} };
    const entry  = {
      ...existing,
      morning: {
        taskIngreso:     document.getElementById('task-ingreso').value.trim(),
        taskAprendizaje: document.getElementById('task-aprendizaje').value.trim(),
        taskRelacion:    document.getElementById('task-relacion').value.trim(),
        deepWork,
        savedAt: new Date().toISOString(),
      },
    };
    // Optimistic UI
    const idx = _cache.checkins.findIndex(c => c.date === t);
    if (idx >= 0) _cache.checkins[idx] = entry; else _cache.checkins.push(entry);
    renderHoy(); renderStatusBar(); renderNudge();
    showSaveFeedback('save-morning');
    await saveCheckin(t, entry);
  });

  document.getElementById('save-evening').addEventListener('click', async () => {
    const t       = today();
    const existing = getTodayCheckin() || { date: t, morning: {}, evening: {} };
    const entry   = {
      ...existing,
      evening: {
        learned:      document.getElementById('journal-learned').value.trim(),
        sold:         document.getElementById('journal-sold').value.trim(),
        contacted:    document.getElementById('journal-contacted').value.trim(),
        contactCount,
        savedAt: new Date().toISOString(),
      },
    };
    const idx = _cache.checkins.findIndex(c => c.date === t);
    if (idx >= 0) _cache.checkins[idx] = entry; else _cache.checkins.push(entry);
    renderHoy(); renderStatusBar(); renderNudge();
    showSaveFeedback('save-evening');
    await saveCheckin(t, entry);
  });
}

function showSaveFeedback(btnId) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  const orig = btn.textContent;
  btn.textContent = '✓ Guardado';
  btn.classList.add('btn-success');
  setTimeout(() => { btn.textContent = orig; btn.classList.remove('btn-success'); }, 2000);
}

// ─── TAB: CUADRANTES ──────────────────────────────────────────────────────────
function renderCuadrantes() {
  const el       = document.getElementById('cuadrantes-content');
  const quadData = getQuadrantData();

  const cards = Object.entries(QUADS).map(([key, meta], i) => {
    const data  = quadData[key];
    const level = data.level;
    const hist  = data.history.slice(-3).reverse();

    return `
      <div class="quad-card quad-${meta.color} card-enter" style="animation-delay:${i*0.1}s">
        <div class="quad-header">
          <div class="quad-name">${meta.label}</div>
          <div class="quad-level" id="qlevel-${key}">${level.toFixed(1)}</div>
        </div>
        <div class="quad-meta">
          <span class="quad-archetype">${meta.archetype}</span>
          <span class="quad-phase">Fase: ${meta.phase}</span>
        </div>

        <div class="quad-slider-group">
          <div class="slider-labels"><span>1.0</span><span>NIVEL</span><span>3.0</span></div>
          <input type="range" min="1" max="3" step="0.1" value="${level}"
            class="quad-slider" data-quad="${key}">
        </div>

        <details class="quad-details">
          <summary class="quad-details-trigger">FORTALEZAS</summary>
          <ul class="quad-list quad-strengths">
            ${meta.strengths.map(s => `<li>${escHtml(s)}</li>`).join('')}
          </ul>
        </details>
        <details class="quad-details">
          <summary class="quad-details-trigger">GAPS / VERDAD DURA</summary>
          <ul class="quad-list quad-gaps">
            ${meta.gaps.map(g => `<li>${escHtml(g)}</li>`).join('')}
          </ul>
        </details>

        ${hist.length ? `
          <div class="quad-history">
            <span class="quad-history-label">HISTORIAL:</span>
            ${hist.map(h => `<span class="quad-history-entry">${h.date}: ${parseFloat(h.level).toFixed(1)}</span>`).join('')}
          </div>` : ''}
      </div>`;
  }).join('');

  el.innerHTML = `<div class="quads-grid">${cards}</div>`;

  el.querySelectorAll('.quad-slider').forEach(slider => {
    slider.addEventListener('input', e => {
      const lvl = parseFloat(e.target.value);
      document.getElementById(`qlevel-${e.target.dataset.quad}`).textContent = lvl.toFixed(1);
    });
    slider.addEventListener('change', async e => {
      const key = e.target.dataset.quad;
      const lvl = parseFloat(e.target.value);
      const qd  = getQuadrantData();
      qd[key].level = lvl;
      qd[key].history.push({ date: today(), level: lvl });
      await saveQuadrants(qd);
    });
  });
}

// ─── TAB: DESAFÍOS ────────────────────────────────────────────────────────────
function renderDesafios() {
  const el         = document.getElementById('desafios-content');
  const challenges = getChallenges();
  const { blocks, contacts } = getWeeklyStats();

  const sections = Object.entries(CHALLENGES).map(([key, section], si) => {
    const items = section.items || [];
    const completedCount = items.filter(item => {
      if (item.type === 'manual')            return !!challenges[item.id];
      if (item.type === 'computed_blocks')   return blocks >= 3;
      if (item.type === 'computed_contacts') return contacts >= 5;
      return false;
    }).length;
    const pct = items.length ? Math.round((completedCount / items.length) * 100) : 0;

    const itemsHTML = items.map(item => {
      if (item.type === 'computed_blocks') {
        const ok = blocks >= 3;
        return `
          <div class="challenge-item${ok ? ' done' : ''}">
            <div class="challenge-computed">
              <span class="computed-badge ${ok ? 'computed-ok' : 'computed-warn'}">${blocks}/3 semana</span>
              <span class="challenge-text">${escHtml(item.text)}</span>
            </div>
          </div>`;
      }
      if (item.type === 'computed_contacts') {
        const ok = contacts >= 5;
        return `
          <div class="challenge-item${ok ? ' done' : ''}">
            <div class="challenge-computed">
              <span class="computed-badge ${ok ? 'computed-ok' : 'computed-warn'}">${contacts}/5 semana</span>
              <span class="challenge-text">${escHtml(item.text)}</span>
            </div>
          </div>`;
      }
      const checked = !!challenges[item.id];
      return `
        <div class="challenge-item${checked ? ' done' : ''}">
          <button class="challenge-check${checked ? ' checked' : ''}" data-id="${item.id}">
            ${checked ? '✓' : ''}
          </button>
          <span class="challenge-text">${escHtml(item.text)}</span>
        </div>`;
    }).join('');

    return `
      <div class="challenge-section card-enter" style="animation-delay:${si*0.12}s">
        <div class="challenge-header">
          <div>
            <div class="challenge-title">${escHtml(section.title)}</div>
            <div class="challenge-subtitle">${escHtml(section.subtitle)}</div>
          </div>
          <div class="challenge-progress-num">${completedCount}/${items.length}</div>
        </div>
        <div class="progress-bar">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
        <div class="challenge-items">${itemsHTML}</div>
      </div>`;
  }).join('');

  el.innerHTML = sections || '<p style="color:var(--muted);padding:24px;text-align:center;">Cargando desafíos...</p>';

  el.querySelectorAll('.challenge-check').forEach(btn => {
    btn.addEventListener('click', async () => {
      const ch = getChallenges();
      ch[btn.dataset.id] = !ch[btn.dataset.id];
      renderDesafios(); // optimistic
      await saveChallenges(ch);
    });
  });
}

// ─── TAB: HISTORIAL ───────────────────────────────────────────────────────────
function renderHistorial() {
  const el       = document.getElementById('historial-content');
  const checkins = getCheckins().slice().reverse();
  const heatHTML = buildHeatmap();

  if (checkins.length === 0) {
    el.innerHTML = `${heatHTML}
      <div class="empty-state">
        <strong>Sin registros aún.</strong><br>
        Hacé tu primer check-in en la pestaña HOY.
      </div>`;
    return;
  }

  const listHTML = checkins.map(c => {
    const m = c.morning || {}, ev = c.evening || {};
    const hasTasks   = m.taskIngreso || m.taskAprendizaje || m.taskRelacion;
    const hasJournal = ev.learned || ev.sold;
    return `
      <div class="history-entry-card">
        <div class="history-entry-header">
          <span class="history-date">${formatDisplayDate(c.date)}</span>
          <div class="history-badges">
            ${m.deepWork ? '<span class="badge badge-block">BLOQUE</span>' : ''}
            ${ev.contactCount > 0 ? `<span class="badge badge-contact">${ev.contactCount} contacto${ev.contactCount > 1 ? 's' : ''}</span>` : ''}
          </div>
        </div>
        ${hasTasks ? `<div class="history-tasks">
          ${m.taskIngreso     ? `<div class="history-task"><span class="task-emoji">💰</span>${escHtml(m.taskIngreso)}</div>`     : ''}
          ${m.taskAprendizaje ? `<div class="history-task"><span class="task-emoji">📚</span>${escHtml(m.taskAprendizaje)}</div>` : ''}
          ${m.taskRelacion    ? `<div class="history-task"><span class="task-emoji">🤝</span>${escHtml(m.taskRelacion)}</div>`    : ''}
        </div>` : ''}
        ${hasJournal ? `<div class="history-journal">
          ${ev.learned ? `<div class="journal-item"><span class="j-label">APRENDÍ:</span>${escHtml(ev.learned)}</div>` : ''}
          ${ev.sold    ? `<div class="journal-item"><span class="j-label">AVANCÉ:</span>${escHtml(ev.sold)}</div>`    : ''}
        </div>` : ''}
      </div>`;
  }).join('');

  el.innerHTML = `${heatHTML}<div class="history-list">${listHTML}</div>`;
}

function buildHeatmap() {
  const checkins = getCheckins();
  const map = {};
  for (const c of checkins) {
    if (c.morning?.savedAt && c.evening?.savedAt) map[c.date] = 'full';
    else if (c.morning?.savedAt || c.evening?.savedAt) map[c.date] = 'partial';
  }

  const cells = [];
  const d = new Date();
  d.setDate(d.getDate() - 41);
  for (let i = 0; i < 42; i++) {
    const ds = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const state = map[ds] || 'empty';
    cells.push(`<div class="heat-cell heat-${state}${ds === today() ? ' heat-today' : ''}" title="${ds}"></div>`);
    d.setDate(d.getDate() + 1);
  }

  return `
    <div class="heatmap-container">
      <div class="heatmap-label">ÚLTIMAS 6 SEMANAS</div>
      <div class="heatmap-grid">${cells.join('')}</div>
      <div class="heatmap-legend">
        <div class="legend-item"><div class="heat-cell heat-full"></div><span>Completo</span></div>
        <div class="legend-item"><div class="heat-cell heat-partial"></div><span>Parcial</span></div>
        <div class="legend-item"><div class="heat-cell heat-empty"></div><span>Sin registro</span></div>
      </div>
    </div>`;
}

// ─── UTILS ────────────────────────────────────────────────────────────────────
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ─── TAB NAVIGATION ───────────────────────────────────────────────────────────
function switchTab(name) {
  document.querySelectorAll('.tab-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-btn[data-tab]').forEach(b => b.classList.remove('active'));
  document.getElementById(`tab-${name}`).classList.add('active');
  document.querySelector(`[data-tab="${name}"]`).classList.add('active');
  document.getElementById('content').scrollTop = 0;

  switch (name) {
    case 'hoy':        renderHoy();        renderNudge(); break;
    case 'cuadrantes': renderCuadrantes(); break;
    case 'desafios':   renderDesafios();   break;
    case 'historial':  renderHistorial();  break;
  }
}

// ─── INIT (called by auth.js after auth + onboarding) ─────────────────────────
async function initApp() {
  await loadAllData();

  document.getElementById('date-display').textContent = formatDisplayDate(today());

  document.querySelectorAll('.nav-btn[data-tab]').forEach(btn => {
    // Remove any existing listeners by cloning
    const fresh = btn.cloneNode(true);
    btn.parentNode.replaceChild(fresh, btn);
    fresh.addEventListener('click', () => switchTab(fresh.dataset.tab));
  });

  document.getElementById('nudge-dismiss').addEventListener('click', () => {
    document.getElementById('nudge-banner').classList.add('nudge-hidden');
  });

  document.getElementById('btn-logout').addEventListener('click', logout);

  renderHoy();
  renderNudge();
  renderStatusBar();
  setInterval(() => { renderNudge(); renderStatusBar(); }, 60000);

  showScreen('app');
}
