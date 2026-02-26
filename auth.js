'use strict';

// ─── AUTH SCREENS ─────────────────────────────────────────────────────────────
// Manages 3 screens: login (magic link), onboarding (structured form), app.
// auth.js must load after supabase-config.js and before app.js.

// ── Screen visibility ─────────────────────────────────────────────────────────
function showScreen(name) {
  const authEl  = document.getElementById('screen-auth');
  const onbEl   = document.getElementById('screen-onboarding');
  const loadEl  = document.getElementById('loading-overlay');
  const appEls  = ['nudge-banner', 'content', 'status-bar', 'bottom-nav'];

  authEl.style.display = name === 'auth'       ? 'flex' : 'none';
  onbEl.style.display  = name === 'onboarding' ? 'flex' : 'none';
  loadEl.style.display = name === 'loading'    ? 'flex' : 'none';
  appEls.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = name === 'app' ? '' : 'none';
  });
}

// ── Screen: Login (Magic Link) ────────────────────────────────────────────────
function renderAuthScreen() {
  document.getElementById('screen-auth').innerHTML = `
    <div class="auth-logo">HUMAN 3.0</div>
    <div class="auth-card">
      <h1 class="auth-title">Acceder</h1>
      <p class="auth-subtitle">
        Ingresá tu email y te enviamos un link de acceso.<br>
        No necesitás contraseña.
      </p>
      <div class="form-group">
        <label class="form-label">Email</label>
        <input type="email" id="auth-email" class="form-input"
          placeholder="tu@email.com" autocomplete="email" autocapitalize="none">
      </div>
      <button class="btn-primary" id="auth-submit">Enviar link de acceso</button>
      <div class="auth-success" id="auth-success" style="display:none">
        ✓ Revisá tu email — el link expira en 1 hora.
      </div>
      <div class="auth-error" id="auth-error" style="display:none"></div>
    </div>
  `;
  document.getElementById('auth-submit').addEventListener('click', handleMagicLink);
  document.getElementById('auth-email').addEventListener('keydown', e => {
    if (e.key === 'Enter') handleMagicLink();
  });
}

async function handleMagicLink() {
  const emailInput = document.getElementById('auth-email');
  const submitBtn  = document.getElementById('auth-submit');
  const successEl  = document.getElementById('auth-success');
  const errorEl    = document.getElementById('auth-error');
  const email      = emailInput.value.trim();

  if (!email || !email.includes('@')) {
    errorEl.textContent   = 'Ingresá un email válido.';
    errorEl.style.display = 'block';
    return;
  }

  submitBtn.textContent = 'Enviando...';
  submitBtn.disabled    = true;
  errorEl.style.display = 'none';

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin },
  });

  submitBtn.textContent = 'Enviar link de acceso';
  submitBtn.disabled    = false;

  if (error) {
    errorEl.textContent   = error.message;
    errorEl.style.display = 'block';
  } else {
    successEl.style.display = 'block';
    emailInput.disabled     = true;
    submitBtn.style.display = 'none';
  }
}

// ─── ONBOARDING: MULTI-STEP FORM ──────────────────────────────────────────────
// 6 steps: Perfil → Mente → Cuerpo → Espíritu → Vocación → Desafíos

const ONB_STEPS = [
  { id: 'perfil',   title: 'Tu Perfil',          subtitle: 'Ingresá los datos generales de tu evaluación.' },
  { id: 'mente',    title: 'Cuadrante: MENTE',    subtitle: 'Copiá los resultados de tu cuadrante Mente.' },
  { id: 'cuerpo',   title: 'Cuadrante: CUERPO',   subtitle: 'Copiá los resultados de tu cuadrante Cuerpo.' },
  { id: 'espiritu', title: 'Cuadrante: ESPÍRITU', subtitle: 'Copiá los resultados de tu cuadrante Espíritu.' },
  { id: 'vocacion', title: 'Cuadrante: VOCACIÓN', subtitle: 'Copiá los resultados de tu cuadrante Vocación.' },
  { id: 'desafios', title: 'Tus Desafíos',        subtitle: 'Pegá los desafíos de cada fase, uno por línea.' },
];

let _onbStep = 0;
let _onbData = {};   // collected across all steps

function renderOnboardingScreen() {
  _onbStep = 0;
  _onbData = {};
  renderStep();
}

function renderStep() {
  const step = ONB_STEPS[_onbStep];
  const total = ONB_STEPS.length;
  const isFirst = _onbStep === 0;
  const isLast  = _onbStep === total - 1;

  const dots = ONB_STEPS.map((_, i) =>
    `<div class="onb-dot ${i === _onbStep ? 'active' : i < _onbStep ? 'done' : ''}"></div>`
  ).join('');

  document.getElementById('screen-onboarding').innerHTML = `
    <div class="auth-logo">HUMAN 3.0</div>
    <div class="auth-card onboarding-card">
      <div class="onb-progress">
        <div class="onb-dots">${dots}</div>
        <span class="onb-step-count">${_onbStep + 1} / ${total}</span>
      </div>
      <h1 class="auth-title">${step.title}</h1>
      <p class="auth-subtitle">${step.subtitle}</p>

      <div id="onb-step-body">
        ${renderStepBody(step.id)}
      </div>

      <div class="onb-error" id="onb-error" style="display:none"></div>

      <div class="onb-nav">
        ${!isFirst ? `<button class="btn-secondary" id="onb-prev">← Anterior</button>` : '<div></div>'}
        <button class="btn-primary" id="onb-next" style="flex:1;margin-left:${isFirst?'0':'12px'}">
          ${isLast ? 'Guardar mi perfil' : 'Siguiente →'}
        </button>
      </div>
    </div>
  `;

  // Restore previously entered data for this step
  restoreStepData(step.id);

  // Bind slider live preview if quadrant step
  const slider = document.getElementById('onb-level');
  if (slider) {
    slider.addEventListener('input', () => {
      document.getElementById('onb-level-val').textContent = parseFloat(slider.value).toFixed(1);
    });
  }

  if (!isFirst) {
    document.getElementById('onb-prev').addEventListener('click', () => {
      collectStepData(step.id);
      _onbStep--;
      renderStep();
    });
  }

  document.getElementById('onb-next').addEventListener('click', async () => {
    const errorEl = document.getElementById('onb-error');
    errorEl.style.display = 'none';

    const err = validateStep(step.id);
    if (err) {
      errorEl.textContent   = err;
      errorEl.style.display = 'block';
      return;
    }

    collectStepData(step.id);

    if (isLast) {
      await submitOnboarding();
    } else {
      _onbStep++;
      renderStep();
    }
  });
}

// ── Step body HTML by step id ─────────────────────────────────────────────────
function renderStepBody(id) {
  if (id === 'perfil') {
    return `
      <div class="form-group">
        <label class="form-label">Tu metatipo <span class="form-hint">ej: Constructor Autónomo en Exploración</span></label>
        <input type="text" id="onb-metatype" class="form-input" placeholder="Constructor Autónomo en Exploración">
      </div>
      <div class="form-group">
        <label class="form-label">Tu lifestyle archetype <span class="form-hint">ej: El Buscador / Emprendedor Independiente</span></label>
        <input type="text" id="onb-archetype-general" class="form-input" placeholder="El Buscador / Emprendedor Independiente">
      </div>`;
  }

  if (['mente', 'cuerpo', 'espiritu', 'vocacion'].includes(id)) {
    return `
      <div class="form-group">
        <label class="form-label">Arquetipo <span class="form-hint">ej: Relacional Escéptico</span></label>
        <input type="text" id="onb-archetype" class="form-input" placeholder="nombre del arquetipo">
      </div>
      <div class="form-group">
        <label class="form-label">Fase <span class="form-hint">ej: Incertidumbre</span></label>
        <input type="text" id="onb-phase" class="form-input" placeholder="nombre de la fase">
      </div>
      <div class="form-group">
        <label class="form-label">Nivel de consciencia</label>
        <div class="onb-slider-row">
          <span class="onb-slider-lbl">1.0</span>
          <input type="range" id="onb-level" min="1" max="3" step="0.1" value="2.0" class="quad-slider">
          <span class="onb-slider-lbl">3.0</span>
          <span class="onb-level-display" id="onb-level-val">2.0</span>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Fortalezas <span class="form-hint">una por línea</span></label>
        <textarea id="onb-strengths" class="form-textarea onb-short-ta"
          placeholder="buena lectura social&#10;capacidad de revisión&#10;curiosidad autodidacta"></textarea>
      </div>
      <div class="form-group">
        <label class="form-label">Gaps / Verdad dura <span class="form-hint">uno por línea</span></label>
        <textarea id="onb-gaps" class="form-textarea onb-short-ta"
          placeholder="te falta un proceso rígido para convertir aprendizaje en resultado&#10;dependés de presión externa para rendir"></textarea>
      </div>`;
  }

  if (id === 'desafios') {
    return `
      <div class="form-group">
        <label class="form-label">30 días — Fase de Reconocimiento <span class="form-hint">uno por línea</span></label>
        <textarea id="onb-c30" class="form-textarea onb-short-ta"
          placeholder="Plan matutino + 1 foco cada mañana&#10;3 bloques de trabajo profundo por semana&#10;Journaling rápido al final del día"></textarea>
      </div>
      <div class="form-group">
        <label class="form-label">90 días — Implementación <span class="form-hint">uno por línea</span></label>
        <textarea id="onb-c90" class="form-textarea onb-short-ta"
          placeholder="Elegir 1 micro-oferta definida&#10;Contactar 30 clientes potenciales&#10;Actividad física antes de cada bloque"></textarea>
      </div>
      <div class="form-group">
        <label class="form-label">6–12 meses — Integración <span class="form-hint">uno por línea</span></label>
        <textarea id="onb-c12" class="form-textarea onb-short-ta"
          placeholder="Sistema de bloques profundos naturalizado&#10;1 oferta lanzada y escalable&#10;Seguridad financiera real"></textarea>
      </div>`;
  }
  return '';
}

// ── Restore previously entered data when navigating back ──────────────────────
function restoreStepData(id) {
  const d = _onbData;
  if (id === 'perfil') {
    if (d.metatype)          setVal('onb-metatype', d.metatype);
    if (d.archetype_general) setVal('onb-archetype-general', d.archetype_general);
  }
  if (['mente', 'cuerpo', 'espiritu', 'vocacion'].includes(id)) {
    const q = d[id] || {};
    if (q.archetype) setVal('onb-archetype', q.archetype);
    if (q.phase)     setVal('onb-phase',     q.phase);
    if (q.level) {
      const slider = document.getElementById('onb-level');
      const valEl  = document.getElementById('onb-level-val');
      if (slider) slider.value = q.level;
      if (valEl)  valEl.textContent = parseFloat(q.level).toFixed(1);
    }
    if (q.strengths) setVal('onb-strengths', q.strengths.join('\n'));
    if (q.gaps)      setVal('onb-gaps',      q.gaps.join('\n'));
  }
  if (id === 'desafios') {
    if (d.c30) setVal('onb-c30', d.c30.join('\n'));
    if (d.c90) setVal('onb-c90', d.c90.join('\n'));
    if (d.c12) setVal('onb-c12', d.c12.join('\n'));
  }
}

function setVal(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val;
}

// ── Validate current step ─────────────────────────────────────────────────────
function validateStep(id) {
  if (id === 'perfil') {
    if (!getVal('onb-metatype').trim()) return 'Ingresá tu metatipo.';
  }
  if (['mente', 'cuerpo', 'espiritu', 'vocacion'].includes(id)) {
    if (!getVal('onb-archetype').trim()) return 'Ingresá el arquetipo.';
    if (!getVal('onb-phase').trim())     return 'Ingresá la fase.';
    if (!parseLines('onb-strengths').length) return 'Ingresá al menos una fortaleza.';
    if (!parseLines('onb-gaps').length)      return 'Ingresá al menos un gap.';
  }
  if (id === 'desafios') {
    if (!parseLines('onb-c30').length) return 'Ingresá al menos un desafío para los 30 días.';
    if (!parseLines('onb-c90').length) return 'Ingresá al menos un desafío para los 90 días.';
    if (!parseLines('onb-c12').length) return 'Ingresá al menos un desafío para 6-12 meses.';
  }
  return null;
}

// ── Collect form data into _onbData ───────────────────────────────────────────
function collectStepData(id) {
  if (id === 'perfil') {
    _onbData.metatype          = getVal('onb-metatype').trim();
    _onbData.archetype_general = getVal('onb-archetype-general').trim();
  }
  if (['mente', 'cuerpo', 'espiritu', 'vocacion'].includes(id)) {
    _onbData[id] = {
      archetype: getVal('onb-archetype').trim(),
      phase:     getVal('onb-phase').trim(),
      level:     parseFloat(document.getElementById('onb-level').value),
      strengths: parseLines('onb-strengths'),
      gaps:      parseLines('onb-gaps'),
    };
  }
  if (id === 'desafios') {
    _onbData.c30 = parseLines('onb-c30');
    _onbData.c90 = parseLines('onb-c90');
    _onbData.c12 = parseLines('onb-c12');
  }
}

function getVal(id) {
  return document.getElementById(id)?.value || '';
}

function parseLines(id) {
  return getVal(id)
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
}

// ── Build Supabase payload and save ───────────────────────────────────────────
async function submitOnboarding() {
  const btn     = document.getElementById('onb-next');
  const errorEl = document.getElementById('onb-error');
  btn.textContent = 'Guardando...';
  btn.disabled    = true;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { showScreen('auth'); return; }

  // Build quads_data
  const quads_data = {};
  for (const key of ['mente', 'cuerpo', 'espiritu', 'vocacion']) {
    quads_data[key] = _onbData[key] || { level: 2.0, archetype: '', phase: '', strengths: [], gaps: [] };
  }

  // Build challenges
  const toItems = (lines, prefix) =>
    lines.map((text, i) => ({ id: `${prefix}${i + 1}`, text, type: 'manual' }));

  const challenges = {
    '30dias': {
      title:    '30 DÍAS',
      subtitle: 'Fase de Reconocimiento',
      items:    toItems(_onbData.c30 || [], 'c30_'),
    },
    '90dias': {
      title:    '90 DÍAS',
      subtitle: 'Fase de Implementación',
      items:    toItems(_onbData.c90 || [], 'c90_'),
    },
    '12meses': {
      title:    '6–12 MESES',
      subtitle: 'Fase de Integración de Estilo de Vida',
      items:    toItems(_onbData.c12 || [], 'c12_'),
    },
  };

  const { error } = await supabase.from('user_configs').upsert({
    id:       session.user.id,
    metatype: _onbData.metatype || '',
    quads_data,
    challenges,
  });

  if (error) {
    errorEl.textContent   = 'Error al guardar. Intentá de nuevo.';
    errorEl.style.display = 'block';
    btn.textContent = 'Guardar mi perfil';
    btn.disabled    = false;
    return;
  }

  showScreen('loading');
  await initApp();
}

// ─── SESSION ROUTING ──────────────────────────────────────────────────────────
async function routeOnLoad() {
  showScreen('loading');

  const { data: { session } } = await supabase.auth.getSession();

  if (!session) {
    renderAuthScreen();
    showScreen('auth');
    return;
  }

  const { data: config } = await supabase
    .from('user_configs')
    .select('id')
    .eq('id', session.user.id)
    .maybeSingle();

  if (!config) {
    renderOnboardingScreen();
    showScreen('onboarding');
    return;
  }

  await initApp();
}

supabase.auth.onAuthStateChange(async (event, session) => {
  if (event === 'SIGNED_IN') {
    const { data: config } = await supabase
      .from('user_configs')
      .select('id')
      .eq('id', session.user.id)
      .maybeSingle();

    if (!config) {
      renderOnboardingScreen();
      showScreen('onboarding');
    } else {
      showScreen('loading');
      await initApp();
    }
  }
  if (event === 'SIGNED_OUT') {
    renderAuthScreen();
    showScreen('auth');
  }
});

async function logout() {
  await supabase.auth.signOut();
}

document.addEventListener('DOMContentLoaded', routeOnLoad);
