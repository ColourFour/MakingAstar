(() => {
  "use strict";

  const CFG = window.MAKINGASTAR_CONFIG;
  if (!CFG) {
    throw new Error("Missing MAKINGASTAR_CONFIG");
  }

  const supabaseClient = window.supabase.createClient(
    CFG.SUPABASE_URL,
    CFG.SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    }
  );

  const state = {
    authUser: null,
    profile: null,
    activePaper: "P1",
    topics: [],
    sessions: [],
    activeSessionId: null,
    activeTurns: [],
    activeStem: null,
    activeParts: [],
    onboardingRatings: {},
    sending: false,
    cooldownTimer: null,
  };

  // DOM refs
  const els = {
    authScreen: document.getElementById("auth-screen"),
    loginForm: document.getElementById("login-form"),
    loginUsername: document.getElementById("login-username"),
    loginPassword: document.getElementById("login-password"),
    loginBtn: document.getElementById("login-btn"),
    loginError: document.getElementById("login-error"),

    appShell: document.getElementById("app-shell"),
    sidebarCoursePill: document.getElementById("sidebar-course-pill"),
    newSessionBtn: document.getElementById("new-session-btn"),
    sessionList: document.getElementById("session-list"),
    userDisplayLabel: document.getElementById("user-display-label"),
    userStatusSub: document.getElementById("user-status-sub"),
    signoutBtn: document.getElementById("signout-btn"),

    toggleSidebarBtn: document.getElementById("toggle-sidebar-btn"),
    topbarTitle: document.getElementById("topbar-title"),
    paperSelect: document.getElementById("paper-select"),
    stagePill: document.getElementById("stage-pill"),
    endSessionBtn: document.getElementById("end-session-btn"),
    statusBanner: document.getElementById("status-banner"),
    threadScroll: document.getElementById("thread-scroll"),
    threadInner: document.getElementById("thread-inner"),

    composerForm: document.getElementById("composer-form"),
    composerInput: document.getElementById("composer-input"),
    charCount: document.getElementById("char-count"),
    sendBtn: document.getElementById("send-btn"),
    mathToggleBtn: document.getElementById("math-toggle-btn"),
    mathDrawer: document.getElementById("math-drawer"),
    mathField: document.getElementById("math-field"),
    mathClearBtn: document.getElementById("math-clear-btn"),
    mathInsertBtn: document.getElementById("math-insert-btn"),
    katexPreview: document.getElementById("katex-preview"),
    katexPreviewBody: document.getElementById("katex-preview-body"),

    lightbox: document.getElementById("lightbox"),
    lightboxImg: document.getElementById("lightbox-img"),
  };

  /* ---------- Utilities ---------- */

  function escapeHtml(text) {
    return String(text ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function renderMath(container) {
    if (!container || typeof window.renderMathInElement !== "function") return;
    try {
      window.renderMathInElement(container, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "\\[", right: "\\]", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
        ],
        throwOnError: false,
      });
    } catch (_err) {
      // Keep raw text readable if malformed LaTeX is typed mid-edit
    }
  }

  function formatPlainToHtml(text) {
    return escapeHtml(text)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\n/g, "<br>");
  }

  function formatShortDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function formatDuration(seconds) {
    const s = Math.max(0, Math.ceil(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }

  function showBanner(kind, message) {
    if (!message) {
      els.statusBanner.classList.add("hidden");
      els.statusBanner.textContent = "";
      return;
    }
    els.statusBanner.className = `status-banner ${kind}`;
    els.statusBanner.textContent = message;
  }

  function stageLabel(stage) {
    const labels = {
      diagnose: "Self-Check",
      attempt: "Attempt",
      hint_1: "Hint 1 / 3",
      hint_2: "Hint 2 / 3",
      hint_3: "Hint 3 / 3",
      teach: "Worked Solution",
      summary: "Question Complete",
      completed: "Completed",
    };
    return labels[stage] || stage || "";
  }

  /* ---------- Cooldown & Lock State ---------- */

  function isCooldownActive() {
    if (!state.profile) return false;
    if (state.profile.is_locked) return true;
    if (!state.profile.cooldown_until) return false;
    return new Date(state.profile.cooldown_until).getTime() > Date.now();
  }

  function syncComposerLockState() {
    const locked = Boolean(state.profile?.is_locked);
    const untilMs = state.profile?.cooldown_until
      ? new Date(state.profile.cooldown_until).getTime()
      : 0;
    const remainingSec = (untilMs - Date.now()) / 1000;
    const needsOnboarding = state.profile && !state.profile.onboarding_completed;

    if (locked) {
      showBanner("danger", "Account locked after repeated misuse flags. Ask your teacher to unlock it.");
      els.userStatusSub.textContent = "Locked";
    } else if (remainingSec > 0) {
      showBanner("warn", `Cooldown active — you can submit again in ${formatDuration(remainingSec)}.`);
      els.userStatusSub.textContent = `Cooldown ${formatDuration(remainingSec)}`;
    } else {
      els.userStatusSub.textContent = state.profile?.role === "admin" ? "Admin" : "Ready";
      if (els.statusBanner.classList.contains("warn") || els.statusBanner.classList.contains("danger")) {
        showBanner(null, "");
      }
    }

    const activeSession = state.sessions.find((s) => s.id === state.activeSessionId);
    const sessionClosed =
      !activeSession ||
      activeSession.stage === "summary" ||
      activeSession.stage === "completed";

    const disableInput =
      state.sending ||
      locked ||
      remainingSec > 0 ||
      needsOnboarding ||
      sessionClosed;

    els.composerInput.disabled = disableInput;
    els.mathToggleBtn.disabled = disableInput;
    els.sendBtn.disabled =
      disableInput ||
      els.composerInput.value.trim().length === 0 ||
      els.composerInput.value.length > CFG.MAX_MESSAGE_LENGTH;
    els.newSessionBtn.disabled = state.sending || locked || needsOnboarding;
    if (els.endSessionBtn) {
      const showFinish = Boolean(activeSession && activeSession.stage !== "completed" && !needsOnboarding);
      els.endSessionBtn.classList.toggle("hidden", !showFinish);
      els.endSessionBtn.disabled = state.sending || locked;
    }
  }

  function startCooldownTicker() {
    if (state.cooldownTimer) clearInterval(state.cooldownTimer);
    state.cooldownTimer = setInterval(() => {
      if (state.profile) syncComposerLockState();
    }, 1000);
  }

  /* ---------- Data Loading (SELECT-only RLS) ---------- */

  async function loadProfileAndData() {
    const userId = state.authUser.id;
    const { data: profile, error: profErr } = await supabaseClient
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (profErr) {
      showBanner("danger", `Could not load profile: ${profErr.message}`);
      return;
    }

    if (!profile) {
      showBanner(
        "danger",
        "Your login does not have a MakingAstar profile yet. Ask your teacher to provision your account."
      );
      return;
    }

    state.profile = profile;
    state.activePaper = profile.course === "P3" ? "P3" : "P1";

    els.userDisplayLabel.textContent = profile.display_label || profile.username;
    els.sidebarCoursePill.textContent = profile.course === "BOTH" ? "P1/P3" : profile.course;

    if (profile.course === "BOTH" || profile.role === "admin") {
      els.paperSelect.classList.remove("hidden");
      els.paperSelect.value = state.activePaper;
    } else {
      els.paperSelect.classList.add("hidden");
    }

    await Promise.all([loadTopics(), loadSessions()]);

    if (state.profile.onboarding_completed && state.sessions.length > 0) {
      await selectSession(state.sessions[0].id);
    } else {
      state.activeSessionId = null;
      state.activeTurns = [];
      state.activeStem = null;
      state.activeParts = [];
      renderThread();
    }

    syncComposerLockState();
    startCooldownTicker();
  }

  async function loadTopics() {
    const { data, error } = await supabaseClient
      .from("topics")
      .select("id, paper, code, name, sort_order")
      .eq("paper", state.activePaper)
      .order("sort_order", { ascending: true });

    if (error) {
      showBanner("danger", `Could not load topics: ${error.message}`);
      return;
    }
    state.topics = data || [];
    for (const t of state.topics) {
      if (state.onboardingRatings[t.id] === undefined) {
        state.onboardingRatings[t.id] = 5;
      }
    }
  }

  async function loadSessions() {
    const { data, error } = await supabaseClient
      .from("sessions")
      .select("*")
      .eq("user_id", state.authUser.id)
      .order("updated_at", { ascending: false });

    if (error) {
      showBanner("danger", `Could not load sessions: ${error.message}`);
      return;
    }
    state.sessions = data || [];
    renderSessionList();
  }

  async function selectSession(sessionId) {
    state.activeSessionId = sessionId;
    renderSessionList();

    const session = state.sessions.find((s) => s.id === sessionId);
    if (!session) return;

    els.topbarTitle.textContent = session.title || "Practice Session";
    els.stagePill.textContent = stageLabel(session.stage);
    els.stagePill.classList.remove("hidden");

    const turnsReq = supabaseClient
      .from("turns")
      .select("*")
      .eq("session_id", sessionId)
      .order("turn_index", { ascending: true });

    const stemReq = session.current_stem_id
      ? supabaseClient
          .from("question_stems")
          .select("*")
          .eq("id", session.current_stem_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null });

    const partsReq = session.current_stem_id
      ? supabaseClient
          .from("question_parts")
          .select("id, stem_id, part_label, part_order, topic_id, prompt_text, part_image_url, difficulty, marks")
          .eq("stem_id", session.current_stem_id)
          .order("part_order", { ascending: true })
      : Promise.resolve({ data: [], error: null });

    const [turnsRes, stemRes, partsRes] = await Promise.all([turnsReq, stemReq, partsReq]);
    if (turnsRes.error) {
      showBanner("danger", `Could not load messages: ${turnsRes.error.message}`);
      return;
    }

    state.activeTurns = turnsRes.data || [];
    state.activeStem = stemRes.data || null;
    state.activeParts = partsRes.data || [];
    renderThread();
    syncComposerLockState();
    scrollToBottom();
  }

  /* ---------- Rendering ---------- */

  function renderSessionList() {
    if (!state.sessions.length) {
      els.sessionList.innerHTML = `<div class="sidebar-empty">No sessions yet.</div>`;
      return;
    }

    els.sessionList.innerHTML = state.sessions
      .map((s) => {
        const activeClass = s.id === state.activeSessionId ? "active" : "";
        return `
          <button class="session-item ${activeClass}" type="button" data-session-id="${escapeHtml(s.id)}">
            <span class="session-item-title">${escapeHtml(s.title)}</span>
            <span class="session-item-meta">
              <span>${escapeHtml(s.paper)} · ${escapeHtml(stageLabel(s.stage))}</span>
              <span>${escapeHtml(formatShortDate(s.updated_at))}</span>
            </span>
          </button>
        `;
      })
      .join("");

    els.sessionList.querySelectorAll(".session-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-session-id");
        if (id) selectSession(id);
      });
    });
  }

  function renderOnboarding() {
    els.topbarTitle.textContent = `Session 1 · ${state.activePaper} Self-Check`;
    els.stagePill.textContent = "Self-Check";
    els.stagePill.classList.remove("hidden");

    const rowsHtml = state.topics
      .map((topic) => {
        const current = state.onboardingRatings[topic.id] ?? 5;
        const buttons = Array.from({ length: 11 }, (_, n) => {
          const sel = n === current ? "selected" : "";
          return `<button class="rating-pill ${sel}" type="button" data-topic="${escapeHtml(topic.id)}" data-val="${n}">${n}</button>`;
        }).join("");

        return `
          <div class="topic-rating-row">
            <div class="topic-rating-head">
              <div class="topic-rating-title">
                <span class="topic-rating-code">${escapeHtml(topic.code)}</span>
                ${escapeHtml(topic.name)}
              </div>
              <span class="topic-rating-val" id="rating-val-${escapeHtml(topic.id)}">${current} / 10</span>
            </div>
            <div class="rating-scale">${buttons}</div>
            <div class="scale-legend">
              <span>0 — know nothing</span>
              <span>10 — know everything</span>
            </div>
          </div>
        `;
      })
      .join("");

    els.threadInner.innerHTML = `
      <section class="onboarding-card">
        <h2>Session 1: Rate Your Confidence (${escapeHtml(state.activePaper)})</h2>
        <p>
          Before your first question, rate how confident you feel in each syllabus topic from 0 to 10.
          Your tutor uses this only as a starting point and updates your profile from your real working.
        </p>
        <div class="topic-rating-list">${rowsHtml}</div>
        <button id="submit-onboarding-btn" class="btn-primary" type="button">
          Save Ratings &amp; Start First Question
        </button>
      </section>
    `;

    els.threadInner.querySelectorAll(".rating-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const topicId = btn.getAttribute("data-topic");
        const val = Number(btn.getAttribute("data-val"));
        state.onboardingRatings[topicId] = val;
        const valEl = document.getElementById(`rating-val-${topicId}`);
        if (valEl) valEl.textContent = `${val} / 10`;
        btn.parentElement.querySelectorAll(".rating-pill").forEach((b) => {
          b.classList.toggle("selected", Number(b.getAttribute("data-val")) === val);
        });
      });
    });

    const submitBtn = document.getElementById("submit-onboarding-btn");
    if (submitBtn) {
      submitBtn.addEventListener("click", handleOnboardingSubmit);
    }
  }

  function renderQuestionCard(session) {
    if (!state.activeStem) return "";

    const priorByLabel = new Map();
    if (Array.isArray(session.prior_part_context)) {
      for (const item of session.prior_part_context) {
        if (item?.part_label) priorByLabel.set(item.part_label, item.outcome);
      }
    }

    const partsHtml = state.activeParts
      .map((p) => {
        const outcome = priorByLabel.get(p.part_label);
        if (outcome === "correct") {
          return `<span class="pill good">${escapeHtml(p.part_label)} ✓ ${p.marks}m</span>`;
        }
        if (outcome === "taught") {
          return `<span class="pill warn">${escapeHtml(p.part_label)} Solution</span>`;
        }
        const isCurrent = p.id === session.current_part_id && session.stage !== "summary" && session.stage !== "completed";
        return `<span class="pill ${isCurrent ? "accent" : ""}">${escapeHtml(p.part_label)} · ${p.marks}m</span>`;
      })
      .join("");

    const imgHtml = state.activeStem.question_image_url
      ? `
        <div class="question-img-frame">
          <img
            src="${escapeHtml(state.activeStem.question_image_url)}"
            alt="Past-paper question ${escapeHtml(state.activeStem.source_ref)}"
            class="zoomable-img"
          />
        </div>
      `
      : "";

    const diagramHtml =
      state.activeStem.diagram_url && state.activeStem.diagram_url !== state.activeStem.question_image_url
        ? `
          <div class="question-img-frame">
            <img
              src="${escapeHtml(state.activeStem.diagram_url)}"
              alt="Diagram for ${escapeHtml(state.activeStem.source_ref)}"
              class="zoomable-img"
            />
          </div>
        `
        : "";

    const textFallback =
      !state.activeStem.question_image_url && state.activeStem.prompt_text
        ? `<div class="question-text-fallback">${formatPlainToHtml(state.activeStem.prompt_text)}</div>`
        : "";

    return `
      <article class="question-card">
        <div class="question-meta">
          <span class="question-ref">${escapeHtml(state.activeStem.paper)} · ${escapeHtml(state.activeStem.source_ref)}</span>
          <div class="part-pills">${partsHtml}</div>
        </div>
        ${imgHtml}
        ${diagramHtml}
        ${textFallback}
      </article>
    `;
  }

  function renderThread() {
    if (!state.profile) {
      els.threadInner.innerHTML = "";
      return;
    }

    if (!state.profile.onboarding_completed) {
      renderOnboarding();
      return;
    }

    const session = state.sessions.find((s) => s.id === state.activeSessionId);
    if (!session) {
      els.topbarTitle.textContent = "MakingAstar";
      els.stagePill.classList.add("hidden");
      els.threadInner.innerHTML = `
        <div class="empty-state">
          <h2>Ready for a past-paper question?</h2>
          <p>Each session opens directly with a CAIE 9709 ${escapeHtml(state.activePaper)} question adapted to your current profile.</p>
          <button id="empty-start-btn" class="btn-primary" style="max-width:220px;" type="button">
            + Start New Session
          </button>
        </div>
      `;
      const btn = document.getElementById("empty-start-btn");
      if (btn) btn.addEventListener("click", handleNewSession);
      return;
    }

    const blocks = [];
    const qCard = renderQuestionCard(session);
    if (qCard) blocks.push(qCard);

    for (const turn of state.activeTurns) {
      if (turn.student_message) {
        blocks.push(`
          <div class="msg-row student">
            <div class="msg-bubble">${formatPlainToHtml(turn.student_message)}</div>
          </div>
        `);
      }

      const markPills = Array.isArray(turn.marks_breakdown)
        ? turn.marks_breakdown
            .map((m) => {
              const cls = m.earned ? "good" : "warn";
              const titleAttr = m.reason ? ` title="${escapeHtml(m.reason)}"` : "";
              return `<span class="pill ${cls}"${titleAttr}>${escapeHtml(m.code || m.mark || "M")} ${m.earned ? "✓" : "·"}</span>`;
            })
            .join("")
        : "";

      blocks.push(`
        <div class="msg-row tutor">
          <div class="msg-bubble">${formatPlainToHtml(turn.tutor_reply)}</div>
          <div class="msg-meta">
            <span>${escapeHtml(stageLabel(turn.stage_after))}</span>
            ${markPills}
          </div>
        </div>
      `);
    }

    if (session.stage === "summary") {
      blocks.push(`
        <div class="next-step-bar">
          <span class="next-step-bar-text">Ready for your next ${escapeHtml(session.paper)} question?</span>
          <div class="next-step-actions">
            <button id="finish-session-inline-btn" class="btn-ghost" type="button">Finish Session</button>
            <button id="next-question-btn" class="btn-inline-primary" type="button">Next Question →</button>
          </div>
        </div>
      `);
    }

    if (session.summary_markdown) {
      blocks.push(`
        <div class="msg-row tutor">
          <div class="msg-bubble">${formatPlainToHtml(session.summary_markdown)}</div>
          <div class="msg-meta"><span class="pill accent">Session Summary</span></div>
        </div>
      `);
    }

    els.threadInner.innerHTML = blocks.join("");
    renderMath(els.threadInner);

    const nextQBtn = document.getElementById("next-question-btn");
    if (nextQBtn) nextQBtn.addEventListener("click", handleNextQuestion);
    const finInlineBtn = document.getElementById("finish-session-inline-btn");
    if (finInlineBtn) finInlineBtn.addEventListener("click", handleEndSession);

    els.threadInner.querySelectorAll(".zoomable-img").forEach((img) => {
      img.addEventListener("click", () => {
        els.lightboxImg.src = img.src;
        els.lightbox.classList.remove("hidden");
      });
    });
  }

  function scrollToBottom() {
    els.threadScroll.scrollTop = els.threadScroll.scrollHeight;
  }

  /* ---------- Edge Function Calls (Wired for Step 3+) ---------- */

  async function invokeTutorFunction(payload) {
    const { data, error } = await supabaseClient.functions.invoke(CFG.TURN_FUNCTION_NAME, {
      body: payload,
    });
    if (error) {
      if (error.context && typeof error.context.json === "function") {
        try {
          const body = await error.context.json();
          if (body?.profile) {
            state.profile = { ...state.profile, ...body.profile };
            syncComposerLockState();
          }
          if (body?.error) {
            throw new Error(body.error);
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && parseErr.message && parseErr !== error) {
            throw parseErr;
          }
        }
      }
      const msg = error.message || "";
      if (msg.includes("Failed to send a request") || msg.includes("404") || msg.includes("FunctionsFetchError")) {
        throw new Error(
          `Edge Function '${CFG.TURN_FUNCTION_NAME}' is unreachable.`
        );
      }
      throw new Error(msg || "Tutor request failed.");
    }
    return data;
  }

  async function handleOnboardingSubmit() {
    if (state.sending) return;
    state.sending = true;
    syncComposerLockState();
    showBanner("info", "Saving self-assessment and selecting your first question...");
    try {
      const res = await invokeTutorFunction({
        action: "submit_onboarding",
        paper: state.activePaper,
        ratings: state.onboardingRatings,
      });
      showBanner(null, "");
      await loadProfileAndData();
      if (res?.session_id) {
        await selectSession(res.session_id);
      }
    } catch (err) {
      showBanner("info", err.message);
    } finally {
      state.sending = false;
      syncComposerLockState();
    }
  }

  async function handleNewSession() {
    if (state.sending || isCooldownActive()) return;
    state.sending = true;
    syncComposerLockState();
    showBanner("info", "Starting a new session...");
    try {
      const res = await invokeTutorFunction({
        action: "start_session",
        paper: state.activePaper,
      });
      showBanner(null, "");
      await loadSessions();
      if (res?.session_id) {
        await selectSession(res.session_id);
      }
    } catch (err) {
      showBanner("info", err.message);
    } finally {
      state.sending = false;
      syncComposerLockState();
    }
  }

  async function handleNextQuestion() {
    if (state.sending || !state.activeSessionId || isCooldownActive()) return;
    state.sending = true;
    syncComposerLockState();
    showBanner("info", "Selecting your next question...");
    try {
      await invokeTutorFunction({
        action: "next_question",
        session_id: state.activeSessionId,
      });
      showBanner(null, "");
      await loadSessions();
      await selectSession(state.activeSessionId);
    } catch (err) {
      showBanner("info", err.message);
    } finally {
      state.sending = false;
      syncComposerLockState();
    }
  }

  async function handleEndSession() {
    if (state.sending || !state.activeSessionId) return;
    state.sending = true;
    syncComposerLockState();
    showBanner("info", "Building session summary...");
    try {
      await invokeTutorFunction({
        action: "end_session",
        session_id: state.activeSessionId,
      });
      showBanner(null, "");
      await loadSessions();
      await selectSession(state.activeSessionId);
    } catch (err) {
      showBanner("info", err.message);
    } finally {
      state.sending = false;
      syncComposerLockState();
    }
  }

  async function handleSendTurn(event) {
    event.preventDefault();
    const text = els.composerInput.value.trim();
    if (!text || text.length > CFG.MAX_MESSAGE_LENGTH || state.sending || !state.activeSessionId) {
      return;
    }

    state.sending = true;
    syncComposerLockState();
    try {
      const res = await invokeTutorFunction({
        action: "send_turn",
        session_id: state.activeSessionId,
        message: text,
      });
      els.composerInput.value = "";
      updateComposerMetrics();
      if (res?.profile) {
        state.profile = { ...state.profile, ...res.profile };
      }
      await loadSessions();
      await selectSession(state.activeSessionId);
    } catch (err) {
      showBanner("info", err.message);
    } finally {
      state.sending = false;
      syncComposerLockState();
    }
  }

  /* ---------- Composer, MathLive, & KaTeX Preview ---------- */

  function updateComposerMetrics() {
    const val = els.composerInput.value;
    const len = val.length;
    els.charCount.textContent = `${len} / ${CFG.MAX_MESSAGE_LENGTH}`;
    els.charCount.classList.toggle("near-limit", len > CFG.MAX_MESSAGE_LENGTH * 0.85);

    // Auto-grow textarea
    els.composerInput.style.height = "auto";
    els.composerInput.style.height = `${Math.min(180, Math.max(44, els.composerInput.scrollHeight))}px`;

    // Live KaTeX preview when input contains $ or \(
    if (val.includes("$") || val.includes("\\(") || val.includes("\\[")) {
      els.katexPreview.classList.remove("hidden");
      els.katexPreviewBody.innerHTML = formatPlainToHtml(val);
      renderMath(els.katexPreviewBody);
    } else {
      els.katexPreview.classList.add("hidden");
      els.katexPreviewBody.innerHTML = "";
    }

    syncComposerLockState();
  }

  function insertIntoTextarea(snippet) {
    const el = els.composerInput;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const before = el.value.slice(0, start);
    const after = el.value.slice(end);
    const spacerBefore = before.length && !before.endsWith(" ") && !before.endsWith("\n") ? " " : "";
    const spacerAfter = after.length && !after.startsWith(" ") && !after.startsWith("\n") ? " " : "";
    const inserted = `${spacerBefore}${snippet}${spacerAfter}`;
    el.value = before + inserted + after;
    const nextPos = start + inserted.length;
    el.focus();
    el.setSelectionRange(nextPos, nextPos);
    updateComposerMetrics();
  }

  /* ---------- Auth Events ---------- */

  function toAuthEmail(rawInput) {
    const trimmed = rawInput.trim().toLowerCase();
    if (!trimmed) return "";
    return trimmed.includes("@") ? trimmed : `${trimmed}@${CFG.LOGIN_DOMAIN}`;
  }

  async function handleLogin(event) {
    event.preventDefault();
    els.loginError.classList.add("hidden");
    const email = toAuthEmail(els.loginUsername.value);
    const password = els.loginPassword.value;
    if (!email || !password) return;

    els.loginBtn.disabled = true;
    els.loginBtn.textContent = "Signing in...";
    try {
      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) {
        els.loginError.textContent = "Invalid username or password. Check your printed slip.";
        els.loginError.classList.remove("hidden");
      }
    } finally {
      els.loginBtn.disabled = false;
      els.loginBtn.textContent = "Sign in";
    }
  }

  async function handleSignOut() {
    await supabaseClient.auth.signOut();
  }

  /* ---------- Winter Wonderland Login Snowfall ---------- */

  const snowCtrl = {
    rafId: null,
    flakes: [],
    width: 0,
    height: 0,
    resizeBound: false,
  };

  function resizeSnowCanvas() {
    const canvas = document.getElementById("snow-canvas");
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    snowCtrl.width = w;
    snowCtrl.height = h;
  }

  function initSnowFlakes() {
    const count = Math.min(155, Math.max(85, Math.round((window.innerWidth * window.innerHeight) / 10000)));
    const flakes = [];
    for (let i = 0; i < count; i++) {
      const layer = i % 9 === 0 ? 2 : i % 3 === 0 ? 1 : 0; // 0=far crisp, 1=mid soft, 2=near bokeh
      const warmTint = layer === 2 && i % 18 === 0;
      flakes.push({
        x: Math.random() * snowCtrl.width,
        y: Math.random() * snowCtrl.height,
        r: layer === 2 ? 2.8 + Math.random() * 2.3 : layer === 1 ? 1.7 + Math.random() * 1.3 : 0.9 + Math.random() * 0.95,
        vy: layer === 2 ? 0.7 + Math.random() * 0.45 : layer === 1 ? 0.42 + Math.random() * 0.35 : 0.22 + Math.random() * 0.26,
        vx: (Math.random() - 0.5) * 0.24,
        swayAmp: layer === 2 ? 0.48 : layer === 1 ? 0.32 : 0.16,
        swayFreq: 0.004 + Math.random() * 0.008,
        phase: Math.random() * Math.PI * 2,
        alpha: layer === 2 ? 0.46 + Math.random() * 0.28 : layer === 1 ? 0.62 + Math.random() * 0.32 : 0.42 + Math.random() * 0.36,
        layer,
        warmTint,
      });
    }
    snowCtrl.flakes = flakes;
  }

  function drawSnowFrame(ctx, advance) {
    ctx.clearRect(0, 0, snowCtrl.width, snowCtrl.height);
    for (const f of snowCtrl.flakes) {
      if (advance) {
        f.phase += f.swayFreq;
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.phase) * f.swayAmp;
        if (f.y > snowCtrl.height + 10) {
          f.y = -8;
          f.x = Math.random() * snowCtrl.width;
        }
        if (f.x < -10) f.x = snowCtrl.width + 10;
        if (f.x > snowCtrl.width + 10) f.x = -10;
      }

      if (f.layer === 2) {
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 2.1);
        const rgb = f.warmTint ? "255, 232, 188" : "240, 248, 255";
        grad.addColorStop(0, `rgba(${rgb}, ${f.alpha})`);
        grad.addColorStop(0.55, `rgba(${rgb}, ${f.alpha * 0.4})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * 2.1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(244, 249, 255, ${f.alpha})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function startAuthSnow() {
    const canvas = document.getElementById("snow-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    resizeSnowCanvas();
    if (!snowCtrl.flakes.length) initSnowFlakes();

    if (!snowCtrl.resizeBound) {
      snowCtrl.resizeBound = true;
      window.addEventListener("resize", () => {
        if (els.authScreen.classList.contains("hidden")) return;
        resizeSnowCanvas();
        initSnowFlakes();
      });
    }

    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      drawSnowFrame(ctx, false);
      return;
    }

    if (snowCtrl.rafId) return;
    const tick = () => {
      if (els.authScreen.classList.contains("hidden")) {
        snowCtrl.rafId = null;
        return;
      }
      drawSnowFrame(ctx, true);
      snowCtrl.rafId = window.requestAnimationFrame(tick);
    };
    snowCtrl.rafId = window.requestAnimationFrame(tick);
  }

  function stopAuthSnow() {
    if (snowCtrl.rafId) {
      window.cancelAnimationFrame(snowCtrl.rafId);
      snowCtrl.rafId = null;
    }
  }

  function showSignedOut() {
    state.authUser = null;
    state.profile = null;
    state.sessions = [];
    state.activeSessionId = null;
    if (state.cooldownTimer) clearInterval(state.cooldownTimer);
    els.appShell.classList.add("hidden");
    els.authScreen.classList.remove("hidden");
    els.loginPassword.value = "";
    startAuthSnow();
  }

  async function showSignedIn(user) {
    state.authUser = user;
    stopAuthSnow();
    els.authScreen.classList.add("hidden");
    els.appShell.classList.remove("hidden");
    await loadProfileAndData();
  }

  /* ---------- Event Wiring ---------- */

  els.loginForm.addEventListener("submit", handleLogin);
  els.signoutBtn.addEventListener("click", handleSignOut);
  els.newSessionBtn.addEventListener("click", handleNewSession);
  els.endSessionBtn.addEventListener("click", handleEndSession);
  els.composerForm.addEventListener("submit", handleSendTurn);

  els.toggleSidebarBtn.addEventListener("click", () => {
    els.appShell.classList.toggle("sidebar-collapsed");
  });

  els.paperSelect.addEventListener("change", async () => {
    state.activePaper = els.paperSelect.value;
    await loadTopics();
    renderThread();
  });

  els.composerInput.addEventListener("input", updateComposerMetrics);
  els.composerInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!els.sendBtn.disabled) {
        els.composerForm.requestSubmit();
      }
    }
  });

  els.mathToggleBtn.addEventListener("click", () => {
    const isHidden = els.mathDrawer.classList.toggle("hidden");
    els.mathToggleBtn.classList.toggle("active", !isHidden);
    if (!isHidden && els.mathField) {
      els.mathField.focus();
    }
  });

  els.mathDrawer.querySelectorAll(".math-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const latex = chip.getAttribute("data-latex");
      if (latex && els.mathField && typeof els.mathField.executeCommand === "function") {
        els.mathField.executeCommand(["insert", latex]);
        els.mathField.focus();
      }
    });
  });

  els.mathClearBtn.addEventListener("click", () => {
    if (els.mathField) {
      els.mathField.value = "";
      els.mathField.focus();
    }
  });

  els.mathInsertBtn.addEventListener("click", () => {
    const latex = (els.mathField?.value || "").trim();
    if (!latex) return;
    insertIntoTextarea(`$${latex}$`);
    els.mathField.value = "";
  });

  els.lightbox.addEventListener("click", () => {
    els.lightbox.classList.add("hidden");
    els.lightboxImg.src = "";
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !els.lightbox.classList.contains("hidden")) {
      els.lightbox.classList.add("hidden");
      els.lightboxImg.src = "";
    }
  });

  /* ---------- Bootstrap Auth Session ---------- */

  // Start gentle winter snowfall immediately on initial paint (stops automatically upon sign-in)
  if (!els.authScreen.classList.contains("hidden")) {
    startAuthSnow();
  }

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      if (!state.authUser || state.authUser.id !== session.user.id) {
        showSignedIn(session.user);
      }
    } else {
      showSignedOut();
    }
  });

  (async () => {
    const { data } = await supabaseClient.auth.getSession();
    if (data?.session?.user) {
      await showSignedIn(data.session.user);
    } else {
      showSignedOut();
    }
  })();
})();
