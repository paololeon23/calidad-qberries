/** App principal — router, formularios, resumen */
window.QB = window.QB || {};

QB.App = (() => {
  const state = {
    screen: "home",
    type: null,
    data: {},
    score: null,
    clientId: null,
    saving: false,
    uploadsPage: 0,
  };

  const UPLOADS_PAGE_SIZE = 10;
  const DRAFT_KEY = "qb_eval_drafts";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  function readAllDrafts_() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return {};
      const d = JSON.parse(raw);
      return d && typeof d === "object" ? d : {};
    } catch {
      return {};
    }
  }

  function saveDraft_() {
    try {
      if (!state.type || (state.screen !== "form" && state.screen !== "resumen")) return;
      if (state.type === "biometria" && state.screen === "form") bioSync_();
      const data =
        state.screen === "form" && $("#form-root")
          ? { ...state.data, ...readFormSafe_() }
          : state.data || {};
      const all = readAllDrafts_();
      all[state.type] = {
        data,
        score: state.score || null,
        clientId: state.clientId || null,
        screen: state.screen,
        at: Date.now(),
      };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(all));
    } catch (_) {
      /* ignore */
    }
  }

  function readFormSafe_() {
    try {
      return readForm();
    } catch {
      return {};
    }
  }

  function draftIsMeaningful_(d) {
    if (!d || !d.data) return false;
    if (d.score) return true;
    if (Array.isArray(d.data.muestras)) {
      return !!String(d.data.evaluador || "").trim() || d.data.muestras.some((m) => !bioIsEmpty_(m));
    }
    return Object.keys(d.data).some((k) => {
      if (k === "fecha") return false;
      const v = d.data[k];
      return v != null && String(v).trim() !== "";
    });
  }

  function loadDraft_(type) {
    try {
      const all = readAllDrafts_();
      const d = all[type];
      if (!d || !d.data) return null;
      if (type !== "biometria" && d.at && Date.now() - d.at > 7 * 24 * 60 * 60 * 1000) {
        clearDraft_(type);
        return null;
      }
      if (!draftIsMeaningful_(d)) {
        clearDraft_(type);
        return null;
      }
      return d;
    } catch {
      return null;
    }
  }

  function clearDraft_(type) {
    try {
      if (!type) {
        localStorage.removeItem(DRAFT_KEY);
        return;
      }
      const all = readAllDrafts_();
      if (!(type in all)) return;
      delete all[type];
      if (Object.keys(all).length) localStorage.setItem(DRAFT_KEY, JSON.stringify(all));
      else localStorage.removeItem(DRAFT_KEY);
    } catch (_) {
      /* ignore */
    }
  }

  const FB_ICONS = {
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01"/><path d="M11 12h1v5h1"/></svg>',
  };

  let fbTimer = null;
  let fbResolve = null;

  function ensureToastStack() {
    let stack = document.getElementById("qb-toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "qb-toast-stack";
      stack.className = "qb-toast-stack";
      document.body.appendChild(stack);
    }
    return stack;
  }

  function toast(msg, type = "ok") {
    const stack = ensureToastStack();
    stack.querySelectorAll(".qb-toast-item").forEach((el) => {
      if (el.textContent === msg || (type === "error" && el.classList.contains("error"))) el.remove();
    });
    const el = document.createElement("div");
    el.className = `qb-toast-item ${type === "warn" ? "warn" : type}`;
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity .2s";
      setTimeout(() => el.remove(), 220);
    }, 2800);
  }

  let fbHideTimer = 0;

  function closeFeedback(result) {
    const root = $("#qb-fb");
    if (!root) return;
    clearTimeout(fbTimer);
    clearTimeout(fbHideTimer);
    fbTimer = null;
    fbHideTimer = 0;
    root.classList.remove("open");
    root.hidden = true;
    if (fbResolve) {
      const r = fbResolve;
      fbResolve = null;
      r(result);
    }
  }

  function feedback({ title, text = "", type = "ok", confirmText = "Listo", cancelText = null, autoClose = 0 }) {
    return new Promise((resolve) => {
      const root = $("#qb-fb");
      const icon = $("#qb-fb-icon");
      const titleEl = $("#qb-fb-title");
      const textEl = $("#qb-fb-text");
      const actions = $("#qb-fb-actions");
      if (!root || !icon || !titleEl || !textEl || !actions) {
        toast(title, type === "error" ? "error" : type === "warn" ? "warn" : "ok");
        resolve(true);
        return;
      }
      if (fbResolve) fbResolve(false);
      fbResolve = resolve;
      clearTimeout(fbTimer);
      clearTimeout(fbHideTimer);
      fbHideTimer = 0;

      icon.className = `qb-fb-icon ${type}`;
      icon.innerHTML = FB_ICONS[type] || FB_ICONS.info;
      titleEl.textContent = title;
      textEl.textContent = text;
      textEl.hidden = !text;

      actions.innerHTML = "";
      if (cancelText) {
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "qb-fb-secondary";
        cancelBtn.textContent = cancelText;
        cancelBtn.addEventListener("click", () => closeFeedback(false));
        actions.appendChild(cancelBtn);
      }
      const okBtn = document.createElement("button");
      okBtn.type = "button";
      okBtn.className = "qb-fb-primary";
      okBtn.textContent = confirmText;
      okBtn.addEventListener("click", () => closeFeedback(true));
      actions.appendChild(okBtn);

      root.classList.add("open");
      root.hidden = false;

      if (autoClose > 0 && !cancelText) {
        fbTimer = setTimeout(() => closeFeedback(true), autoClose);
      }
    });
  }

  function setLoading(on, title = "Procesando...") {
    const root = $("#qb-loader");
    const text = $("#qb-loader-text");
    if (!root) return;
    if (on) {
      if (text) text.textContent = title;
      root.hidden = false;
      root.setAttribute("aria-busy", "true");
    } else {
      root.hidden = true;
      root.removeAttribute("aria-busy");
    }
  }

  let confirmBusy_ = false;
  async function confirmCancel() {
    if (confirmBusy_) return false;
    confirmBusy_ = true;
    try {
      return await feedback({
        title: "¿Salir de la evaluación?",
        text: "Los datos quedan en el celular hasta que pulses Guardar.",
        type: "warn",
        confirmText: "Salir",
        cancelText: "Seguir",
      });
    } finally {
      confirmBusy_ = false;
    }
  }

  function todayISO() {
    if (QB.API?.todayKey) return QB.API.todayKey();
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  }

  /** Día operativo América/Lima — formato UI DD/MM/YYYY */
  function formatFechaDisplay_(iso) {
    const s = String(iso || "").trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return s;
    return `${m[3]}/${m[2]}/${m[1]}`;
  }

  /** Siempre el día de hoy — no dejar fecha pegada de otro día */
  function syncFechaHoy() {
    const hoy = todayISO();
    if (!state.data) state.data = {};
    state.data.fecha = hoy;
    const hidden = $("#field-fecha");
    const trig = $("#trig-fecha");
    if (hidden) hidden.value = hoy;
    if (trig) {
      const span = trig.querySelector(".value, .placeholder");
      if (span) {
        span.className = "value";
        span.textContent = formatFechaDisplay_(hoy);
      }
    }
    return hoy;
  }

  function nowStamp() {
    const d = new Date();
    return d.toLocaleString("es-PE", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function showScreen(id) {
    state.screen = id;
    document.body.dataset.qbScreen = id;
    if (id !== "form") document.documentElement.style.setProperty("--kb", "0px");
    $$(".screen").forEach((s) => s.classList.toggle("active", s.id === `screen-${id}`));
    const scroller = document.querySelector(`#screen-${id} .panel-scroll`);
    if (scroller) scroller.scrollTop = 0;
  }

  function mountActionBars_() {
    document.querySelectorAll("#screen-form > .form-actions, #screen-resumen > .form-actions").forEach((bar) => {
      document.body.appendChild(bar);
    });
    document.body.dataset.qbScreen = state.screen || "home";
  }

  function bindKeyboardBar_() {
    const root = document.documentElement;
    let held = -1;
    let raf = 0;

    function formInputFocused_() {
      if (document.querySelector(".overlay.open")) return false;
      const el = document.activeElement;
      if (!el || !el.matches) return false;
      if (el.closest("#precise-overlay, .overlay")) return false;
      return el.matches(
        "input:not([type=hidden]):not([type=button]):not([type=checkbox]):not([type=radio]), textarea"
      );
    }

    function liveInset_() {
      if (!formInputFocused_()) return 0;
      const vv = window.visualViewport;
      let gap = 0;
      if (vv) {
        gap = Math.round(window.innerHeight - (vv.offsetTop || 0) - vv.height);
        if (gap < 48) gap = 0;
      }
      const vk = navigator.virtualKeyboard;
      const vkH = vk && vk.boundingRect ? Math.round(vk.boundingRect.height) : 0;
      if (gap > 0) return gap;
      return vkH > 40 ? vkH : 0;
    }

    let dropTimer = 0;
    function paint_() {
      raf = 0;
      const px = liveInset_();
      if (px > 0) {
        if (dropTimer) {
          clearTimeout(dropTimer);
          dropTimer = 0;
        }
        if (px === held) return;
        held = px;
        root.style.setProperty("--kb", px + "px");
        return;
      }
      if (held <= 0 || dropTimer) return;
      dropTimer = setTimeout(() => {
        dropTimer = 0;
        if (liveInset_() > 0) return;
        held = 0;
        root.style.setProperty("--kb", "0px");
      }, 220);
    }

    function queue_() {
      if (raf) return;
      raf = requestAnimationFrame(paint_);
    }

    const vk = navigator.virtualKeyboard;
    if (vk && vk.addEventListener) {
      try { vk.overlaysContent = true; } catch (_) {}
      vk.addEventListener("geometrychange", queue_);
    }
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", queue_);
      window.visualViewport.addEventListener("scroll", queue_);
    }
    document.addEventListener("focusin", queue_);
    document.addEventListener("focusout", queue_);
  }

  function goHome() {
    state.type = null;
    state.data = {};
    state.score = null;
    state.clientId = null;
    state.saving = false;
    showScreen("home");
    updateStatusUI();
  }

  function clearEvalSession() {
    const type = state.type;
    state.type = null;
    state.data = {};
    state.score = null;
    state.clientId = null;
    state.saving = false;
    if (type) clearDraft_(type);
  }

  let startEvalBusy_ = false;
  async function startEval(type) {
    if (startEvalBusy_ || state.saving) return;
    startEvalBusy_ = true;
    try {
      state.type = type;
      const draft = loadDraft_(type);
      if (draft && draft.data) {
        state.data = { ...draft.data, fecha: todayISO() };
        state.score = draft.score || null;
        state.clientId = draft.clientId || null;
      } else {
        state.data = { fecha: todayISO() };
        state.score = null;
        state.clientId = null;
      }
      if (type === "caida") {
        state.data.momento = "Después de cosecha";
      }
      if (!usesIdentificacion_(type)) delete state.data.identificacion;
      state.saving = false;
      if (QB.Data && !QB.Data.isReady()) {
        setLoading(true, "Cargando catálogos...");
        try {
          await QB.Data.load();
        } catch (_) {
          /* catálogo seed / offline */
        }
      }
      if (QB.Data?.ensureEvaluadores) {
        const n = (QB.Data.evaluadorOptions("") || []).length;
        if (!n) {
          setLoading(true, "Cargando evaluadores...");
          try {
            await QB.Data.ensureEvaluadores();
          } catch (_) {}
        }
      }
      const resumeResumen = draft && draft.screen === "resumen" && draft.score;
      if (resumeResumen) {
        renderResumen();
        showScreen("resumen");
        $("#progress-fill").style.width = "100%";
      } else {
        renderForm();
        showScreen("form");
        $("#progress-fill").style.width = "45%";
      }
      saveDraft_();
      if (draft) toast("Borrador recuperado", "info");
    } finally {
      setLoading(false);
      startEvalBusy_ = false;
    }
  }

  /* ——— Icons ——— */
  const ICONS = {
    calidad: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l2.2 4.5 5 .7-3.6 3.5.9 5.1L12 14.8 7.5 16.8l.9-5.1L4.8 8.2l5-.7L12 3z"/></svg>`,
    descarte: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M9 7V5h6v2M6 7l1 12h10l1-12"/><path d="M10 11v5M14 11v5"/></svg>`,
    caida: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v10"/><path d="M8 9l4 4 4-4"/><path d="M5 19h14"/><circle cx="12" cy="16" r="1.5" fill="currentColor"/></svg>`,
    planta: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21V11"/><path d="M12 11c-4-1-6-4-6-7 4 0 6 2 6 5"/><path d="M12 11c4-1 6-4 6-7-4 0-6 2-6 5"/><path d="M9 21h6"/></svg>`,
    bpa: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`,
    inocuidad: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l8 4v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V7l8-4z"/></svg>`,
    incidencias: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><circle cx="12" cy="16" r="1" fill="currentColor"/></svg>`,
    calibres: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="14" r="3"/><circle cx="15" cy="11" r="4"/><circle cx="16" cy="17" r="2.2"/></svg>`,
    campo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19h16"/><path d="M6 19V9l3-2 3 3 3-4 3 3v10"/><path d="M9 19v-5h3v5"/></svg>`,
    biometria: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/></svg>`,
    chevron: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M9 6l6 6-6 6"/></svg>`,
    back: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M15 18l-6-6 6-6"/></svg>`,
    caret: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 9l6 6 6-6"/></svg>`,
  };

  const EVAL_CODES = {
    calidad: "QC-01 · Cosechador",
    descarte: "QC-02 · Descarte",
    caida: "QC-03 · Caída",
    planta: "QC-04 · Planta",
    bpa: "VF-01 · BPAS",
    inocuidad: "VF-02 · Inocuidad",
    incidencias: "VF-03 · Incidencias",
    calibres: "QC-05 · Calibres",
    campo: "VF-04 · Campo",
    biometria: "VF-05 · Biometría",
  };

  function isChecklistType_(type) {
    return type === "bpa" || type === "inocuidad" || type === "incidencias";
  }

  /** Identificación solo VF-02 Inocuidad y VF-03 Incidencias */
  function usesIdentificacion_(type) {
    return type === "inocuidad" || type === "incidencias";
  }

  /** Ocultas del inicio: Inocuidad e Incidencias. La lógica sigue por si hay pendientes viejos. */
  const HIDDEN_EVALS_ = new Set(["inocuidad", "incidencias"]);

  function renderHome() {
    const drafts = readAllDrafts_();
    const grid = $("#eval-grid");
    grid.innerHTML = Object.values(QB.EVALS)
      .filter((e) => !HIDDEN_EVALS_.has(e.id))
      .map(
        (e, i) => `
      <button type="button" class="eval-card" data-type="${e.id}" style="--i:${i}">
        <div class="eval-icon">${ICONS[e.id]}</div>
        <div class="eval-meta">
          <h2>${e.title}</h2>
          <p>${e.desc}</p>
          <span class="eval-code">${EVAL_CODES[e.id] || ""}${draftIsMeaningful_(drafts[e.id]) ? " · Borrador" : ""}</span>
        </div>
        <span class="eval-go" aria-hidden="true">${ICONS.chevron}</span>
      </button>`
      )
      .join("");

    grid.querySelectorAll(".eval-card").forEach((btn) => {
      btn.addEventListener("click", () => startEval(btn.dataset.type));
    });
    renderOpsPanel();
  }

  /** Solo localStorage — cero GET/POST al Script */
  function renderOpsPanel() {
    const dateEl = $("#ops-date");
    if (!dateEl) return;

    let stats;
    try {
      stats = QB.API.getTodayOpsStats
        ? QB.API.getTodayOpsStats()
        : null;
    } catch (_) {
      stats = null;
    }

    const now = new Date();
    dateEl.textContent = now.toLocaleDateString("es-PE", {
      timeZone: "America/Lima",
      weekday: "long",
      day: "numeric",
      month: "long",
    });

    const byType = stats?.byType || {};
    let total = 0;
    ["calidad", "descarte", "caida", "planta", "bpa", "inocuidad", "incidencias", "calibres", "campo", "biometria"].forEach((t) => {
      const n = Number(byType[t]) || 0;
      total += n;
      const el = $(`#kpi-tipo-${t}`);
      if (el) el.textContent = String(n);
      $(`.ops-type[data-type="${t}"]`)?.classList.toggle("has-count", n > 0);
    });

    const hoyEl = $("#kpi-hoy");
    const pendEl = $("#kpi-pend");
    const pend = Number(stats?.pending ?? QB.API.pendingCount()) || 0;
    const last = stats?.last || null;
    if (hoyEl) hoyEl.textContent = String(total);
    if (pendEl) pendEl.textContent = String(pend);
    $("#kpi-pend-wrap")?.classList.toggle("warn", pend > 0);

    const lastWrap = $("#ops-last");
    if (!lastWrap) return;

    if (!last) {
      lastWrap.innerHTML = `
        <p class="ops-section-label">Actividad reciente</p>
        <div class="ops-brief">
          <div class="ops-brief-row"><span>Estado</span><strong>Listo para evaluar</strong></div>
          <div class="ops-brief-row"><span>Conexión</span><strong>${navigator.onLine ? "En línea" : "Sin conexión"}</strong></div>
          <p class="ops-tip">Seleccione un protocolo, complete la evaluación y pulse GUARDAR. Sin conexión, el registro queda en cola.</p>
        </div>`;
      return;
    }

    const evalDef = QB.EVALS[last.type];
    const title = evalDef ? evalDef.title : last.type || "—";
    const who = personDisplay(last.cosechador || last.evaluador || "—");
    const variedad = last.variedad || "";
    const time = last.at
      ? new Date(last.at).toLocaleTimeString("es-PE", {
          timeZone: "America/Lima",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";
    const loteBig =
      last.lote != null && last.lote !== ""
        ? QB.Data?.loteShortLabel?.(QB.Data.findLote(last.codLote || last.lote)) || `Lote ${last.lote}`
        : "—";
    let modSm = "—";
    let turSm = "—";
    if ((last.codLote || last.lote) && QB.Data?.loteMeta) {
      const loteMeta = QB.Data.loteMeta(last.codLote || last.lote);
      modSm = loteMeta.modulo || last.modulo || "—";
      turSm = loteMeta.turno ? `T${loteMeta.turno}` : last.turno ? `T${last.turno}` : "—";
    } else {
      modSm = last.modulo || "—";
      turSm = last.turno != null && last.turno !== "" ? `T${last.turno}` : "—";
    }

    lastWrap.innerHTML = `
      <p class="ops-section-label">Actividad reciente</p>
      <div class="ops-last-card">
        <div class="ops-last-top">
          <span class="ops-last-tag">Último registro</span>
          <span class="ops-last-time">${escapeHtml(time)}</span>
        </div>
        <div class="ops-last-body">
          <div class="ops-last-info">
            <strong>${escapeHtml(title)}</strong>
            <p>${escapeHtml(who)}${variedad ? ` · ${escapeHtml(variedad)}` : ""}</p>
          </div>
          <div class="ops-last-score" title="Lote · Módulo · Turno">
            <span class="big">${escapeHtml(loteBig)}</span>
            <span class="sm">${escapeHtml(modSm)}</span>
            <span class="sm">${escapeHtml(turSm)}</span>
          </div>
        </div>
      </div>`;
  }

  function openUploadsHistory() {
    state.uploadsPage = 0;
    renderUploadsHistory();
    showScreen("uploads");
  }

  function openSyncModal() {
    const root = $("#qb-sync");
    const ver = $("#qb-sync-version");
    if (ver) ver.textContent = `v${QB.CONFIG.VERSION || "1.1.0"}`;
    refreshInstallUi_();
    if (!root) return;
    root.hidden = false;
    requestAnimationFrame(() => root.classList.add("open"));
  }

  /* ——— Instalar PWA (Android) / Anclar al inicio (iPhone) ——— */
  let deferredInstallPrompt = null;
  const INSTALL_DISMISS_KEY = "qb_install_dismissed";

  function isAppInstalled_() {
    if (window.matchMedia("(display-mode: standalone)").matches) return true;
    if (window.matchMedia("(display-mode: minimal-ui)").matches) return true;
    if (navigator.standalone === true) return true; // iOS Safari
    return false;
  }

  function isIosSafari_() {
    const ua = navigator.userAgent || "";
    const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const webkit = /WebKit/i.test(ua);
    const chromeLike = /CriOS|FxiOS|EdgiOS|OPiOS|Chrome/i.test(ua);
    return iOS && webkit && !chromeLike;
  }

  function refreshInstallUi_() {
    const installed = isAppInstalled_();
    const banner = $("#install-banner");
    const title = $("#install-banner-title");
    const text = $("#install-banner-text");
    const btn = $("#btn-install-app");
    const dismissed = localStorage.getItem(INSTALL_DISMISS_KEY) === "1";

    if (installed) {
      if (banner) banner.hidden = true;
      return;
    }

    const ios = isIosSafari_();
    const canNative = !!deferredInstallPrompt;

    if (title) {
      title.textContent = ios ? "Anclar a inicio" : "Instalar Q Calidad";
    }
    if (text) {
      text.textContent = ios
        ? "En Safari: Compartir → Agregar a pantalla de inicio."
        : "Agrégala a tu inicio para usarla como app en campo.";
    }
    if (btn) btn.textContent = ios ? "Cómo hacerlo" : "Instalar";

    const showBanner = !dismissed && (canNative || ios);
    if (banner) banner.hidden = !showBanner;
  }

  async function enableSyncNotifications_() {
    if (!("Notification" in window)) return false;
    try {
      if (Notification.permission === "granted") return true;
      if (Notification.permission === "denied") return false;
      const perm = await Notification.requestPermission();
      return perm === "granted";
    } catch (_) {
      return false;
    }
  }

  async function showSyncNotification_(title, body, renotify) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    if (!navigator.serviceWorker) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, {
        body: body || "",
        icon: "./assets/icon-192.png",
        badge: "./assets/icon-192.png",
        tag: "qb-sync-upload",
        renotify: !!renotify,
        silent: !renotify,
        data: { url: "./index.html" },
      });
    } catch (_) {}
  }

  function notifyUploadProgress_(d) {
    const phase = d && d.phase;
    const sent = Number(d.sent) || 0;
    const total = Number(d.total) || 0;
    const remain = Number(d.remain);
    if (phase === "start") {
      const n = total || remain || 0;
      if (!n) return;
      showSyncNotification_("Subiendo pendientes", `Enviando ${n} registro${n === 1 ? "" : "s"}…`, true);
      return;
    }
    if (phase === "progress") {
      if (!total) return;
      showSyncNotification_("Subiendo pendientes", `Enviados ${sent} de ${total}`, false);
      return;
    }
    if (phase === "done") {
      if (d.stale) {
        showSyncNotification_(
          "Envío interrumpido",
          `Enviados ${sent}. Quedan ${Number.isFinite(remain) ? remain : 0}.`,
          true
        );
        return;
      }
      if (remain > 0) {
        showSyncNotification_("Quedan pendientes", `Enviados ${sent}. Quedan ${remain}.`, true);
        return;
      }
      if (sent > 0) {
        showSyncNotification_("Pendientes enviados", `Se subieron ${sent} registro${sent === 1 ? "" : "s"}.`, true);
      }
    }
  }

  async function promptInstallApp_() {
    enableSyncNotifications_();
    if (isAppInstalled_()) {
      toast("Ya está instalada", "ok");
      return;
    }

    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if (choice && choice.outcome === "accepted") {
          localStorage.setItem(INSTALL_DISMISS_KEY, "1");
          toast("App instalada ✓ — abriendo…", "ok");
          // Refuerza apertura en modo app
          setTimeout(() => {
            try {
              window.location.replace("./index.html?source=pwa");
            } catch (_) {}
          }, 350);
        }
      } catch (_) {
        /* ignore */
      }
      refreshInstallUi_();
      return;
    }

    // Sin evento nativo aún → ir a página de instalación (QR / Netlify)
    const installPage = "install.html";
    if (isIosSafari_()) {
      closeSyncModal();
      await feedback({
        title: "Anclar en iPhone",
        text: "1) Toca Compartir (□↑) abajo en Safari. 2) Elige «Agregar a pantalla de inicio». 3) Confirma Agregar. Así queda como app.",
        type: "info",
        confirmText: "Entendido",
      });
      return;
    }

    window.location.href = installPage;
  }

  function setupInstallPrompt_() {
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      refreshInstallUi_();
    });
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      localStorage.setItem(INSTALL_DISMISS_KEY, "1");
      refreshInstallUi_();
      toast("App instalada ✓", "ok");
      // Abrir en modo instalado
      setTimeout(() => {
        if (!isAppInstalled_()) {
          try {
            window.location.replace("./index.html?source=pwa");
          } catch (_) {}
        }
      }, 400);
    });
    refreshInstallUi_();
  }

  function closeSyncModal(immediate) {
    const root = $("#qb-sync");
    if (!root) return;
    root.classList.remove("open");
    if (immediate) {
      root.hidden = true;
      return;
    }
    setTimeout(() => {
      if (!root.classList.contains("open")) root.hidden = true;
    }, 220);
  }

  async function updateApp() {
    setLoading(true, "Actualizando app...");
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
        await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
      }
      if (window.caches) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch (_) {
      /* ignore */
    } finally {
      setLoading(false);
    }
    closeSyncModal();
    toast("App actualizada — recargando…", "ok");
    setTimeout(() => {
      const url = new URL(window.location.href);
      url.searchParams.set("_v", String(Date.now()));
      window.location.replace(url.toString());
    }, 500);
  }

  async function clearAppCache() {
    closeSyncModal();
    await new Promise((r) => setTimeout(r, 240));

    const ok = await feedback({
      title: "¿Reiniciar app limpia?",
      text: "Borra TODO lo local: pendientes, borradores, historial, caché y errores. Queda como recién instalada. Lo ya enviado al Sheet no se toca.",
      type: "warn",
      confirmText: "Borrar todo",
      cancelText: "Cancelar",
    });
    if (!ok) return;

    setLoading(true, "Limpiando todo…");
    try {
      if (QB.API?.wipeAllLocalData) await QB.API.wipeAllLocalData();
      else {
        const toRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith("qb_") || k.startsWith("QB_"))) toRemove.push(k);
        }
        toRemove.forEach((k) => localStorage.removeItem(k));
      }
      try {
        sessionStorage.clear();
      } catch (_) {}
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
      }
      if (window.caches) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      clearEvalSession();
      goHome();
    } catch (_) {
      /* ignore */
    } finally {
      setLoading(false);
    }
    closeSyncModal();
    toast("App limpia — recargando…", "ok");
    setTimeout(() => {
      const url = new URL(window.location.href);
      url.searchParams.set("_v", String(Date.now()));
      window.location.replace(url.toString());
    }, 400);
  }

  function showTipAdvice(tip) {
    const tips = {
      offline: {
        title: "Trabajo sin red",
        text: "Si cierras el app, el formulario queda guardado. Al GUARDAR, se envía o queda en cola (pend.) hasta tener señal; ahí se limpia el borrador.",
      },
      resumen: {
        title: "Ver tus registros",
        text: "En el inicio pulsa Resumen para ver enviados y pendientes, 10 por página.",
      },
      una: {
        title: "Una evaluación a la vez",
        text: "Completa una, ve a Resumen, pulsa GUARDAR y recién ahí sigue con la siguiente. Así no se mezclan formularios ni borradores.",
      },
      soporte: {
        title: "Soporte",
        text: "Si tienes problemas con el app, contacta a support: Paolo León.",
      },
    };
    const t = tips[tip] || tips.offline;
    closeSyncModal();
    setTimeout(() => {
      feedback({ title: t.title, text: t.text, type: "info", confirmText: "Entendido" });
    }, 240);
  }

  /* ——— Modo transferencia (cierre de día · hasta 0 pendientes) ——— */
  const TRANSFER_FLAG = "qb_transfer_active";
  let transferAbort_ = null;
  let transferWake_ = null;
  let transferRunning_ = false;
  let transferUiDone_ = false; // true cuando ya se puede pulsar Listo

  function setTransferUi_(opts = {}) {
    const root = $("#qb-transfer");
    const sub = $("#qb-transfer-sub");
    const count = $("#qb-transfer-count");
    const fill = $("#qb-transfer-fill");
    const hint = $("#qb-transfer-hint");
    const actions = $("#qb-transfer-actions");
    const spin = root?.querySelector(".qb-transfer-spinner");
    if (!root) return;

    if (opts.open) {
      transferUiDone_ = false;
      root.hidden = false;
      requestAnimationFrame(() => root.classList.add("open"));
    }
    if (opts.close) {
      transferUiDone_ = false;
      root.classList.remove("open");
      root.hidden = true;
      if (actions) actions.hidden = true;
      if (spin) spin.hidden = false;
      root.classList.remove("is-done");
    }
    if (sub && opts.message != null) sub.textContent = opts.message;
    if (hint && opts.hint != null) hint.textContent = opts.hint;
    const sent = Number(opts.sent) || 0;
    const remain = Number.isFinite(Number(opts.remain)) ? Number(opts.remain) : pendingSafe_();
    const pass = opts.pass === 2 ? 2 : opts.pass === 1 ? 1 : 0;
    if (count) {
      if (pass) count.textContent = `${pass} / 2`;
      else if (opts.doneState) count.textContent = remain > 0 ? `${remain} pendientes` : "0 pendientes";
      else {
        const total = Math.max(Number(opts.total) || 0, sent + remain, 1);
        count.textContent = `${Math.min(sent, total)} / ${total}`;
      }
    }
    if (fill) {
      let pct = 0;
      if (pass === 1) pct = opts.doneState ? (remain > 0 ? 50 : 100) : 46;
      else if (pass === 2) pct = opts.doneState ? 100 : 78;
      else if (opts.doneState && remain === 0) pct = 100;
      else {
        const total = Math.max(Number(opts.total) || 0, sent + remain, 1);
        pct = Math.min(100, Math.round((sent / total) * 100));
      }
      fill.style.width = `${pct}%`;
    }
    if (opts.doneState) transferUiDone_ = true;
    if (spin) spin.hidden = !!opts.doneState;
    if (actions) actions.hidden = !opts.doneState;
    root.classList.toggle("is-done", !!opts.doneState);
  }

  /** Avisa una sola vez cuando se borraron pendientes vencidos. */
  function noticeExpired_() {
    const n = QB.API.takeExpired?.() || 0;
    if (!n) return;
    feedback({
      title: "Pendientes vencidos",
      text: `Se eliminaron ${n} registro${n === 1 ? "" : "s"} de días anteriores. No se enviaron.`,
      type: "info",
      confirmText: "Entendido",
      cancelText: null,
    });
  }

  function pendingSafe_() {
    try {
      return QB.API.pendingCount() || 0;
    } catch {
      return 0;
    }
  }

  async function acquireWakeLock_() {
    releaseWakeLock_();
    try {
      if (navigator.wakeLock?.request) {
        transferWake_ = await navigator.wakeLock.request("screen");
        transferWake_.addEventListener("release", () => {
          /* se re-pide al volver visible si sigue activo */
        });
      }
    } catch (_) {
      /* algunos Android bloquean wake lock */
    }
  }

  function releaseWakeLock_() {
    try {
      transferWake_?.release?.();
    } catch (_) {}
    transferWake_ = null;
  }

  function registerBgSync_() {
    try {
      navigator.serviceWorker?.ready?.then((reg) => {
        if (reg.sync) reg.sync.register("qb-flush-pending").catch(() => {});
      });
    } catch (_) {}
  }

  async function promptTransferMode_() {
    closeSyncModal(true);
    const pend = pendingSafe_();
    let pass2 = false;
    try {
      pass2 = sessionStorage.getItem("qb_transfer_retry") === "1";
    } catch (_) {}
    const ok = await feedback({
      title: pass2 ? "Paso 2 de 2" : "Paso 1 de 2",
      text:
        pend > 0
          ? pass2
            ? "Se cierra el envío con la señal disponible."
            : "Se envía lo que tenga conexión en este momento."
          : "No hay pendientes ahora. Si guardas más hoy, vuelve a activarlo al cerrar el día.",
      type: "info",
      confirmText: pend > 0 ? (pass2 ? "Continuar" : "Iniciar") : "Entendido",
      cancelText: pend > 0 ? "Cancelar" : null,
    });
    if (!ok) return;
    if (pend > 0) startTransferMode_();
  }

  async function startTransferMode_() {
    if (transferRunning_) return;
    transferRunning_ = true;
    try {
      sessionStorage.setItem(TRANSFER_FLAG, "1");
    } catch (_) {}

    transferAbort_?.abort?.();
    transferAbort_ = new AbortController();

    let dropStale = false;
    try {
      dropStale = sessionStorage.getItem("qb_transfer_retry") === "1";
      sessionStorage.removeItem("qb_transfer_retry");
    } catch (_) {}
    const pass = dropStale ? 2 : 1;

    closeSyncModal();
    setTransferUi_({
      open: true,
      doneState: false,
      pass,
      sent: 0,
      remain: pendingSafe_(),
      total: pendingSafe_(),
      message: pass === 2 ? "Paso 2 de 2" : "Paso 1 de 2",
      hint: pass === 2 ? "Cerrando el envío del día." : "Enviando los registros que tienen señal.",
    });
    await acquireWakeLock_();
    registerBgSync_();

    try {
      if (QB.API.whenReady) await QB.API.whenReady();
      const result = await QB.API.flushUntilEmpty({
        signal: transferAbort_.signal,
        singlePass: true,
        onProgress: (p) => {
          setTransferUi_({
            pass,
            sent: p.sent || 0,
            remain: p.remain != null ? p.remain : pendingSafe_(),
            total: p.total,
            message: pass === 2 ? "Paso 2 de 2" : "Paso 1 de 2",
            hint:
              p.phase === "offline"
                ? "Sin señal en este momento. Puedes continuar cuando vuelva."
                : pass === 2
                  ? "Cerrando el envío del día."
                  : "Enviando los registros que tienen señal.",
            doneState: false,
          });
          updateStatusUI();
        },
      });

      updateStatusUI();
      renderOpsPanel();

      if (result.ok && !pendingSafe_()) {
        try {
          sessionStorage.removeItem(TRANSFER_FLAG);
          sessionStorage.removeItem("qb_transfer_retry");
        } catch (_) {}
        setTransferUi_({
          doneState: true,
          pass: 2,
          sent: result.sent || 0,
          remain: 0,
          message: "Envío completado",
          hint: "El cierre del día quedó registrado.",
        });
        toast("Envío completado", "ok");
      } else if (result.aborted) {
        setTransferUi_({
          doneState: true,
          pass,
          sent: result.sent || 0,
          remain: pendingSafe_(),
          message: "Envío en pausa",
          hint: "Puedes retomarlo cuando quieras.",
        });
      } else if (pass === 1) {
        try {
          sessionStorage.setItem("qb_transfer_retry", "1");
          sessionStorage.removeItem(TRANSFER_FLAG);
        } catch (_) {}
        setTransferUi_({
          doneState: true,
          pass: 1,
          sent: result.sent || 0,
          remain: pendingSafe_(),
          message: "Paso 1 de 2 listo",
          hint: "Cuando quieras, inicia el paso 2.",
        });
      } else {
        try {
          sessionStorage.removeItem(TRANSFER_FLAG);
          sessionStorage.removeItem("qb_transfer_retry");
        } catch (_) {}
        setTransferUi_({
          doneState: true,
          pass: 2,
          sent: result.sent || 0,
          remain: pendingSafe_(),
          message: "Paso 2 de 2 listo",
          hint: "El cierre del día quedó registrado.",
        });
      }
    } catch (_) {
      setTransferUi_({
        doneState: true,
        pass,
        remain: pendingSafe_(),
        message: "Envío en pausa",
        hint: "Revisa la señal y vuelve a iniciar el paso.",
      });
    } finally {
      releaseWakeLock_();
      transferRunning_ = false;
    }
  }

  function closeTransferUi_() {
    // Listo siempre cierra (no se atasca). Cancela envío en curso y no reabre solo.
    try {
      transferAbort_?.abort?.();
    } catch (_) {}
    transferAbort_ = null;
    transferRunning_ = false;
    transferUiDone_ = false;
    releaseWakeLock_();
    try {
      sessionStorage.removeItem(TRANSFER_FLAG);
    } catch (_) {}
    setTransferUi_({ close: true });
    updateStatusUI();
    renderOpsPanel();
  }

  function maybeResumeTransfer_() {
    try {
      if (sessionStorage.getItem(TRANSFER_FLAG) !== "1") return;
    } catch (_) {
      return;
    }
    if (pendingSafe_() > 0 && navigator.onLine) {
      startTransferMode_();
    } else if (!pendingSafe_()) {
      try {
        sessionStorage.removeItem(TRANSFER_FLAG);
      } catch (_) {}
    }
  }

  function renderUploadCard(item) {
    const evalDef = QB.EVALS[item.type];
    const title = evalDef ? evalDef.short || evalDef.title : item.type;
    const who = personDisplay(item.cosechador || item.evaluador || "—");
    const dt = item.at ? new Date(item.at) : null;
    const fecha = dt
      ? dt.toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" })
      : "—";
    const hora = dt
      ? dt.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })
      : "";
    let loteBig = item.lote != null && item.lote !== "" ? `Lote ${item.lote}` : "—";
    let modSm = item.modulo || "—";
    let turSm = item.turno != null && item.turno !== "" ? `T${item.turno}` : "—";
    if ((item.codLote || item.lote) && QB.Data?.loteMeta) {
      const meta = QB.Data.loteMeta(item.codLote || item.lote);
      if (meta.modulo) modSm = meta.modulo;
      if (meta.turno) turSm = `T${meta.turno}`;
      if (meta.raw && QB.Data.loteShortLabel) loteBig = QB.Data.loteShortLabel(meta.raw);
      else if (meta.lote) loteBig = `Lote ${meta.lote}`;
    }
    const nota =
      item.nota != null && !Number.isNaN(Number(item.nota)) ? String(item.nota) : "—";
    const grade = item.calidadGlobal || "";
    const gradeClass = grade ? QB.Scoring.pillClass(grade) : "na";
    const pending = item.status === "pending";

    return `
      <article class="upload-card${pending ? " is-pending" : ""}" data-type="${escapeAttr(item.type)}">
        <div class="upload-card-top">
          <span class="upload-card-type">${escapeHtml(title)}</span>
          <span class="upload-card-status ${pending ? "pending" : "sent"}">${pending ? "Pendiente" : "Enviado"}</span>
        </div>
        <div class="upload-card-body">
          <div class="upload-card-info">
            <strong>${escapeHtml(who)}</strong>
            <p>${escapeHtml(item.variedad || "—")} · ${escapeHtml(fecha)}${hora ? ` · ${escapeHtml(hora)}` : ""}</p>
          </div>
          <div class="upload-card-score">
            <span class="big">${escapeHtml(loteBig)}</span>
            <span class="sm">${escapeHtml(modSm)}</span>
            <span class="sm">${escapeHtml(turSm)}</span>
          </div>
        </div>
        <div class="upload-card-foot">
          <span class="upload-card-nota">Nota ${escapeHtml(nota)}</span>
          ${grade ? `<span class="pill ${gradeClass}">${escapeHtml(grade)}</span>` : ""}
        </div>
      </article>`;
  }

  function renderUploadsHistory() {
    const listEl = $("#uploads-list");
    const summaryEl = $("#uploads-summary");
    const pagerEl = $("#uploads-pager");
    if (!listEl) return;

    const all = QB.API.getUploadHistory();
    const pendingN = all.filter((x) => x.status === "pending").length;
    const sentN = all.length - pendingN;
    const totalPages = Math.max(1, Math.ceil(all.length / UPLOADS_PAGE_SIZE));
    const page = Math.min(Math.max(0, state.uploadsPage), totalPages - 1);
    state.uploadsPage = page;

    if (summaryEl) {
      if (!all.length) {
        summaryEl.textContent = "Aún no hay registros guardados.";
      } else {
        summaryEl.textContent = `${all.length} registro${all.length === 1 ? "" : "s"} (últimas 12 h) · ${sentN} enviado${sentN === 1 ? "" : "s"} · ${pendingN} pendiente${pendingN === 1 ? "" : "s"}`;
      }
    }

    if (!all.length) {
      listEl.innerHTML = `
        <div class="uploads-empty">
          <p>Completa una evaluación y pulsa <strong>GUARDAR</strong>.</p>
          <p class="uploads-empty-sub">Aquí verás lo de las últimas 12 h (enviados y pendientes).</p>
        </div>`;
      if (pagerEl) pagerEl.hidden = true;
      return;
    }

    const slice = all.slice(page * UPLOADS_PAGE_SIZE, page * UPLOADS_PAGE_SIZE + UPLOADS_PAGE_SIZE);
    listEl.innerHTML = slice.map(renderUploadCard).join("");

    if (pagerEl) {
      pagerEl.hidden = totalPages <= 1;
      const info = $("#uploads-page-info");
      const prev = $("#uploads-prev");
      const next = $("#uploads-next");
      if (info) info.textContent = `${page + 1} / ${totalPages}`;
      if (prev) prev.disabled = page <= 0;
      if (next) next.disabled = page >= totalPages - 1;
    }
  }

  function updateStatusUI() {
    const online = navigator.onLine;
    const pending = QB.API.pendingCount();

    document.querySelectorAll("[data-chip-online], #chip-online").forEach((chip) => {
      chip.classList.toggle("online", online);
      chip.classList.toggle("offline", !online);
      const text = chip.querySelector(".chip-text");
      if (text) text.textContent = online ? "En línea" : "Sin conexión";
    });

    document.querySelectorAll("[data-chip-pending], #chip-pending").forEach((chip) => {
      chip.classList.toggle("has-items", pending > 0);
      const text =
        chip.querySelector("[data-pending-text]") ||
        chip.querySelector("#chip-pending-text") ||
        chip.querySelector(".chip-text");
      if (text) text.textContent = pending > 0 ? `${pending} pend.` : "0 pend.";
    });
  }

  async function syncPending(manual = false) {
    if (!navigator.onLine) {
      if (manual) toast("Sin conexión — no se puede sincronizar", "error");
      updateStatusUI();
      return;
    }
    if (QB.API.isSyncing && QB.API.isSyncing()) {
      if (manual) toast("Ya hay una sincronización en curso…", "info");
      return;
    }

    await (QB.API.whenReady ? QB.API.whenReady() : Promise.resolve());
    const before = QB.API.pendingCount();
    if (!before) {
      if (manual) toast("Sin pendientes", "ok");
      updateStatusUI();
      return;
    }

    // Auto (boot/online/visibility): no bloquear UI ni deshabilitar chips
    if (!manual) {
      QB.API.flushQueue({ soft: true, includeOld: true, revive: true }).catch(() => {});
      return;
    }

    document.querySelectorAll("#chip-pending, [data-chip-pending]").forEach((btn) => {
      btn.disabled = true;
      btn.setAttribute("aria-busy", "true");
    });

    try {
      const r = await QB.API.flushQueue({
        manual: true,
        includeOld: true,
        onProgress: () => {
          /* progreso vía qb:sync (throttle) */
        },
      });
      updateStatusUI();
      renderOpsPanel();
      if (state.screen === "uploads") renderUploadsHistory();

      if (r.busy) {
        toast("Ya hay una sincronización en curso…", "info");
      } else if (r.sent && !r.remain) {
        toast(`${r.sent} registros sincronizados correctamente.`, "ok");
      } else if (!navigator.onLine && r.remain) {
        toast(`Sin conexión — ${r.remain} pendientes guardados en el celular.`, "error");
      } else if (!r.remain) {
        toast("Sin pendientes", "ok");
      }
    } finally {
      document.querySelectorAll("#chip-pending, [data-chip-pending]").forEach((btn) => {
        btn.disabled = false;
        btn.removeAttribute("aria-busy");
      });
      updateStatusUI();
    }
  }

  function fieldHtml(name, label, opts = {}) {
    const req = opts.required ? `<span class="req">*</span>` : "";
    const type = opts.type || "text";
    let val = state.data[name] ?? opts.value ?? "";
    let shown = val;
    if (name === "lote") {
      const key = state.data.codLote || state.data.lote || val;
      const L = key && QB.Data?.findLote ? QB.Data.findLote(key) : null;
      if (L) {
        val = L.codLote || String(L.lote);
        shown = QB.Data.loteLabel(L);
      }
    }
    if (opts.readonly) {
      const shown = val || opts.placeholder || "Según lote";
      return `
        <div class="field field-locked" data-field="${name}">
          <label>${label}${req}</label>
          <div class="precise-trigger is-locked" id="trig-${name}" aria-readonly="true">
            <span class="${val ? "value" : "placeholder"}">${escapeHtml(shown)}</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
              <rect x="5" y="11" width="14" height="10" rx="2"/>
              <path d="M8 11V8a4 4 0 0 1 8 0v3"/>
            </svg>
          </div>
          <input type="hidden" name="${name}" id="field-${name}" value="${escapeAttr(val)}" ${opts.required ? "required" : ""} />
        </div>`;
    }
    if (opts.precise) {
      return `
        <div class="field" data-field="${name}">
          <label>${label}${req}</label>
          <button type="button" class="precise-trigger" data-precise="${name}" id="trig-${name}">
            <span class="${val ? "value" : "placeholder"}">${escapeHtml(shown || opts.placeholder || "Seleccionar...")}</span>
            ${ICONS.caret}
          </button>
          <input type="hidden" name="${name}" id="field-${name}" value="${escapeAttr(val)}" ${opts.required ? "required" : ""} />
          <span class="field-hint">Campo obligatorio</span>
        </div>`;
    }
    if (type === "date") {
      const hoy = todayISO();
      const shown = formatFechaDisplay_(hoy);
      return `
        <div class="field field-locked" data-field="${name}">
          <label>${label}${req}</label>
          <div class="precise-trigger date-trigger is-locked" id="trig-${name}" aria-readonly="true" title="Fecha del día (se actualiza sola)">
            <span class="value">${shown}</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="5" width="18" height="16" rx="2"/>
              <path d="M3 10h18M8 3v4M16 3v4"/>
            </svg>
          </div>
          <input type="hidden" name="${name}" id="field-${name}" value="${escapeAttr(hoy)}" ${opts.required ? "required" : ""} />
        </div>`;
    }
    if (type === "textarea") {
      const rows = opts.rows || (name.startsWith("accion_") ? 4 : 3);
      const hint = opts.required ? "Campo obligatorio" : "Opcional";
      return `
        <div class="field comment-field${opts.required ? "" : " is-optional"}" data-field="${name}">
          <label>${label}${req}</label>
          <textarea name="${name}" id="field-${name}" rows="${rows}"
            placeholder="${opts.placeholder || (opts.required ? "" : "Opcional...")}"
            ${opts.required ? "required" : ""}>${escapeHtml(val)}</textarea>
          <span class="field-hint">${hint}</span>
        </div>`;
    }
    if (name === "tamano_muestra" || opts.maxDigits) {
      const limit = opts.maxDigits || 3;
      val = String(val ?? "").replace(/\D/g, "").slice(0, limit);
    }
    return `
      <div class="field" data-field="${name}">
        <label>${label}${req}</label>
        <input type="${type}" name="${name}" id="field-${name}" value="${escapeAttr(val)}"
          ${opts.min != null ? `min="${opts.min}"` : ""}
          ${opts.max != null ? `max="${opts.max}"` : ""}
          ${opts.step != null ? `step="${opts.step}"` : ""}
          ${opts.maxlength != null ? `maxlength="${opts.maxlength}"` : ""}
          ${opts.maxDigits != null ? `data-max-digits="${opts.maxDigits}"` : ""}
          ${opts.inputmode ? `inputmode="${opts.inputmode}"` : ""}
          ${opts.pattern ? `pattern="${opts.pattern}"` : ""}
          ${opts.required ? "required" : ""}
          placeholder="${opts.placeholder || (type === "number" ? "00" : "")}" />
        <span class="field-hint">Campo obligatorio</span>
      </div>`;
  }

  function defectsHtml(type) {
    const defs = QB.DEFECTS[type] || [];
    return `
      <div class="section-card">
        <div class="section-head">
          <div class="section-title">Conteo de defectos</div>
          <p class="section-sub">Ingrese la cantidad encontrada en la muestra. La calificación usa los parámetros oficiales.</p>
        </div>
        <div class="defect-grid">
          ${defs
            .map((d) => {
              const raw = state.data[d.id];
              const hasVal = raw !== undefined && raw !== null && raw !== "";
              const v = hasVal ? raw : "";
              return `
              <div class="defect-item" data-defect-id="${d.id}">
                <label for="field-${d.id}">${d.label}</label>
                <input type="number" min="0" step="1" inputmode="numeric"
                  name="${d.id}" id="field-${d.id}" value="${escapeAttr(v)}"
                  placeholder="00" />
                <div class="defect-live" data-live="${d.id}" hidden>
                  <span class="defect-live-pct">—</span>
                  <span class="pill na">—</span>
                </div>
              </div>`;
            })
            .join("")}
        </div>
      </div>`;
  }

  function refreshDefectLiveRatings() {
    const root = $("#form-root");
    if (!root || !QB.Scoring) return;

    if (state.type === "calidad" || state.type === "descarte") {
      const sampleEl = root.querySelector('[name="tamano_muestra"]');
      const sample = Number(sampleEl?.value) || 0;
      const defs = QB.DEFECTS[state.type] || [];
      for (const d of defs) {
        const live = root.querySelector(`[data-live="${d.id}"]`);
        if (!live) continue;
        const input = root.querySelector(`[name="${d.id}"]`);
        const rawVal = input?.value;
        const hasInput = rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== "";
        if (!hasInput) {
          live.hidden = true;
          continue;
        }
        const count = Number(rawVal) || 0;
        const needsSample = !d.rateByCount && !d.noRate;
        if (needsSample && sample <= 0) {
          const pctEl = live.querySelector(".defect-live-pct");
          const pillEl = live.querySelector(".pill");
          if (pctEl) pctEl.textContent = `${count} u. · ingrese tamaño de muestra`;
          if (pillEl) {
            pillEl.hidden = true;
            pillEl.textContent = "";
          }
          live.hidden = false;
          continue;
        }
        if (!d.rateByCount && sample <= 0) {
          live.hidden = true;
          continue;
        }
        const dr = QB.Scoring.defectRating(count, sample, d);
        const pctEl = live.querySelector(".defect-live-pct");
        const pillEl = live.querySelector(".pill");
        if (pctEl) {
          if (d.rateByCount) pctEl.textContent = `${count} bayas`;
          else if (d.invert) pctEl.textContent = `${dr.countPct.toFixed(2)}% buena`;
          else pctEl.textContent = `${dr.countPct.toFixed(2)}%`;
        }
        if (pillEl) {
          if (d.noRate || !dr.cal) {
            pillEl.hidden = true;
            pillEl.textContent = "";
          } else {
            pillEl.hidden = false;
            pillEl.className = `pill ${QB.Scoring.pillClass(dr.cal)}`;
            pillEl.textContent = dr.cal;
          }
        }
        live.hidden = false;
      }
      return;
    }

    if (state.type === "caida" || state.type === "planta") {
      const live = root.querySelector('[data-live="promedio"]');
      if (!live) return;
      const plantasRaw = root.querySelector('[name="plantas_evaluadas"]')?.value;
      const hasPlantas = plantasRaw !== undefined && plantasRaw !== null && String(plantasRaw).trim() !== "";
      const plantas = Number(plantasRaw) || 0;
      if (!hasPlantas || plantas <= 0) {
        live.hidden = true;
        return;
      }
      let frutos = 0;
      let key = "promedio_planta";
      let hasFrutos = false;
      if (state.type === "caida") {
        const caidosRaw = root.querySelector('[name="frutos_caidos"]')?.value;
        const verdesRaw = root.querySelector('[name="frutos_caidos_verdes"]')?.value;
        hasFrutos =
          (caidosRaw !== undefined && caidosRaw !== null && String(caidosRaw).trim() !== "") ||
          (verdesRaw !== undefined && verdesRaw !== null && String(verdesRaw).trim() !== "");
        const caidos = Number(caidosRaw) || 0;
        const verdes = Number(verdesRaw) || 0;
        frutos = caidos + verdes;
        key = "promedio_caida";
      } else {
        const frutosRaw = root.querySelector('[name="frutos_planta"]')?.value;
        hasFrutos = frutosRaw !== undefined && frutosRaw !== null && String(frutosRaw).trim() !== "";
        frutos = Number(frutosRaw) || 0;
      }
      if (!hasFrutos) {
        live.hidden = true;
        return;
      }
      const promedio = QB.Scoring.round2(frutos / plantas);
      const cal = QB.Scoring.rate(promedio, key);
      const pctEl = live.querySelector(".defect-live-pct");
      const pillEl = live.querySelector(".pill");
      if (pctEl) pctEl.textContent = `${promedio.toFixed(2)} frutos/planta`;
      if (pillEl) {
        pillEl.className = `pill ${QB.Scoring.pillClass(cal)}`;
        pillEl.textContent = cal;
      }
      live.hidden = false;
    }

    if (state.type === "calibres") {
      const ranges = QB.CALIBRES || [];
      let total = 0;
      for (const r of ranges) {
        const n = Number(root.querySelector(`[name="${r.id}"]`)?.value);
        if (Number.isFinite(n) && n > 0) total += n;
      }
      const totalEl = root.querySelector("[data-cal-total]");
      if (totalEl) totalEl.textContent = `N° bayas totales: ${total}`;
      const peso = Number(root.querySelector('[name="peso_muestra"]')?.value);
      const pesoEl = root.querySelector("[data-peso-baya]");
      if (pesoEl) {
        const baya = total > 0 && Number.isFinite(peso) && peso > 0 ? peso / total : 0;
        pesoEl.textContent = total > 0 && peso > 0
          ? `Peso baya: ${baya.toFixed(4)}`
          : "Peso baya: —";
      }
    }
  }

  function renderForm() {
    const evalDef = QB.EVALS[state.type];
    const form = $("#form-root");
    syncFechaHoy();
    if (state.type === "biometria") bioLoad_();
    $("#form-title").textContent = evalDef.title;
    $("#form-desc").textContent = EVAL_CODES[state.type] || evalDef.desc;
    $("#screen-form").style.setProperty("--accent", accentColor(state.type));
    $("#progress-fill").style.width = "45%";
    updateStatusUI();

    let detalle = "";
    let defects = "";
    let comentario = "";
    let labSection = "";

    if (state.type === "calidad") {
      detalle = `
        ${fieldHtml("cosechador", "Cosechador", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("tamano_muestra", "Tamaño de muestra", {
          type: "number",
          min: 1,
          max: 999,
          maxlength: 3,
          maxDigits: 3,
          inputmode: "numeric",
          pattern: "[0-9]{1,3}",
          required: true,
          placeholder: "00",
        })}
      `;
      defects = defectsHtml("calidad");
      comentario = fieldHtml("comentario", "Comentario adicional", { type: "textarea", placeholder: "Opcional..." });
    } else if (state.type === "descarte") {
      detalle = `
        ${fieldHtml("tamano_muestra", "Tamaño de muestra", {
          type: "number",
          min: 1,
          max: 999,
          maxlength: 3,
          maxDigits: 3,
          inputmode: "numeric",
          pattern: "[0-9]{1,3}",
          required: true,
          placeholder: "00",
        })}
      `;
      defects = defectsHtml("descarte");
      comentario = fieldHtml("comentario", "Comentario", { type: "textarea", placeholder: "Opcional..." });
    } else if (state.type === "caida") {
      state.data.momento = "Después de cosecha";
      detalle = `
        ${fieldHtml("cosechador", "Cosechador", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("momento", "Evaluación", { readonly: true, required: true, placeholder: "Después de cosecha" })}
        <div class="caida-counts">
          ${fieldHtml("plantas_evaluadas", "Plantas evaluadas", { type: "number", min: 1, inputmode: "numeric", required: true, placeholder: "00" })}
          <div class="field-row">
            ${fieldHtml("frutos_caidos", "Cantidad de frutos caídos", { type: "number", min: 0, inputmode: "numeric", required: true, placeholder: "00" })}
            ${fieldHtml("frutos_caidos_verdes", "Cantidad de frutos caídos verdes", { type: "number", min: 0, inputmode: "numeric", placeholder: "00" })}
          </div>
          <div class="defect-live metric-live" data-live="promedio" hidden>
            <span class="defect-live-pct">—</span>
            <span class="pill na">—</span>
          </div>
        </div>
      `;
      comentario = fieldHtml("comentario", "Comentario", { type: "textarea", placeholder: "Opcional..." });
    } else if (state.type === "planta") {
      detalle = `
        ${fieldHtml("cosechador", "Cosechador", { precise: true, required: true, placeholder: "Seleccionar..." })}
        <div class="field-row">
          ${fieldHtml("plantas_evaluadas", "Plantas evaluadas", { type: "number", min: 1, inputmode: "numeric", required: true })}
          ${fieldHtml("frutos_planta", "N° de frutos en planta", { type: "number", min: 0, inputmode: "numeric", required: true })}
        </div>
        <div class="defect-live metric-live" data-live="promedio" hidden>
          <span class="defect-live-pct">—</span>
          <span class="pill na">—</span>
        </div>
      `;
      comentario = fieldHtml("comentario", "Comentar", { type: "textarea", placeholder: "Opcional..." });
    } else if (state.type === "bpa") {
      detalle = `
        ${fieldHtml("cosechador", "Cosechador", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("area", "Área", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("descripcion_incidencia", "Descripción de incidencia", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("accion_correctiva", "Acción correctiva", { type: "textarea", placeholder: "Opcional..." })}
        ${fieldHtml("accion_preventiva", "Acción preventiva", { type: "textarea", placeholder: "Opcional..." })}
      `;
    } else if (state.type === "inocuidad") {
      detalle = `
        ${fieldHtml("zona", "Zona", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("verificacion", "Verificación", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("estado", "Estado", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("accion_correctiva", "Acción correctiva", { type: "textarea", placeholder: "Opcional..." })}
        ${fieldHtml("accion_preventiva", "Acción preventiva", { type: "textarea", placeholder: "Opcional..." })}
      `;
    } else if (state.type === "incidencias") {
      detalle = `
        ${fieldHtml("area", "Área", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("implicacion", "Implicación", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("contexto", "Contexto", { type: "textarea", placeholder: "Opcional..." })}
        ${fieldHtml("accion_correctiva", "Acción correctiva", { type: "textarea", placeholder: "Opcional..." })}
        ${fieldHtml("accion_preventiva", "Acción preventiva", { type: "textarea", placeholder: "Opcional..." })}
      `;
    } else if (state.type === "calibres") {
      const ranges = QB.CALIBRES || [];
      detalle = `
        <div class="defect-grid calibres-counts">
          ${ranges
            .map((r) => {
              const raw = state.data[r.id];
              const hasVal = raw !== undefined && raw !== null && raw !== "";
              const v = hasVal ? raw : "";
              return `
              <div class="defect-item">
                <label for="field-${r.id}">${escapeHtml(r.label)}</label>
                <input type="number" min="0" step="1" inputmode="numeric"
                  name="${r.id}" id="field-${r.id}" value="${escapeAttr(v)}"
                  placeholder="00" />
              </div>`;
            })
            .join("")}
        </div>
        <div class="calibres-summary">
          <div class="defect-live metric-live" data-live="calibres">
            <span class="defect-live-pct" data-cal-total>N° bayas totales: 0</span>
          </div>
          ${fieldHtml("peso_muestra", "Peso de muestra", { type: "number", min: 0, step: "0.01", inputmode: "decimal", required: true, placeholder: "0.00" })}
          <div class="defect-live metric-live" data-live="peso-baya">
            <span class="defect-live-pct" data-peso-baya>Peso baya: —</span>
          </div>
        </div>
      `;
      const firmas = [];
      for (let i = 1; i <= 10; i++) {
        firmas.push(
          fieldHtml(`firmeza_${i}`, `Firmeza ${i}`, {
            type: "number",
            min: 0,
            step: "0.01",
            inputmode: "decimal",
            placeholder: "0.00",
          })
        );
      }
      labSection = `
        <div class="section-card">
          <div class="section-head">
            <div class="section-title">Firmeza, Brix y acidez</div>
            <p class="section-sub">Mediciones de la muestra.</p>
          </div>
          <div class="calibres-lab">
            ${firmas.join("")}
            ${fieldHtml("brix", "Brix", { type: "number", min: 0, step: "0.01", inputmode: "decimal", placeholder: "0.00" })}
            ${fieldHtml("acidez", "Acidez", { type: "number", min: 0, step: "0.01", inputmode: "decimal", placeholder: "0.00" })}
          </div>
        </div>
      `;
    } else if (state.type === "campo") {
      const criterios = QB.CAMPO_CRITERIOS || [];
      detalle = `
        <div class="campo-check-list">
          ${criterios
            .map((c, i) => {
              const val = String(state.data[c.id] || "");
              const showExtra = val === "No cumple";
              return `
              <div class="campo-check" data-campo-id="${escapeAttr(c.id)}">
                <div class="campo-check-top">
                  <span class="campo-check-n">${i + 1}</span>
                  <p class="campo-check-label">${escapeHtml(c.label)}</p>
                </div>
                <input type="hidden" name="${escapeAttr(c.id)}" id="field-${escapeAttr(c.id)}" value="${escapeAttr(val)}" />
                <div class="campo-check-actions" role="group" aria-label="${escapeAttr(c.short)}">
                  <button type="button" class="campo-check-btn ok${val === "Cumple" ? " is-on" : ""}" data-val="Cumple">Cumple</button>
                  <button type="button" class="campo-check-btn bad${val === "No cumple" ? " is-on" : ""}" data-val="No cumple">No cumple</button>
                </div>
                <div class="campo-check-extra"${showExtra ? "" : " hidden"}>
                  ${fieldHtml(`${c.id}_obs`, "Observaciones", { type: "textarea", placeholder: "Opcional..." })}
                  ${fieldHtml(`${c.id}_ac`, "Acción correctiva", { type: "textarea", placeholder: "Opcional..." })}
                </div>
              </div>`;
            })
            .join("")}
        </div>
      `;
    } else if (state.type === "biometria") {
      const medida = (m) => {
        const html = fieldHtml(m.id, m.label, {
          type: "number",
          min: 0,
          step: m.entero ? "1" : "0.01",
          inputmode: m.entero ? "numeric" : "decimal",
          placeholder: m.entero ? "00" : "0.00",
        });
        // Tallos y altura van juntos, con el título del color de los grupos
        if (m.grupo) return html;
        const solo = m.id === "tallos_viveros" ? " bio-row-start" : "";
        return html.replace('class="field"', `class="field bio-field-title${solo}"`);
      };
      detalle = `
        <div class="lote-block">
          ${fieldHtml("lote", "Lote", { precise: true, required: true, placeholder: "Seleccionar lote..." })}
          <div class="field-row field-row-auto">
            ${fieldHtml("modulo", "Módulo", { readonly: true, required: true, placeholder: "Según lote" })}
            ${fieldHtml("turno", "Turno", { readonly: true, required: true, placeholder: "Según lote" })}
          </div>
        </div>
        ${fieldHtml("variedad", "Variedad", { precise: true, required: true, placeholder: "Elegir..." })}
        ${bioNavHtml_()}
        ${fieldHtml("flujo", "Flujo", { precise: true, required: true, placeholder: "Seleccionar..." })}
        <div class="calibres-lab">
          ${(QB.BIOMETRIA_MEDICIONES || [])
            .map((m, i, all) =>
              (m.grupo && m.grupo !== all[i - 1]?.grupo
                ? `<div class="bio-med-title">${escapeHtml(m.grupo)}</div>`
                : "") + medida(m)
            )
            .join("")}
        </div>
      `;
      labSection = `
        <div class="section-card">
          <div class="section-head">
            <div class="section-title">Comentarios de la muestra</div>
            <p class="section-sub">Opcional.</p>
          </div>
          ${fieldHtml("comentario", "Comentarios", { type: "textarea", placeholder: "Opcional..." })}
          ${fieldHtml("observacion", "Observación", { type: "textarea", placeholder: "Opcional..." })}
          ${fieldHtml("accion_correctiva", "Acción correctiva", { type: "textarea", placeholder: "Opcional..." })}
          <button type="button" class="bio-del" data-bio="del">Quitar esta muestra</button>
        </div>
      `;
    }

    const checklist = isChecklistType_(state.type);
    const generales = checklist
      ? state.type === "bpa"
        ? `
        ${fieldHtml("fecha", "Fecha", { type: "date", required: true })}
        ${fieldHtml("evaluador", "Evaluador", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("supervisor", "Supervisor", { precise: true, required: true, placeholder: "Seleccionar..." })}
      `
        : usesIdentificacion_(state.type)
          ? `
        ${fieldHtml("fecha", "Fecha", { type: "date", required: true })}
        ${fieldHtml("evaluador", "Evaluador", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("identificacion", "Identificación", { type: "text", required: true, placeholder: "Escribir...", autocomplete: "off" })}
      `
          : ""
      : state.type === "biometria"
        ? `
        ${fieldHtml("fecha", "Fecha", { type: "date", required: true })}
        ${fieldHtml("evaluador", "Evaluador", { precise: true, required: true, placeholder: "Seleccionar..." })}
      `
      : state.type === "calibres" || state.type === "campo"
        ? `
        ${fieldHtml("fecha", "Fecha", { type: "date", required: true })}
        ${fieldHtml("evaluador", "Evaluador", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("variedad", "Variedad", { precise: true, required: true, placeholder: "Elegir..." })}
        <div class="lote-block">
          ${fieldHtml("lote", "Lote", { precise: true, required: true, placeholder: "Seleccionar lote..." })}
          <div class="field-row field-row-auto">
            ${fieldHtml("modulo", "Módulo", { readonly: true, required: true, placeholder: "Según lote" })}
            ${fieldHtml("turno", "Turno", { readonly: true, required: true, placeholder: "Según lote" })}
          </div>
        </div>
      `
      : `
        ${fieldHtml("fecha", "Fecha", { type: "date", required: true })}
        ${fieldHtml("evaluador", "Evaluador", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("supervisor", "Supervisor", { precise: true, required: true, placeholder: "Seleccionar..." })}
        ${fieldHtml("variedad", "Variedad", { precise: true, required: true, placeholder: "Elegir..." })}
        <div class="lote-block">
          ${fieldHtml("lote", "Lote", { precise: true, required: true, placeholder: "Seleccionar lote..." })}
          <div class="field-row field-row-auto">
            ${fieldHtml("modulo", "Módulo", { readonly: true, required: true, placeholder: "Según lote" })}
            ${fieldHtml("turno", "Turno", { readonly: true, required: true, placeholder: "Según lote" })}
          </div>
        </div>
      `;

    form.innerHTML = `
      <div class="section-card">
        <div class="section-head">
          <div class="section-title">Datos generales</div>
          <p class="section-sub">${checklist ? "Datos de la cartilla." : "Información base de la evaluación."}</p>
        </div>
        ${generales}
      </div>
      <div class="section-card">
        <div class="section-head">
          <div class="section-title">${state.type === "campo" ? "Criterios de verificación" : state.type === "biometria" ? "Ubicación · Lote" : "Detalle"}</div>
          <p class="section-sub">${state.type === "campo" ? "Marque Cumple o No cumple en cada requisito." : state.type === "biometria" ? "Cambie de lote según su ruta y agregue muestras." : "Complete los datos del protocolo."}</p>
        </div>
        ${detalle}
      </div>
      ${labSection}
      ${defects}
      ${
        comentario
          ? `<div class="section-card compact">
        <div class="section-head">
          <div class="section-title">Comentario</div>
          <p class="section-sub">Opcional — observaciones de campo.</p>
        </div>
        ${comentario}
      </div>`
          : ""
      }
    `;

    bindPreciseFields();
    // Fecha del día: bloqueada (siempre hoy)
    bindLiveValidation();
    bindCampoChecks_();
    bindBio_();
    if (state.type === "biometria") bioRestoreVariedad_();
  }

  /** Al pintar, el lote vuelve a poner su variedad de catálogo: respetar la de la muestra */
  function bioRestoreVariedad_() {
    const v = bioCurrent_().variedad;
    if (!v) return;
    const hidden = $("#field-variedad");
    const span = $("#trig-variedad")?.querySelector(".value, .placeholder");
    if (hidden) hidden.value = v;
    if (span) {
      span.className = "value";
      span.textContent = v;
    }
    state.data.variedad = v;
  }

  function bindCampoChecks_() {
    const root = $("#form-root");
    if (!root || state.type !== "campo") return;
    if (!root.dataset.qbCampoBound) {
      root.dataset.qbCampoBound = "1";
      root.addEventListener("click", (ev) => {
        const btn = ev.target?.closest?.(".campo-check-btn");
        if (!btn || !root.contains(btn)) return;
        const card = btn.closest(".campo-check");
        if (!card) return;
        const id = card.getAttribute("data-campo-id");
        const val = btn.getAttribute("data-val") || "";
        const hidden = card.querySelector(`#field-${id}`) || card.querySelector(`input[name="${id}"]`);
        if (hidden) {
          hidden.value = val;
          hidden.dispatchEvent(new Event("change", { bubbles: true }));
        }
        card.querySelectorAll(".campo-check-btn").forEach((b) => b.classList.toggle("is-on", b === btn));
        const extra = card.querySelector(".campo-check-extra");
        if (extra) extra.hidden = val !== "No cumple";
        card.classList.remove("error");
        if (state.data) state.data[id] = val;
      });
    }
  }

  function accentColor(type) {
    return (
      {
        calidad: "var(--qb-red)",
        descarte: "var(--qb-green)",
        caida: "var(--qb-orange)",
        planta: "var(--qb-lime)",
        bpa: "#2F6B8A",
        inocuidad: "#6B4C9A",
        incidencias: "#B45309",
        calibres: "#1565C0",
        campo: "#0F766E",
        biometria: "#9D2A6B",
      }[type] || "var(--qb-green)"
    );
  }

  function setLockedField(name, value, { silent = false } = {}) {
    const hidden = $(`#field-${name}`);
    const trig = $(`#trig-${name}`);
    if (hidden) {
      hidden.value = value || "";
      if (!silent) hidden.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (trig) {
      const span = trig.querySelector(".value, .placeholder");
      if (!span) return;
      if (value) {
        span.className = "value";
        span.textContent = value;
      } else {
        span.className = "placeholder";
        span.textContent = "Según lote";
      }
    }
  }

  /** Resuelve cualquier input de lote → entrada de catálogo (nunca dejar módulo vacío si existe) */
  function resolveLoteEntry_(opt) {
    if (!QB.Data?.findLote) return (opt && opt.raw) || null;
    const keys = [
      opt?.raw?.codLote,
      opt?.raw?.lote,
      opt?.id,
      opt?.codLote,
      opt?.lote,
      opt?.label,
      typeof opt === "string" || typeof opt === "number" ? opt : null,
    ];
    for (const k of keys) {
      if (k == null || k === "") continue;
      const hit = QB.Data.findLote(k);
      if (hit) return hit;
    }
    return (opt && opt.raw) || null;
  }

  function syncLoteTrigger_(lote) {
    const loteHidden = $("#field-lote");
    const loteTrig = $("#trig-lote");
    if (loteHidden && lote) {
      loteHidden.value = String(lote.codLote || lote.lote || "");
    }
    if (loteTrig && lote && QB.Data?.loteLabel) {
      const span = loteTrig.querySelector(".value, .placeholder");
      if (span) {
        span.className = "value";
        span.textContent = QB.Data.loteLabel(lote);
      }
    }
  }

  function applyLote(opt) {
    const lote = resolveLoteEntry_(opt);
    if (!lote) {
      // Solo limpiar si no hay valor de lote en el hidden (evita borrar en carrera de carga)
      const cur = $("#field-lote")?.value;
      if (!cur) {
        setLockedField("modulo", "", { silent: true });
        setLockedField("turno", "", { silent: true });
      }
      refreshFieldError("modulo");
      refreshFieldError("turno");
      refreshFieldError("lote");
      return false;
    }
    const mod = lote.modulo || "";
    const tur = lote.turno != null && lote.turno !== "" ? String(lote.turno) : "";
    setLockedField("modulo", mod, { silent: true });
    setLockedField("turno", tur, { silent: true });
    syncLoteTrigger_(lote);
    if (state.data) {
      state.data.modulo = mod;
      state.data.turno = tur;
      state.data.lote = String(lote.lote);
      state.data.etapa = lote.etapa || "";
      state.data.codLote = lote.codLote || "";
      if (lote.variedad) {
        const varId = QB.Data.mapVariedad(lote.variedad);
        if (varId) state.data.variedad = varId;
      }
    }
    const varId = QB.Data.mapVariedad(lote.variedad);
    if (varId) {
      const vHidden = $("#field-variedad");
      const vTrig = $("#trig-variedad");
      if (vHidden) vHidden.value = varId;
      if (vTrig) {
        const span = vTrig.querySelector(".value, .placeholder");
        if (span) {
          span.className = "value";
          span.textContent = varId;
        }
      }
    }
    refreshFieldError("modulo");
    refreshFieldError("turno");
    refreshFieldError("lote");
    refreshFieldError("variedad");
    return true;
  }

  function personStore(opt) {
    const dni = opt.dni || opt.id;
    const short = opt.nombreCorto || (QB.Data && QB.Data.shortName(opt.nombre || opt.label)) || opt.label || "";
    if (/^\d+$/.test(String(dni))) return QB.Data.personLabel(dni, opt.nombre || short);
    return QB.Data.formatStoredPerson(String(opt.id || short));
  }

  function personResolve(val) {
    if (!val) return null;
    const shown = QB.Data ? QB.Data.formatStoredPerson(val) : val;
    const m = String(val).match(/^(\d+)\s*[—\-]\s*(.+)$/);
    if (m) return { id: m[1], label: shown, meta: `DNI ${m[1]}` };
    return { id: val, label: shown };
  }

  function personDisplay(val) {
    if (val == null || val === "") return "";
    const shown = QB.Data ? QB.Data.formatStoredPerson(val) : String(val);
    return shown || String(val).trim();
  }

  /** Lee persona del hidden, del trigger visible o del state (evita meta vacío) */
  function readPersonField_(name) {
    const hidden = $(`#field-${name}`);
    let v = hidden && hidden.value != null ? String(hidden.value).trim() : "";
    if (!v) {
      const trig = $(`#trig-${name}`);
      const span = trig?.querySelector(".value");
      if (span) v = String(span.textContent || "").trim();
    }
    if (!v && state.data && state.data[name]) {
      v = String(state.data[name]).trim();
    }
    return v;
  }

  function buildCustomPerson(dni, nombre) {
    const d = String(dni || "").replace(/\D/g, "").trim();
    const n = String(nombre || "").trim();
    const short = QB.Data ? QB.Data.shortName(n) : n;
    return {
      id: QB.Data ? QB.Data.personLabel(d, n) : `${d} — ${short}`,
      label: n,
      meta: "Local · emergencia",
      dni: d,
      nombre: n,
      nombreCorto: short,
      local: true,
    };
  }

  function mergeOpts(...lists) {
    const seen = new Set();
    const out = [];
    lists.flat().forEach((o) => {
      if (!o) return;
      const k = String(o.id || o.label || "").toLowerCase();
      if (!k || seen.has(k)) return;
      seen.add(k);
      out.push(o);
    });
    return out;
  }

  function filterCatalog(list, q) {
    const s = String(q || "").trim().toLowerCase();
    if (!s) return list || [];
    return (list || []).filter(
      (o) =>
        String(o.label || "").toLowerCase().includes(s) ||
        String(o.id || "").toLowerCase().includes(s) ||
        String(o.meta || "").toLowerCase().includes(s)
    );
  }

  function bindPreciseFields() {
    const binds = {
      lote: {
        title: "Elegir lote",
        searchPlaceholder: "Buscar lote / etapa / módulo…",
        placeholder: "Seleccionar lote...",
        dynamic: true,
        inputmode: "numeric",
        minQuery: 0,
        minHint: "Sin lotes cargados",
        allowCustom: "text",
        customKind: "lote",
        // Solo permitir “Agregar” si NO existe en catálogo
        canAddCustom: (q) => !(QB.Data && QB.Data.findLote(q)),
        resolveCustomText: (q) => {
          const l = QB.Data && QB.Data.findLote(q);
          if (!l) return null;
          return {
            id: String(l.codLote || l.lote),
            label: QB.Data.loteLabel(l),
            meta: `${l.modulo || "—"} · Turno ${l.turno ?? "—"}`,
            raw: l,
          };
        },
        getOptions: (q) => {
          const catalog = QB.Data ? QB.Data.loteOptions(q) : [];
          // Customs solo si no están en catálogo; catálogo siempre primero
          const custom = (QB.API?.customValueOptions?.("lote", q) || []).filter(
            (o) => !(QB.Data && QB.Data.findLote(o.id || o.label))
          );
          return mergeOpts(catalog, custom);
        },
        storeValue: (opt) => {
          const L = resolveLoteEntry_(opt);
          return String(L?.codLote || opt?.raw?.codLote || opt?.id || "");
        },
        resolveOption: (val) => {
          const l = QB.Data && QB.Data.findLote(val);
          if (!l) return val ? { id: val, label: `Lote ${val}` } : null;
          return {
            id: String(l.codLote || l.lote),
            label: QB.Data.loteLabel(l),
            meta: `${l.modulo || "—"} · Turno ${l.turno ?? "—"}`,
            raw: l,
          };
        },
        formatValue: (_opt, val) => {
          const l = QB.Data && QB.Data.findLote(val);
          return l ? QB.Data.loteLabel(l) : val;
        },
        onChange: (opt) => {
          applyLote(opt);
          if (state.type !== "biometria") return;
          const L = resolveLoteEntry_(opt);
          const cod = String(L?.codLote || opt?.raw?.codLote || opt?.id || "");
          setTimeout(() => bioSwitchLote_(cod), 0);
        },
      },
      variedad: {
        title: "Elegir variedad",
        searchPlaceholder: "Buscar variedad...",
        dynamic: true,
        allowCustom: "text",
        customKind: "variedad",
        getOptions: (q) =>
          mergeOpts(
            QB.API?.customValueOptions?.("variedad", q) || [],
            filterCatalog(QB.CATALOG.variedades, q)
          ),
      },
      area: {
        title: "Elegir área",
        searchPlaceholder: "Buscar área...",
        dynamic: true,
        getOptions: (q) => {
          const list =
            state.type === "bpa"
              ? QB.CHECKLISTS?.bpa?.areas || []
              : state.type === "incidencias"
                ? QB.CHECKLISTS?.incidencias?.areas || []
                : [];
          return filterCatalog(list, q);
        },
      },
      descripcion_incidencia: {
        title: "Descripción de incidencia",
        searchPlaceholder: "Buscar incidencia...",
        dynamic: true,
        getOptions: (q) => filterCatalog(QB.CHECKLISTS?.bpa?.incidencias || [], q),
      },
      zona: {
        title: "Elegir zona",
        searchPlaceholder: "Buscar zona...",
        dynamic: true,
        getOptions: (q) => filterCatalog(QB.CHECKLISTS?.inocuidad?.zonas || [], q),
      },
      verificacion: {
        title: "Elegir verificación",
        searchPlaceholder: "Buscar...",
        dynamic: true,
        getOptions: (q) => filterCatalog(QB.CHECKLISTS?.inocuidad?.verificaciones || [], q),
      },
      estado: {
        title: "Elegir estado",
        searchPlaceholder: "Buscar...",
        dynamic: true,
        getOptions: (q) => filterCatalog(QB.CHECKLISTS?.inocuidad?.estados || [], q),
      },
      flujo: {
        title: "Elegir flujo",
        searchPlaceholder: "Buscar...",
        dynamic: true,
        getOptions: (q) =>
          filterCatalog((QB.BIOMETRIA_FLUJOS || []).map((f) => ({ id: f, label: f })), q),
      },
      implicacion: {
        title: "Elegir implicación",
        searchPlaceholder: "Buscar...",
        dynamic: true,
        getOptions: (q) => filterCatalog(QB.CHECKLISTS?.incidencias?.implicaciones || [], q),
      },
      evaluador: {
        title: "Elegir evaluador",
        searchPlaceholder: "Buscar nombre o código…",
        placeholder: "Seleccionar...",
        dynamic: true,
        minQuery: 0,
        allowCustom: "person",
        customKind: "evaluador",
        buildCustomPerson,
        getOptions: (q) => {
          if (!QB.Data) return [];
          const list = QB.Data.evaluadorOptions(q) || [];
          return list;
        },
        storeValue: personStore,
        resolveOption: personResolve,
        formatValue: (_opt, val) => personDisplay(val),
      },
      supervisor: {
        title: "Elegir supervisor",
        searchPlaceholder: "Buscar DNI o nombre…",
        placeholder: "Seleccionar...",
        dynamic: true,
        minQuery: 0,
        minHint: "Sin supervisores cargados",
        allowCustom: "person",
        customKind: "supervisor",
        buildCustomPerson,
        getOptions: (q) =>
          mergeOpts(
            QB.API?.customPeopleOptions?.("supervisor", q) || [],
            QB.Data ? QB.Data.searchSupervisores(q) : []
          ),
        storeValue: personStore,
        resolveOption: personResolve,
        formatValue: (_opt, val) => personDisplay(val),
      },
      cosechador: {
        title: "Elegir cosechador",
        searchPlaceholder: "Buscar DNI o nombre…",
        placeholder: "Seleccionar...",
        dynamic: true,
        minQuery: 0,
        minHint: "Sin cosechadores cargados",
        listColumns: false,
        allowCustom: "person",
        customKind: "cosechador",
        buildCustomPerson,
        getOptions: (q) =>
          mergeOpts(
            QB.API?.customPeopleOptions?.("cosechador", q) || [],
            QB.Data ? QB.Data.searchTrabajadores(q) : []
          ),
        storeValue: personStore,
        resolveOption: personResolve,
        formatValue: (_opt, val) => personDisplay(val),
      },
    };

    Object.entries(binds).forEach(([name, cfg]) => {
      const trig = $(`#trig-${name}`);
      const hidden = $(`#field-${name}`);
      if (!trig || !hidden || trig.classList.contains("is-locked")) return;
      QB.PreciseSelect.bind(trig, hidden, cfg);
    });

    if (state.data.codLote || state.data.lote) applyLote({ id: state.data.codLote || state.data.lote });
  }

  function readForm() {
    const data = {};
    $$("#form-root [name]").forEach((el) => {
      if (el.type === "number") {
        data[el.name] = el.value === "" ? "" : Number(el.value);
      } else if (el.name === "identificacion") {
        data[el.name] = String(el.value || "");
      } else {
        data[el.name] = el.value.trim();
      }
    });
    // Personas: no perder valor si el hidden quedó vacío pero el trigger/state sí lo tiene
    ["evaluador", "supervisor", "cosechador"].forEach((name) => {
      const v = readPersonField_(name);
      if (v) data[name] = v;
    });
    // Lote en formulario guarda codLote único → expandir a lote/módulo/turno/etapa
    if (data.lote && QB.Data?.findLote) {
      const L = QB.Data.findLote(data.lote);
      if (L) {
        data.codLote = L.codLote || data.lote;
        data.lote = String(L.lote);
        data.modulo = L.modulo || data.modulo || "";
        data.turno = L.turno != null && L.turno !== "" ? String(L.turno) : data.turno || "";
        data.etapa = L.etapa || "";
      }
    }
    if (state.type === "caida") data.momento = "Después de cosecha";
    if (!usesIdentificacion_(state.type)) delete data.identificacion;
    return data;
  }

  function requiredNames() {
    if (state.type === "bpa") {
      return [
        "fecha",
        "evaluador",
        "supervisor",
        "cosechador",
        "area",
        "descripcion_incidencia",
      ];
    }
    if (state.type === "inocuidad") {
      return [
        "fecha",
        "evaluador",
        "identificacion",
        "zona",
        "verificacion",
        "estado",
      ];
    }
    if (state.type === "incidencias") {
      return [
        "fecha",
        "evaluador",
        "identificacion",
        "area",
        "implicacion",
      ];
    }
    if (state.type === "calibres") {
      return ["fecha", "evaluador", "variedad", "lote", "modulo", "turno", "peso_muestra"];
    }
    if (state.type === "campo") {
      const base = ["fecha", "evaluador", "variedad", "lote", "modulo", "turno"];
      return base.concat((QB.CAMPO_CRITERIOS || []).map((c) => c.id));
    }
    if (state.type === "biometria") {
      return ["fecha", "evaluador", "variedad", "lote", "flujo"];
    }
    const required = ["fecha", "evaluador", "supervisor", "variedad", "lote", "modulo", "turno"];
    if (state.type === "calidad") required.push("cosechador", "tamano_muestra");
    else if (state.type === "descarte") required.push("tamano_muestra");
    else if (state.type === "caida") required.push("cosechador", "momento", "plantas_evaluadas", "frutos_caidos");
    else if (state.type === "planta") required.push("cosechador", "plantas_evaluadas", "frutos_planta");
    return required;
  }

  /** Defectos nunca son obligatorios */
  function isDefectField(name) {
    const defs = QB.DEFECTS[state.type] || [];
    return defs.some((d) => d.id === name);
  }

  function applyLoteMetaToData(data) {
    if ((data.codLote || data.lote) && QB.Data?.loteMeta) {
      const meta = QB.Data.loteMeta(data.codLote || data.lote);
      if (meta.modulo) data.modulo = meta.modulo;
      if (meta.turno) data.turno = meta.turno;
      if (meta.lote) data.lote = meta.lote;
      if (meta.etapa) data.etapa = meta.etapa;
      if (meta.codLote) data.codLote = meta.codLote;
    }
    return data;
  }

  function isEmptyRequired(name, val) {
    const empty = val === "" || val == null || (typeof val === "number" && Number.isNaN(val));
    const zeroBad =
      (name === "tamano_muestra" || name === "plantas_evaluadas" || name === "peso_muestra") &&
      Number(val) <= 0;
    return empty || zeroBad;
  }

  function refreshFieldError(name) {
    if (isDefectField(name)) return;
    const field = $(`#form-root [data-field="${name}"]`);
    if (!field) return;
    if (!requiredNames().includes(name)) {
      field.classList.remove("error");
      return;
    }
    // Leer todo el formulario solo cuando el campo es obligatorio
    const data = readForm();
    if (isEmptyRequired(name, data[name])) field.classList.add("error");
    else field.classList.remove("error");
  }

  function clampDigitsInput_(el) {
    if (!el || el.tagName !== "INPUT") return;
    if (el.name === "identificacion") return;
    const maxDigits = Number(el.dataset.maxDigits || 0);
    if (!maxDigits && el.name !== "tamano_muestra") return;
    const limit = maxDigits || 3;
    const digits = String(el.value || "").replace(/\D/g, "").slice(0, limit);
    if (el.value !== digits) el.value = digits;
  }

  function autoGrowTextarea_(el) {
    if (!el || el.tagName !== "TEXTAREA") return;
    // El navegador ya ajusta el alto solo (field-sizing): medir a mano provoca saltos
    if (window.CSS?.supports?.("field-sizing", "content") && el.closest(".field")) return;
    const cs = window.getComputedStyle(el);
    const maxH = parseFloat(cs.maxHeight);
    el.style.height = "auto";
    const next = el.scrollHeight;
    if (Number.isFinite(maxH) && maxH > 0 && next > maxH) {
      el.style.height = `${maxH}px`;
      el.style.overflowY = "auto";
    } else {
      el.style.height = `${next}px`;
      el.style.overflowY = "hidden";
    }
  }

  function syncTextareasHeight_() {
    $$("#form-root textarea").forEach(autoGrowTextarea_);
  }

  function onFormLiveUpdate_(e) {
    const el = e.target;
    if (!el || !el.name) return;
    if (el.tagName === "TEXTAREA") autoGrowTextarea_(el);
    clampDigitsInput_(el);
    if (el.name === "lote") {
      // Red de seguridad: rellena módulo/turno desde catálogo aunque el select no traiga raw
      applyLote({ id: el.value });
    }
    refreshFieldError(el.name);
    if (el.name === "lote") {
      refreshFieldError("modulo");
      refreshFieldError("turno");
    }
    refreshDefectLiveRatings();
    // Al teclear, guardar el borrador en la pausa; al salir del campo ("change"), al instante
    clearTimeout(draftTimer_);
    if (e.type === "input") draftTimer_ = setTimeout(saveDraft_, 250);
    else saveDraft_();
  }
  let draftTimer_ = 0;

  function bindLiveValidation() {
    const root = $("#form-root");
    if (!root) return;
    // #form-root persiste: no re-registrar listeners en cada renderForm
    if (!root.dataset.qbLiveBound) {
      root.dataset.qbLiveBound = "1";
      root.addEventListener("input", onFormLiveUpdate_);
      root.addEventListener("change", onFormLiveUpdate_);
    }
    refreshDefectLiveRatings();
    syncTextareasHeight_();
  }

  function validate(data, { feedback: showFeedback = true, markFields = true } = {}) {
    const d = data ? { ...data } : readForm();
    let ok = true;
    const required = requiredNames();

    if (markFields && $("#form-root")) {
      $$("#form-root .field").forEach((f) => f.classList.remove("error"));
      $$("#form-root .campo-check").forEach((f) => f.classList.remove("error"));
      for (const name of required) {
        if (isEmptyRequired(name, d[name])) {
          ok = false;
          const field = $(`#form-root [data-field="${name}"]`);
          if (field) field.classList.add("error");
          const card = $(`#form-root .campo-check[data-campo-id="${name}"]`);
          if (card) card.classList.add("error");
        }
      }
    } else {
      for (const name of required) {
        if (isEmptyRequired(name, d[name])) ok = false;
      }
    }

    // Solo toast (no modal encima): evita “cerrar dos veces” y falsa sensación de doble toque
    if (!ok && showFeedback) {
      toast("Completa los campos obligatorios", "error");
    }
    return ok ? applyLoteMetaToData(d) : null;
  }

  let resumenBusy_ = false;
  function goResumen() {
    if (resumenBusy_ || state.saving) return;
    if (state.type === "biometria") return bioResumen_();
    resumenBusy_ = true;
    try {
      syncFechaHoy();
      // Última pasada: si hay lote, forzar módulo/turno desde catálogo antes de validar
      if (!isChecklistType_(state.type)) {
        const loteVal = $("#field-lote")?.value || state.data?.codLote || state.data?.lote;
        if (loteVal) applyLote({ id: loteVal });
      }
      const data = validate(readForm(), { feedback: true, markFields: true });
      if (!data) return;
      data.fecha = todayISO();
      state.data = data;
      state.score = QB.Scoring.compute(state.type, data);
      if (!state.clientId) state.clientId = QB.API.newClientId();
      state.saving = false;
      $("#progress-fill").style.width = "100%";
      renderResumen();
      showScreen("resumen");
      saveDraft_();
    } finally {
      resumenBusy_ = false;
    }
  }

  function renderResumen() {
    if (state.type === "biometria") return bioRenderResumen_();
    const evalDef = QB.EVALS[state.type];
    const s = state.score;
    const d = state.data;

    $("#resumen-title").textContent = evalDef.title;
    $("#resumen-sub").textContent = "Resumen · Exportable campo";
    updateStatusUI();

    const metaRows = [
      d.evaluador ? ["Evaluador", personDisplay(d.evaluador)] : null,
      usesIdentificacion_(state.type) && d.identificacion
        ? ["Identificación", d.identificacion]
        : null,
      d.supervisor ? ["Supervisor", personDisplay(d.supervisor)] : null,
      d.cosechador ? ["Cosechador", personDisplay(d.cosechador)] : null,
      ["Fecha y hora", nowStamp()],
      d.variedad ? ["Variedad", d.variedad] : null,
      (d.lote || d.modulo || d.turno)
        ? [
            "Lote · Módulo · Turno",
            [
              QB.Data?.loteShortLabel?.(QB.Data.findLote(d.codLote || d.lote)) ||
                (d.lote != null && d.lote !== "" ? `Lote ${d.lote}` : null),
              d.modulo,
              d.turno != null && d.turno !== "" ? `T${d.turno}` : null,
            ]
              .filter((x) => x != null && x !== "")
              .join(" · "),
          ]
        : null,
      d.momento ? ["Momento", d.momento] : null,
      d.tamano_muestra != null && d.tamano_muestra !== ""
        ? ["Tamaño muestra", d.tamano_muestra]
        : null,
      d.area ? ["Área", d.area] : null,
      d.descripcion_incidencia ? ["Incidencia", d.descripcion_incidencia] : null,
      d.zona ? ["Zona", d.zona] : null,
      d.verificacion ? ["Verificación", d.verificacion] : null,
      d.estado ? ["Estado", d.estado] : null,
      d.implicacion ? ["Implicación", d.implicacion] : null,
    ].filter(Boolean);

    $("#resumen-meta").innerHTML = metaRows
      .map(
        ([k, v]) => `
      <div class="meta-row"><span class="k">${k}</span><span class="v">${escapeHtml(v)}</span></div>`
      )
      .join("");

    // Textos largos (textarea): bloque apilado, no meta-row
    const accionesEl = $("#resumen-acciones");
    if (accionesEl) {
      const longBlocks = [
        d.contexto ? ["Contexto", d.contexto] : null,
        d.accion_correctiva ? ["Acción correctiva", d.accion_correctiva] : null,
        d.accion_preventiva ? ["Acción preventiva", d.accion_preventiva] : null,
      ].filter(Boolean);
      if (longBlocks.length) {
        accionesEl.hidden = false;
        accionesEl.innerHTML = longBlocks
          .map(
            ([k, v]) => `
          <div class="resumen-accion">
            <div class="resumen-accion-label">${escapeHtml(k)}</div>
            <div class="resumen-accion-text">${escapeHtml(v)}</div>
          </div>`
          )
          .join("");
      } else {
        accionesEl.hidden = true;
        accionesEl.innerHTML = "";
      }
    }

    const box = $("#formula-box");
    if (box) {
      box.hidden = true;
      box.innerHTML = "";
    }

    const showCalc = state.type === "calidad" || state.type === "descarte";
    const head = showCalc
      ? `<tr><th>Ítem</th><th>Cálculo</th><th>Calificación</th></tr>`
      : `<tr><th>Ítem</th><th>Valor</th><th>Calificación</th></tr>`;

    const filtered = s.rows.filter((r) => {
      if (r.grupo === "SUM") return false;
      const item = String(r.item || "").toLowerCase();
      return !item.includes("suma def") && !item.includes("tot. defectos");
    });

    /** Solo UI: Deshidratado + Rojo deshidratado → "Suma deshidratado" */
    const mergeSumaDeshidratado_ = (rows) => {
      const DESH = new Set(["deshidratado", "deshidratada"]);
      const ROJO = "deshidratado_rojizo";
      const parts = [];
      const rest = [];
      for (const r of rows) {
        if (DESH.has(r.id) || r.id === ROJO) parts.push(r);
        else rest.push(r);
      }
      if (!parts.length) return rest;

      const sumPct = QB.Scoring.round2(
        parts.reduce((a, r) => a + (Number(r.pct) || 0), 0)
      );
      const sumCount = parts.reduce((a, r) => a + (Number(r.count) || 0), 0);
      const sample = Number(s.sample ?? d.tamano_muestra) || 0;
      const cal = QB.Scoring.rateByUnits
        ? QB.Scoring.rateByUnits(sumCount, sample, "deshidratado")
        : QB.Scoring.rate(sumPct, "deshidratado");

      rest.push({
        id: "suma_deshidratado",
        item: "Suma deshidratado",
        pct: sumPct,
        count: sumCount,
        calificacion: cal,
        grupo: parts[0].grupo || "CON",
      });
      return rest;
    };

    const displayRows = mergeSumaDeshidratado_(filtered);

    const tableEl = $("#resumen-table");
    const bindResumenAcc_ = () => {
      tableEl.querySelectorAll(".resumen-acc-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const wrap = btn.closest(".resumen-acc");
          const panel = wrap?.querySelector(".resumen-acc-panel");
          if (!panel) return;
          const open = panel.hidden;
          panel.hidden = !open;
          btn.setAttribute("aria-expanded", open ? "true" : "false");
          wrap.classList.toggle("is-open", open);
        });
      });
    };
    if (state.type === "calibres") {
      const ranges = (s.rows || []).filter((r) => r.id && String(r.id).indexOf("cal_") === 0);
      const total = (s.rows || []).find((r) => r.id === "bayas_totales");
      const peso = (s.rows || []).find((r) => r.id === "peso_muestra");
      const baya = (s.rows || []).find((r) => r.id === "peso_baya");
      const labs = (s.rows || []).filter(
        (r) => r.id && (String(r.id).indexOf("firmeza_") === 0 || r.id === "brix" || r.id === "acidez")
      );
      tableEl.hidden = false;
      tableEl.innerHTML = `
        <div class="resumen-acc is-open" data-acc="calibres">
          <button type="button" class="resumen-acc-btn" aria-expanded="true">
            <span class="resumen-acc-left">
              <span class="resumen-acc-title">Calibres</span>
              <span class="resumen-acc-count">${ranges.length} rangos</span>
            </span>
            <span class="resumen-acc-chevron" aria-hidden="true">${ICONS.caret}</span>
          </button>
          <div class="resumen-acc-panel">
            <table>
              <thead><tr><th>Calibre</th><th>N°</th><th>%</th></tr></thead>
              <tbody>
                ${ranges
                  .map(
                    (r) => `<tr>
                      <td>${escapeHtml(r.item)}</td>
                      <td>${r.count}</td>
                      <td>${Number(r.pct || 0).toFixed(2)}</td>
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
        <table class="cal-resumen-totals">
          <tbody>
            <tr class="cal-resumen-total">
              <td>N° bayas</td>
              <td>${total ? total.count : 0}</td>
            </tr>
            <tr class="cal-resumen-total">
              <td>Peso de muestra</td>
              <td>${peso ? peso.count : 0}</td>
            </tr>
            <tr class="cal-resumen-total">
              <td>Peso baya</td>
              <td>${baya && baya.pct != null ? Number(baya.pct).toFixed(4) : "—"}</td>
            </tr>
          </tbody>
        </table>
        <div class="resumen-acc" data-acc="lab">
          <button type="button" class="resumen-acc-btn" aria-expanded="false">
            <span class="resumen-acc-left">
              <span class="resumen-acc-title">Firmeza, Brix y acidez</span>
              <span class="resumen-acc-count">${labs.length} mediciones</span>
            </span>
            <span class="resumen-acc-chevron" aria-hidden="true">${ICONS.caret}</span>
          </button>
          <div class="resumen-acc-panel" hidden>
            <table>
              <thead><tr><th>Medición</th><th>Valor</th></tr></thead>
              <tbody>
                ${labs
                  .map((r) => {
                    const mark = r.id === "brix" || r.id === "acidez" ? " cal-resumen-lab" : "";
                    return `<tr class="${mark.trim()}">
                      <td>${escapeHtml(r.item)}</td>
                      <td>${r.count != null ? r.count : "—"}</td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>`;
      bindResumenAcc_();
      return;
    }
    if (state.type === "campo") {
      const rows = s.rows || [];
      const cumple = Number(s.cumple) || rows.filter((r) => r.calificacion === "Cumple").length;
      const noRows = rows.filter((r) => r.calificacion === "No cumple");
      const noCumple = Number(s.noCumple) || noRows.length;
      tableEl.hidden = false;
      tableEl.innerHTML = `
        <div class="resumen-acc is-open">
          <button type="button" class="resumen-acc-btn" aria-expanded="true">
            ${
              noCumple
                ? `No cumple · ${noCumple} de ${rows.length}`
                : `Todo cumple · ${cumple} criterios`
            }
          </button>
          <div class="resumen-acc-panel">
            ${
              noRows.length
                ? `<table class="resumen-table">
              <thead><tr><th>Criterio</th><th>Resultado</th></tr></thead>
              <tbody>
                ${noRows
                  .map((r) => {
                    const extra = [
                      r.observaciones ? `Obs: ${r.observaciones}` : "",
                      r.accion ? `AC: ${r.accion}` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return `<tr class="is-warn">
                      <td>${escapeHtml(r.short || r.item || "")}${
                        extra ? `<div class="resumen-campo-note">${escapeHtml(extra)}</div>` : ""
                      }</td>
                      <td><span class="pill malo">No cumple</span></td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>`
                : `<p class="resumen-campo-note">Ningún criterio en No cumple.</p>`
            }
          </div>
        </div>`;
      bindResumenAcc_();
      return;
    }
    const hideTable =
      state.type === "bpa" ||
      state.type === "inocuidad" ||
      state.type === "incidencias";

    if (hideTable) {
      tableEl.hidden = true;
      tableEl.innerHTML = "";
      return;
    }
    tableEl.hidden = false;

    const rowHtml = (r) => {
      const calc =
        r.pct != null
          ? Number(r.pct).toFixed(2)
          : r.count != null
            ? r.count
            : "—";
      let pillHtml = "";
      if (r.calificacion) {
        pillHtml = `<span class="pill ${QB.Scoring.pillClass(r.calificacion)}">${r.calificacion}</span>`;
      }
      return `<tr>
        <td>${escapeHtml(r.item)}</td>
        <td>${calc}</td>
        <td>${pillHtml}</td>
      </tr>`;
    };

    const always = [];
    const bueno = [];
    const excelente = [];
    for (const r of displayRows) {
      if (r.calificacion === "Bueno") bueno.push(r);
      else if (r.calificacion === "Excelente") excelente.push(r);
      else always.push(r);
    }

    const accBlock = (key, label, rows, pillClass) => {
      // Solo acordeón si hay varios (ayuda a capturar); 1 ítem se muestra directo
      if (!rows.length) return "";
      if (rows.length === 1) {
        return `<table><tbody>${rows.map(rowHtml).join("")}</tbody></table>`;
      }
      return `
        <div class="resumen-acc" data-acc="${key}">
          <button type="button" class="resumen-acc-btn" aria-expanded="false">
            <span class="resumen-acc-left">
              <span class="pill ${pillClass}">${label}</span>
              <span class="resumen-acc-count">${rows.length} ítem${rows.length === 1 ? "" : "s"}</span>
            </span>
            <span class="resumen-acc-chevron" aria-hidden="true">${ICONS.caret}</span>
          </button>
          <div class="resumen-acc-panel" hidden>
            <table><tbody>${rows.map(rowHtml).join("")}</tbody></table>
          </div>
        </div>`;
    };

    $("#resumen-table").innerHTML = `
      <table>
        <thead>${head}</thead>
        <tbody>${always.map(rowHtml).join("") || `<tr><td colspan="3" class="resumen-empty-hint">Sin ítems críticos</td></tr>`}</tbody>
      </table>
      ${accBlock("bueno", "Bueno", bueno, "bueno")}
      ${accBlock("excelente", "Excelente", excelente, "excelente")}
    `;

    $("#resumen-table").querySelectorAll(".resumen-acc-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const wrap = btn.closest(".resumen-acc");
        const panel = wrap?.querySelector(".resumen-acc-panel");
        if (!panel) return;
        const open = panel.hidden;
        panel.hidden = !open;
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        wrap.classList.toggle("is-open", open);
      });
    });
  }

  async function save() {
    if (!state.score || !state.type || state.saving) return;
    if (state.type === "biometria") return bioSave_();

    syncFechaHoy();
    if (state.data) state.data.fecha = todayISO();

    const data = validate(state.data, { feedback: true, markFields: false });
    if (!data) {
      showScreen("form");
      renderForm();
      validate(readForm(), { feedback: false, markFields: true });
      return;
    }
    state.data = data;

    state.saving = true;
    const saveBtn = $("#btn-save");
    if (saveBtn) saveBtn.disabled = true;

    setLoading(true, "Guardando evaluación...");

    function exitToHome() {
      clearEvalSession();
      goHome();
      renderHome();
      renderOpsPanel();
      updateStatusUI();
    }

    try {
      const payload = {
        type: state.type,
        sheet: QB.EVALS[state.type].sheet,
        clientId: state.clientId,
        data: state.data,
        score: {
          nota: state.score.nota,
          calidadGlobal: state.score.calidadGlobal,
          pctCalidad: state.score.pctCalidad,
          sumaDefectos: state.score.sumaDefectos,
          sumaDefCal: state.score.sumaDefCal,
          sumaDefCon: state.score.sumaDefCon,
          ptsTot: state.score.ptsTot,
          ptsPromedio: state.score.ptsPromedio,
          promedio: state.score.promedio,
          rows: state.score.rows,
        },
      };
      const res = await QB.API.submit(payload);
      exitToHome();
      if (res.mode === "demo") {
        toast("Guardado correctamente (modo local)", "ok");
      } else if (res.synced || res.created || res.duplicate) {
        toast("Guardado correctamente", "ok");
      } else if (res.offline || (res.queued && !navigator.onLine)) {
        toast(
          "Guardado sin conexión. Se enviará automáticamente cuando vuelva Internet.",
          "info"
        );
      } else {
        toast("Guardado correctamente", "ok");
      }
    } catch (err) {
      exitToHome();
      toast(
        "Guardado sin conexión. Se enviará automáticamente cuando vuelva Internet.",
        "info"
      );
    } finally {
      state.saving = false;
      setLoading(false);
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.removeAttribute("aria-busy");
      }
    }
  }

  /* ——— Biometría: ruta por lotes y muestras ——— */
  function bioTexts_() {
    return ["comentario", "observacion", "accion_correctiva"];
  }

  function bioMedidas_() {
    return (QB.BIOMETRIA_MEDICIONES || []).map((m) => m.id);
  }

  function bioHas_(m, keys) {
    return keys.some((k) => m && m[k] !== "" && m[k] != null);
  }

  function bioIsEmpty_(m) {
    return !bioHas_(m, bioMedidas_()) && !bioHas_(m, bioTexts_());
  }

  function bioNew_(base) {
    return {
      cid: QB.API.newClientId(),
      at: "",
      codLote: base?.codLote || "",
      lote: base?.lote || "",
      modulo: base?.modulo || "",
      turno: base?.turno || "",
      variedad: base?.variedad || "",
      flujo: "", // siempre se elige en cada muestra
    };
  }

  function bioCurrent_() {
    const d = state.data;
    if (!Array.isArray(d.muestras) || !d.muestras.length) {
      d.muestras = [bioNew_()];
      d.actual = 0;
    }
    d.actual = Math.min(Math.max(0, Number(d.actual) || 0), d.muestras.length - 1);
    return d.muestras[d.actual];
  }

  /** Lo escrito en pantalla → muestra actual */
  function bioSync_() {
    if (state.type !== "biometria" || !$('#form-root [name="flujo"]')) return;
    const m = bioCurrent_();
    const f = readForm();
    ["flujo", ...bioMedidas_(), ...bioTexts_()].forEach((k) => {
      m[k] = f[k] ?? "";
    });
    // La variedad solo se copia si el lote en pantalla es el de esta muestra
    if (m.codLote && (f.codLote || f.lote) === m.codLote && f.variedad) m.variedad = f.variedad;
    if (f.evaluador) state.data.evaluador = f.evaluador;
    if (bioIsEmpty_(m)) m.at = "";
    else if (!m.at) m.at = new Date().toISOString();
  }

  /** Muestra actual → campos del formulario */
  function bioLoad_() {
    const m = bioCurrent_();
    ["flujo", ...bioMedidas_(), ...bioTexts_()].forEach((k) => {
      state.data[k] = m[k] ?? "";
    });
    ["codLote", "modulo", "turno", "variedad"].forEach((k) => {
      state.data[k] = m[k] || "";
    });
    state.data.lote = m.codLote || "";
  }

  /** Guarda lo escrito, quita el foco y cambia de muestra */
  function bioGo_(change) {
    bioSync_();
    document.activeElement?.blur?.();
    change();
    renderForm();
    saveDraft_();
    $("#form-root .bio-route")?.closest(".section-card")?.scrollIntoView({ block: "start" });
  }

  function bioSwitchLote_(cod) {
    if (state.type !== "biometria" || !cod) return;
    const cur = bioCurrent_();
    if (cur.codLote === cod) return;
    bioGo_(() => {
      const list = state.data.muestras;
      const L = QB.Data?.findLote?.(cod);
      const place = {
        codLote: cod,
        lote: L ? String(L.lote) : cod,
        modulo: L?.modulo || "",
        turno: L?.turno != null ? String(L.turno) : "",
        variedad: (L && QB.Data.mapVariedad(L.variedad)) || "",
      };
      if (!cur.codLote) {
        Object.assign(cur, place, { variedad: place.variedad || cur.variedad });
        return;
      }
      if (bioIsEmpty_(cur)) list.splice(state.data.actual, 1);
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].codLote === cod) {
          state.data.actual = i;
          return;
        }
      }
      list.push(bioNew_(place));
      state.data.actual = list.length - 1;
    });
  }

  /** Índices de las muestras del mismo lote que la actual */
  function bioSameLote_() {
    const cur = bioCurrent_();
    return state.data.muestras.reduce((a, m, i) => (m.codLote === cur.codLote ? a.concat(i) : a), []);
  }

  function bioNavHtml_() {
    const cur = bioCurrent_();
    const same = bioSameLote_();
    const pos = same.indexOf(state.data.actual);
    const nums = bioNumber_(same.map((i) => state.data.muestras[i])).map((x) => x.n);
    const lots = new Map();
    state.data.muestras.forEach((m) => {
      if (!m.codLote) return;
      lots.set(m.codLote, { lote: m.lote, n: (lots.get(m.codLote)?.n || 0) + 1 });
    });
    const chips = [...lots]
      .map(
        ([cod, v]) =>
          `<button type="button" class="bio-chip${cod === cur.codLote ? " is-on" : ""}" data-bio="lote" data-cod="${escapeAttr(cod)}">Lote ${escapeHtml(v.lote)} · ${v.n}</button>`
      )
      .join("");
    return `
      <div class="bio-route">${chips}</div>
      <div class="bio-nav">
        <span class="bio-nav-label">Muestra</span>
        <button type="button" data-bio="prev" aria-label="Muestra anterior"${pos <= 0 ? " disabled" : ""}>‹</button>
        <strong>${nums[pos]} / ${Math.max(...nums)}</strong>
        <button type="button" data-bio="next" aria-label="Muestra siguiente"${pos >= same.length - 1 ? " disabled" : ""}>›</button>
        <button type="button" class="bio-add" data-bio="add">+ Muestra</button>
      </div>`;
  }

  function bindBio_() {
    const root = $("#form-root");
    if (!root || root.dataset.qbBioBound) return;
    root.dataset.qbBioBound = "1";
    root.addEventListener("click", async (ev) => {
      const btn = ev.target?.closest?.("[data-bio]");
      if (!btn || state.type !== "biometria") return;
      const action = btn.dataset.bio;
      bioSync_();
      const cur = bioCurrent_();
      const same = bioSameLote_();
      const pos = same.indexOf(state.data.actual);
      if (action === "prev" || action === "next") {
        const to = same[pos + (action === "next" ? 1 : -1)];
        if (to != null) bioGo_(() => (state.data.actual = to));
      } else if (action === "lote") {
        bioSwitchLote_(btn.dataset.cod);
      } else if (action === "add") {
        if (!cur.codLote) return toast("Elige el lote primero", "error");
        if (!bioHas_(cur, bioMedidas_())) return toast("Llena esta muestra antes de agregar otra", "error");
        bioGo_(() => {
          const at = same[same.length - 1] + 1;
          state.data.muestras.splice(at, 0, bioNew_(cur));
          state.data.actual = at;
        });
      } else if (action === "del") {
        const ok = await feedback({
          title: "¿Quitar esta muestra?",
          text: "Se borra lo escrito en esta muestra.",
          type: "warn",
          confirmText: "Quitar",
          cancelText: "Seguir",
        });
        if (!ok) return;
        bioGo_(() => {
          state.data.muestras.splice(state.data.actual, 1);
          // Quedarse en el mismo lote: anterior, o la que seguía
          const to = pos > 0 ? same[pos - 1] : same.length > 1 ? same[1] - 1 : state.data.actual - 1;
          state.data.actual = Math.max(0, to);
        });
      }
    });
  }

  /* Contador local de N° muestra por día y lote. Solo avanza al guardar. */
  const BIO_COUNT_KEY = "qb_bio_counter";

  function bioDay_(m) {
    return QB.API.localDayKey(m?.at || undefined) || QB.API.todayKey();
  }

  function bioCountRead_() {
    try {
      const c = JSON.parse(localStorage.getItem(BIO_COUNT_KEY) || "{}");
      return c && typeof c === "object" ? c : {};
    } catch (_) {
      return {};
    }
  }

  function bioCountEntry_(all, day, cod) {
    if (!all[day]) all[day] = {};
    if (!all[day][cod]) all[day][cod] = { last: 0, ids: {} };
    const e = all[day][cod];
    if (!e.ids) e.ids = {};
    e.last = Number(e.last) || 0;
    return e;
  }

  function bioCountWrite_(all) {
    try {
      const keep = Object.keys(all).sort().slice(-7);
      const out = {};
      keep.forEach((d) => (out[d] = all[d]));
      localStorage.setItem(BIO_COUNT_KEY, JSON.stringify(out));
    } catch (_) {}
  }

  function bioCountCommit_(m, n) {
    const all = bioCountRead_();
    const e = bioCountEntry_(all, bioDay_(m), m.codLote);
    e.ids[m.cid] = n;
    e.last = Math.max(e.last, n);
    bioCountWrite_(all);
  }

  /** Numera en orden: sigue desde el último N° guardado de ese lote hoy */
  function bioNumber_(list) {
    const all = bioCountRead_();
    const run = {};
    return list.map((m) => {
      const day = bioDay_(m);
      const key = `${day}|${m.codLote}`;
      const e = all[day]?.[m.codLote];
      if (run[key] == null) run[key] = Number(e?.last) || 0;
      const fixed = Number(e?.ids?.[m.cid]) || 0;
      if (fixed) return { m, n: fixed };
      run[key] += 1;
      return { m, n: run[key] };
    });
  }

  /** Muestras con datos, numeradas por lote */
  function bioFilled_() {
    return bioNumber_((state.data.muestras || []).filter((m) => !bioIsEmpty_(m)));
  }

  function bioProblem_(m) {
    if (!m.codLote) return ["lote", "Falta elegir el lote"];
    if (!m.variedad) return ["variedad", "Falta la variedad"];
    if (!m.flujo) return ["flujo", "Falta el flujo"];
    if (!bioHas_(m, bioMedidas_())) return ["", "Hay una muestra sin mediciones"];
    if (bioMedidas_().some((k) => Number(m[k]) < 0)) return ["", "Las mediciones no pueden ser negativas"];
    return null;
  }

  function bioResumen_() {
    bioSync_();
    const evaluador = readPersonField_("evaluador");
    if (!evaluador) {
      $('#form-root [data-field="evaluador"]')?.classList.add("error");
      return toast("Elige el evaluador", "error");
    }
    state.data.evaluador = evaluador;
    const list = bioFilled_();
    if (!list.length) return toast("Ingresa al menos una medición", "error");
    for (const { m } of list) {
      const bad = bioProblem_(m);
      if (!bad) continue;
      bioGo_(() => (state.data.actual = state.data.muestras.indexOf(m)));
      if (bad[0]) $(`#form-root [data-field="${bad[0]}"]`)?.classList.add("error");
      return toast(bad[1], "error");
    }
    document.activeElement?.blur?.();
    state.score = { rows: [], nota: "", calidadGlobal: "" };
    $("#progress-fill").style.width = "100%";
    renderResumen();
    showScreen("resumen");
    saveDraft_();
  }

  function bioRenderResumen_() {
    const list = bioFilled_();
    const groups = new Map();
    list.forEach((x) => {
      if (!groups.has(x.m.codLote)) groups.set(x.m.codLote, []);
      groups.get(x.m.codLote).push(x);
    });
    $("#resumen-title").textContent = QB.EVALS.biometria.title;
    $("#resumen-sub").textContent = "Resumen de la ruta";
    updateStatusUI();
    $("#resumen-meta").innerHTML = [
      ["Evaluador", personDisplay(state.data.evaluador)],
      ["Lotes", groups.size],
      ["Muestras", list.length],
    ]
      .map(([k, v]) => `<div class="meta-row"><span class="k">${k}</span><span class="v">${escapeHtml(v)}</span></div>`)
      .join("");
    const acc = $("#resumen-acciones");
    if (acc) {
      acc.hidden = true;
      acc.innerHTML = "";
    }
    const box = $("#formula-box");
    if (box) box.hidden = true;

    const textos = [
      { id: "comentario", label: "Comentarios" },
      { id: "observacion", label: "Observación" },
      { id: "accion_correctiva", label: "Acción correctiva" },
    ];
    const sample = ({ m, n }) => `
      <div class="bio-res-sample">
        <div class="bio-res-head"><span>Muestra ${n}</span><span>${escapeHtml(m.flujo)}</span></div>
        <dl>
          ${(QB.BIOMETRIA_MEDICIONES || [])
            .map((d, i, all) =>
              (d.grupo && d.grupo !== all[i - 1]?.grupo
                ? `<div class="bio-res-group"><dt>${escapeHtml(d.grupo)}</dt></div>`
                : "") +
              `<div><dt>${escapeHtml(d.label)}</dt><dd>${bioHas_(m, [d.id]) ? escapeHtml(m[d.id]) : "—"}</dd></div>`
            )
            .join("")}
        </dl>
        ${textos
          .filter((d) => bioHas_(m, [d.id]))
          .map((d) => `<div class="bio-res-text"><strong>${d.label}</strong><p>${escapeHtml(m[d.id])}</p></div>`)
          .join("")}
      </div>`;

    const table = $("#resumen-table");
    table.hidden = false;
    // Un bloque por lote; solo el primero abierto
    table.innerHTML = [...groups.values()]
      .map((items, i) => {
        const first = items[0].m;
        const open = i === 0;
        return `
          <div class="resumen-acc${open ? " is-open" : ""}">
            <button type="button" class="resumen-acc-btn" aria-expanded="${open}">
              <span class="bio-res-lote">
                <span class="resumen-acc-title">Lote ${escapeHtml(first.lote)}</span>
                <span class="resumen-acc-count">${escapeHtml(first.modulo)} · Turno ${escapeHtml(first.turno)} · ${escapeHtml(first.variedad)}</span>
              </span>
              <span class="bio-res-side">
                <span class="resumen-acc-count">${items.length} muestra${items.length === 1 ? "" : "s"}</span>
                <span class="resumen-acc-chevron" aria-hidden="true">${ICONS.caret}</span>
              </span>
            </button>
            <div class="resumen-acc-panel"${open ? "" : " hidden"}>${items.map(sample).join("")}</div>
          </div>`;
      })
      .join("");
    table.querySelectorAll(".resumen-acc-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const wrap = btn.closest(".resumen-acc");
        const panel = wrap.querySelector(".resumen-acc-panel");
        const show = panel.hidden;
        panel.hidden = !show;
        btn.setAttribute("aria-expanded", String(show));
        wrap.classList.toggle("is-open", show);
      });
    });
  }

  /** Una fila por muestra. El borrador solo se borra si TODAS quedaron en el celular. */
  async function bioSave_() {
    const list = bioFilled_();
    if (!list.length) return;
    state.saving = true;
    const saveBtn = $("#btn-save");
    if (saveBtn) saveBtn.disabled = true;
    setLoading(true, "Guardando muestras...");
    try {
      for (const { m, n } of list) {
        const data = {
          fecha: bioDay_(m),
          medido_en: m.at,
          evaluador: state.data.evaluador,
          variedad: m.variedad,
          lote: m.lote,
          codLote: m.codLote,
          modulo: m.modulo,
          turno: m.turno,
          muestra: n,
          flujo: m.flujo,
        };
        [...bioMedidas_(), ...bioTexts_()].forEach((k) => {
          data[k] = m[k] ?? "";
        });
        await QB.API.submit({
          type: "biometria",
          sheet: QB.EVALS.biometria.sheet,
          clientId: m.cid,
          data,
          score: { rows: [] },
        });
        bioCountCommit_(m, n);
      }
      clearEvalSession();
      goHome();
      renderHome();
      renderOpsPanel();
      const s = list.length === 1 ? "" : "s";
      toast(
        navigator.onLine
          ? `${list.length} muestra${s} guardada${s}`
          : "Guardado sin conexión. Se enviará cuando vuelva Internet.",
        navigator.onLine ? "ok" : "info"
      );
    } catch (_) {
      toast("No se guardó todo. Tus datos siguen aquí: pulsa GUARDAR otra vez.", "error");
    } finally {
      state.saving = false;
      setLoading(false);
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function escapeAttr(s) {
    return escapeHtml(s).replace(/'/g, "&#39;");
  }

  function bindChrome() {
    const goHomeSafe = async () => {
      if (state.saving) return;
      if (state.screen === "form" || state.screen === "resumen") {
        saveDraft_();
        const ok = await confirmCancel();
        if (!ok) return;
      }
      goHome();
      renderHome();
    };

    $("#btn-back-form").addEventListener("click", goHomeSafe);
    $("#btn-cancel")?.addEventListener("click", goHomeSafe);
    $("#btn-back-resumen").addEventListener("click", () => {
      renderForm();
      showScreen("form");
      $("#progress-fill").style.width = "45%";
      saveDraft_();
    });
    $("#btn-review").addEventListener("click", goResumen);
    $("#btn-save").addEventListener("click", save);
    $("#btn-uploads")?.addEventListener("click", openUploadsHistory);
    $("#btn-sync-info")?.addEventListener("click", openSyncModal);
    $("#qb-sync-close")?.addEventListener("click", closeSyncModal);
    $("#qb-sync-done")?.addEventListener("click", closeSyncModal);
    $("#qb-sync-update")?.addEventListener("click", updateApp);
    $("#qb-sync-transfer")?.addEventListener("click", promptTransferMode_);
    $("#qb-transfer-done")?.addEventListener("click", closeTransferUi_);
    $("#qb-sync-clear")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearAppCache();
    });
    $("#btn-install-app")?.addEventListener("click", promptInstallApp_);
    $("#btn-install-dismiss")?.addEventListener("click", () => {
      localStorage.setItem(INSTALL_DISMISS_KEY, "1");
      const banner = $("#install-banner");
      if (banner) banner.hidden = true;
    });
    $("#qb-sync-tips")?.addEventListener("click", (e) => {
      const tip = e.target.closest("[data-tip]");
      if (!tip) return;
      showTipAdvice(tip.dataset.tip);
    });
    $("#qb-sync")?.addEventListener("click", (e) => {
      if (e.target === $("#qb-sync")) closeSyncModal();
    });
    $("#btn-back-uploads")?.addEventListener("click", goHome);
    $("#uploads-prev")?.addEventListener("click", () => {
      if (state.uploadsPage > 0) {
        state.uploadsPage -= 1;
        renderUploadsHistory();
        document.querySelector("#screen-uploads .panel-scroll")?.scrollTo(0, 0);
      }
    });
    $("#uploads-next")?.addEventListener("click", () => {
      state.uploadsPage += 1;
      renderUploadsHistory();
      document.querySelector("#screen-uploads .panel-scroll")?.scrollTo(0, 0);
    });
    $("#btn-edit").addEventListener("click", () => {
      renderForm();
      showScreen("form");
      $("#progress-fill").style.width = "45%";
      saveDraft_();
    });

    document.querySelectorAll("#chip-pending, [data-chip-pending]").forEach((btn) => {
      if (btn.dataset.syncBound) return;
      btn.dataset.syncBound = "1";
      btn.addEventListener("click", async () => {
        if (btn.dataset.syncing === "1") return;
        btn.dataset.syncing = "1";
        try {
          await enableSyncNotifications_();
          await syncPending(true);
        } finally {
          btn.dataset.syncing = "";
        }
      });
    });

    window.addEventListener("online", () => {
      updateStatusUI();
      // Con Internet: enviar pendientes recientes de inmediato (no espera 12 h)
      syncPending(false);
    });
    window.addEventListener("offline", () => {
      updateStatusUI();
    });
    let queueUiTimer = null;
    window.addEventListener("qb:queue", (ev) => {
      noticeExpired_();
      // Chip: usar count del evento si viene (O(1)); no recorrer cola
      const n = ev?.detail?.count;
      if (typeof n === "number") {
        document.querySelectorAll("[data-chip-pending], #chip-pending").forEach((chip) => {
          chip.classList.toggle("has-items", n > 0);
          const text =
            chip.querySelector("[data-pending-text]") ||
            chip.querySelector("#chip-pending-text") ||
            chip.querySelector(".chip-text");
          if (text) text.textContent = n > 0 ? `${n} pend.` : "0 pend.";
        });
      } else {
        updateStatusUI();
      }
      // No re-renderizar paneles en cada ítem; agrupar actualizaciones
      if (queueUiTimer) return;
      queueUiTimer = setTimeout(() => {
        queueUiTimer = null;
        if (QB.API.isSyncing && QB.API.isSyncing()) return;
        renderOpsPanel();
        if (state.screen === "uploads") renderUploadsHistory();
      }, 500);
    });
    let syncUiTimer = null;
    window.addEventListener("qb:sync", (ev) => {
      const d = ev.detail || {};
      notifyUploadProgress_(d);
      if (d.phase === "progress" || d.phase === "start" || d.phase === "done") {
        updateStatusUI();
      }
      if (d.phase === "done") {
        if (syncUiTimer) clearTimeout(syncUiTimer);
        syncUiTimer = setTimeout(() => {
          updateStatusUI();
          renderOpsPanel();
          if (state.screen === "uploads") renderUploadsHistory();
        }, 200);
      }
    });
    window.addEventListener("qb:activity", () => {
      // Durante sync no re-renderizar (activity llega en ráfaga)
      if (QB.API.isSyncing && QB.API.isSyncing()) return;
      renderOpsPanel();
      if (state.screen === "uploads") renderUploadsHistory();
    });
    updateStatusUI();
  }

  function init() {
    if (!allowMobileOrTablet_()) {
      document.documentElement.classList.add("is-desktop");
      document.body.classList.add("is-desktop");
      return;
    }
    document.documentElement.classList.remove("is-desktop");
    document.body.classList.remove("is-desktop");
    renderHome();
    bindChrome();
    setupInstallPrompt_();
    lockDrag();
    mountActionBars_();
    bindKeyboardBar_();

    // Si la app queda abierta y cambia el día → refrescar fecha
    const refreshFechaIfNeeded = () => {
      if (state.screen === "form" || state.screen === "resumen") {
        syncFechaHoy();
      }
    };
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") saveDraft_();
      if (document.visibilityState === "visible") {
        refreshFechaIfNeeded();
        // Reabrir app con Internet → enviar pendientes
        if (navigator.onLine) syncPending(false);
        // Si modo transferencia estaba activo, re-pedir wake lock / reanudar
        try {
          if (sessionStorage.getItem(TRANSFER_FLAG) === "1") {
            if (transferRunning_) acquireWakeLock_();
            else if (pendingSafe_() > 0) maybeResumeTransfer_();
          }
        } catch (_) {}
      }
    });

    window.addEventListener("beforeunload", (e) => {
      try {
        if (sessionStorage.getItem(TRANSFER_FLAG) === "1" && pendingSafe_() > 0) {
          e.preventDefault();
          e.returnValue = "";
        }
      } catch (_) {}
    });

    if (navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener("message", (ev) => {
        if (ev?.data?.type === "QB_FLUSH" && pendingSafe_() > 0) {
          if (!transferRunning_) startTransferMode_();
        }
      });
    }
    window.addEventListener("pagehide", saveDraft_);
    window.addEventListener("focus", refreshFechaIfNeeded);
    window.addEventListener("pageshow", refreshFechaIfNeeded);

    updateStatusUI();
    renderOpsPanel();
    const foot = $("#home-foot");
    if (foot) foot.textContent = `Q Berries · Quality Ops · v${QB.CONFIG.VERSION || ""}`;
    if (QB.Data) {
      QB.Data.load().then((ok) => {
        if (!ok) toast("No se cargaron lotes / DNI", "error");
        // Si el formulario ya tenía lote elegido antes de cargar el JSON → rellenar módulo/turno
        if (state.screen === "form") {
          const loteVal = $("#field-lote")?.value || state.data?.codLote || state.data?.lote;
          if (loteVal) applyLote({ id: loteVal });
        }
        renderOpsPanel();
      });
    } else {
      renderOpsPanel();
    }
    const boot = async () => {
      if (QB.API.whenReady) await QB.API.whenReady();
      updateStatusUI();
      renderOpsPanel();
      noticeExpired_();
      // Al abrir con Internet: enviar pendientes ≤12 h en segundo plano
      if (navigator.onLine) syncPending(false);
      // Si el cierre de día quedó a medias, reanudar modo transferencia
      setTimeout(() => maybeResumeTransfer_(), 600);
    };
    boot().catch(() => {});
  }

  /** Celular / tablet sí · PC de escritorio no */
  function allowMobileOrTablet_() {
    const ua = navigator.userAgent || "";
    const touch = navigator.maxTouchPoints > 0 || "ontouchstart" in window;
    const w = Math.min(window.innerWidth || 0, screen.width || 9999);
    const h = Math.min(window.innerHeight || 0, screen.height || 9999);
    const shortSide = Math.min(w, h);
    const longSide = Math.max(w, h);

    if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet|Kindle|Silk/i.test(ua)) {
      return true;
    }
    // iPadOS que se hace pasar por Mac
    if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return true;
    // Tablet táctil sin UA móvil (no basta con achicar la ventana del PC)
    if (touch && shortSide <= 900 && longSide <= 1400) return true;
    return false;
  }

  function lockDrag() {
    // Solo evita arrastrar imágenes/elementos; no bloquea el scroll
    document.addEventListener(
      "dragstart",
      (e) => {
        const t = e.target;
        if (!t) return;
        if (t.closest("input, textarea")) return;
        if (t.tagName === "IMG" || t.closest("button, a, .eval-card, .corp-header")) {
          e.preventDefault();
        }
      },
      { capture: true }
    );

    // Anti rubber-band (iOS / Android): no jalar más allá del scroll
    let touchStartY = 0;
    document.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches && e.touches.length === 1) {
          touchStartY = e.touches[0].clientY;
        }
      },
      { passive: true, capture: true }
    );

    document.addEventListener(
      "touchmove",
      (e) => {
        if (!e.touches || e.touches.length !== 1) return;
        // Chrome marca algunos touchmove como no cancelables (scroll ya en curso)
        if (!e.cancelable) return;
        const target = e.target;
        if (!target || !target.closest) return;
        if (target.closest("input, textarea, [contenteditable=true]")) return;
        // Con teclado abierto no bloquear gestos (iOS necesita mover el caret/scroll)
        if (document.body.classList.contains("kb-open")) return;

        const dy = e.touches[0].clientY - touchStartY;
        const scrollEl = target.closest(".panel-scroll, .overlay-body, .qb-sync-sheet, .precise-list");

        if (!scrollEl) {
          e.preventDefault();
          return;
        }

        const atTop = scrollEl.scrollTop <= 0;
        const atBottom =
          scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1;

        // Jalando hacia abajo en el tope, o hacia arriba al final → bloquear rebote
        if ((atTop && dy > 0) || (atBottom && dy < 0)) {
          e.preventDefault();
        }
      },
      { passive: false, capture: true }
    );

    // Mouse drag rubber-band en algunos browsers
    document.addEventListener(
      "wheel",
      (e) => {
        if (document.body.classList.contains("kb-open")) return;
        const scrollEl = e.target?.closest?.(".panel-scroll, .overlay-body, .qb-sync-sheet, .precise-list");
        if (!scrollEl) {
          e.preventDefault();
          return;
        }
        const atTop = scrollEl.scrollTop <= 0;
        const atBottom =
          scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 1;
        if ((atTop && e.deltaY < 0) || (atBottom && e.deltaY > 0)) {
          e.preventDefault();
        }
      },
      { passive: false, capture: true }
    );
  }

  return { init, goHome, startEval };
})();

document.addEventListener("DOMContentLoaded", () => QB.App.init());
