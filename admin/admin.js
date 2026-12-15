(() => {
  "use strict";

  const SUPABASE_URL = "https://fozygymcsxrqtrudtgjw.supabase.co";
  const PUBLISHABLE_KEY = "sb_publishable_aK2nXGTdI5D4Wp-12e6SxQ_xX4h5e4a";
  const LOGIN_DOMAIN = "makingastar.invalid";

  const sb = window.supabase.createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  const state = {
    profiles: [],
    topics: [],
    flaggedTurns: [],
    questionFlags: [],
    markAdjustments: [],
    tutorQuestions: [],
    budget: null,
    stems: [],
    allStemsById: new Map(),
    parts: [],
    secretCount: 0,
    telemetry: { turns: 0, promptTokens: 0, completionTokens: 0, leaks: 0 },
    localNameByUsername: new Map(), // Strictly in-memory from local .private/roster_map.csv
    selectedUserId: null,
    selectedSessions: [],
  };

  const els = {
    authWrap: document.getElementById("auth-wrap"),
    loginForm: document.getElementById("login-form"),
    loginUsername: document.getElementById("login-username"),
    loginPassword: document.getElementById("login-password"),
    loginBtn: document.getElementById("login-btn"),
    loginError: document.getElementById("login-error"),
    dashboard: document.getElementById("dashboard"),
    globalNotice: document.getElementById("global-notice"),
    rosterStatus: document.getElementById("roster-status"),
    rosterFileInput: document.getElementById("roster-file-input"),
    refreshBtn: document.getElementById("refresh-btn"),
    signoutBtn: document.getElementById("signout-btn"),

    kpiFlags: document.getElementById("kpi-flags"),
    kpiLocked: document.getElementById("kpi-locked"),
    kpiBudget: document.getElementById("kpi-budget"),
    kpiBank: document.getElementById("kpi-bank"),

    flagsTbody: document.getElementById("flags-tbody"),
    qflagsFilter: document.getElementById("qflags-filter"),
    qflagsFeedback: document.getElementById("qflags-feedback"),
    qflagsTbody: document.getElementById("qflags-tbody"),
    selfmarksFilter: document.getElementById("selfmarks-filter"),
    selfmarksFlagBanner: document.getElementById("selfmarks-flag-banner"),
    selfmarksTbody: document.getElementById("selfmarks-tbody"),
    tutorPaperFilter: document.getElementById("tutor-paper-filter"),
    tutorTopicSummary: document.getElementById("tutor-topic-summary"),
    tutorTbody: document.getElementById("tutor-tbody"),
    clearAllCooldownsBtn: document.getElementById("clear-all-cooldowns-btn"),
    studentFilter: document.getElementById("student-filter"),
    studentsTbody: document.getElementById("students-tbody"),

    studentDrawer: document.getElementById("student-drawer"),
    drawerTitle: document.getElementById("drawer-title"),
    drawerSub: document.getElementById("drawer-sub"),
    drawerCloseBtn: document.getElementById("drawer-close-btn"),
    drawerMasteryTbody: document.getElementById("drawer-mastery-tbody"),
    drawerErrorsTbody: document.getElementById("drawer-errors-tbody"),
    drawerSessionSelect: document.getElementById("drawer-session-select"),
    drawerTurnsList: document.getElementById("drawer-turns-list"),

    budgetEnabledPill: document.getElementById("budget-enabled-pill"),
    budgetSummaryLine: document.getElementById("budget-summary-line"),
    budgetProgressFill: document.getElementById("budget-progress-fill"),
    budgetCapInput: document.getElementById("budget-cap-input"),
    saveBudgetBtn: document.getElementById("save-budget-btn"),
    toggleBudgetBtn: document.getElementById("toggle-budget-btn"),
    usageTelemetry: document.getElementById("usage-telemetry"),

    bankTbody: document.getElementById("bank-tbody"),
  };

  function esc(val) {
    return String(val ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function renderMath(el) {
    if (!el || typeof window.renderMathInElement !== "function") return;
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
        ],
        throwOnError: false,
      });
    } catch (_e) { /* keep readable */ }
  }

  function showNotice(msg) {
    if (!msg) {
      els.globalNotice.classList.add("hidden");
      els.globalNotice.textContent = "";
      return;
    }
    els.globalNotice.textContent = msg;
    els.globalNotice.classList.remove("hidden");
  }

  function effectiveStrikes(profile) {
    if (!profile.strike_count || profile.strike_count <= 0 || !profile.last_strike_at) return 0;
    const days = Math.max(0, Math.floor((Date.now() - Date.parse(profile.last_strike_at)) / 86_400_000));
    return Math.max(0, profile.strike_count - days);
  }

  function formatStudentLabel(profile) {
    if (!profile) return "Unknown";
    const localName = state.localNameByUsername.get(profile.username);
    return localName ? `${localName} (${profile.username})` : `${profile.display_label} (${profile.username})`;
  }

  function formatDateTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
  }

  /* ---------- Data Loading ---------- */

  async function fetchAllPages(buildQuery) {
    const out = [];
    const pageSize = 1000;
    for (let from = 0; from < 20000; from += pageSize) {
      const { data, error } = await buildQuery().range(from, from + pageSize - 1);
      if (error) return { data: null, error };
      const rows = data || [];
      out.push(...rows);
      if (rows.length < pageSize) break;
    }
    return { data: out, error: null };
  }

  async function loadAllData() {
    showNotice("");
    const [profRes, topicsRes, flagsRes, qflagsRes, markAdjRes, tutorQRes, budgetRes, stemsRes, partsRes, secretsRes, teleRes] =
      await Promise.all([
        sb.from("profiles").select("*").order("username", { ascending: true }),
        sb.from("topics").select("*").order("paper", { ascending: true }).order("sort_order", { ascending: true }),
        sb.from("turns").select("*").eq("is_flagged", true).neq("verdict", "system").order("created_at", { ascending: false }).limit(200),
        sb.from("question_flags").select("*").order("created_at", { ascending: false }).limit(200),
        sb.from("mark_adjustments").select("*").order("created_at", { ascending: false }).limit(300),
        sb.from("tutor_questions").select("*").order("created_at", { ascending: false }).limit(300),
        sb.from("tutor_budget").select("*").eq("id", true).maybeSingle(),
        fetchAllPages(() => sb.from("question_stems").select("id, paper, source_ref, total_marks, active, question_image_url").order("id", { ascending: true })),
        fetchAllPages(() => sb.from("question_parts").select("id, stem_id, topic_id, difficulty, marks").order("id", { ascending: true })),
        sb.from("question_part_secrets").select("part_id", { count: "exact", head: true }),
        sb.from("turns").select("prompt_tokens, completion_tokens, leak_detected").neq("verdict", "system").limit(2000),
      ]);

    const firstErr = [profRes, topicsRes, flagsRes, qflagsRes, markAdjRes, tutorQRes, budgetRes, stemsRes, partsRes, secretsRes, teleRes]
      .find((r) => r.error)?.error;
    if (firstErr) {
      showNotice(`Query error: ${firstErr.message}`);
      return;
    }

    state.profiles = profRes.data || [];
    state.topics = topicsRes.data || [];
    state.flaggedTurns = flagsRes.data || [];
    state.questionFlags = qflagsRes.data || [];
    state.markAdjustments = markAdjRes.data || [];
    state.tutorQuestions = tutorQRes.data || [];
    state.budget = budgetRes.data || null;
    const allStems = stemsRes.data || [];
    state.allStemsById = new Map(allStems.map((s) => [s.id, s]));
    state.stems = allStems.filter((s) => s.active);
    state.parts = partsRes.data || [];
    state.secretCount = secretsRes.count ?? 0;

    let promptTokens = 0;
    let completionTokens = 0;
    let leaks = 0;
    for (const row of teleRes.data || []) {
      promptTokens += Number(row.prompt_tokens ?? 0);
      completionTokens += Number(row.completion_tokens ?? 0);
      if (row.leak_detected) leaks += 1;
    }
    state.telemetry = {
      turns: (teleRes.data || []).length,
      promptTokens,
      completionTokens,
      leaks,
    };

    renderKPIs();
    renderFlags();
    renderQuestionFlags();
    renderMarkAdjustments();
    renderTutorQuestions();
    renderStudents();
    renderBudget();
    renderBank();
  }

  function renderKPIs() {
    els.kpiFlags.textContent = String(state.flaggedTurns.length);

    const students = state.profiles.filter((p) => p.role === "student");
    const lockedCount = students.filter((p) => p.is_locked).length;
    const cooldownCount = students.filter(
      (p) => !p.is_locked && p.cooldown_until && Date.parse(p.cooldown_until) > Date.now()
    ).length;
    els.kpiLocked.textContent = `${lockedCount} locked · ${cooldownCount} cooldown`;

    if (state.budget) {
      const used = (Number(state.budget.used_micro_rmb) / 1e6).toFixed(3);
      const cap = (Number(state.budget.cap_micro_rmb) / 1e6).toFixed(2);
      els.kpiBudget.textContent = `¥${used} / ¥${cap}`;
    }

    els.kpiBank.textContent = `${state.stems.length} stems · ${state.parts.length} parts`;
  }

  function renderFlags() {
    const profileById = new Map(state.profiles.map((p) => [p.id, p]));
    const stemById = state.allStemsById;

    if (!state.flaggedTurns.length) {
      els.flagsTbody.innerHTML = `<tr><td colspan="6" class="muted">No flagged misuse turns recorded.</td></tr>`;
      return;
    }

    els.flagsTbody.innerHTML = state.flaggedTurns
      .map((t) => {
        const prof = profileById.get(t.user_id);
        const stem = stemById.get(t.stem_id);
        return `
          <tr>
            <td class="mono">${esc(formatDateTime(t.created_at))}</td>
            <td>${esc(formatStudentLabel(prof))}</td>
            <td><span class="pill danger">${esc(t.flag_reason || t.verdict)}</span></td>
            <td class="mono">${esc(stem?.source_ref || t.stem_id || "—")}</td>
            <td>
              <div>${esc(t.student_message)}</div>
              <div class="faint" style="margin-top:4px;">Redirect: ${esc(t.tutor_reply)}</div>
            </td>
            <td>
              <button class="btn sm" data-inspect="${esc(t.user_id)}" type="button">Inspect</button>
              <button class="btn sm good" data-unlock="${esc(t.user_id)}" type="button">Reset</button>
            </td>
          </tr>
        `;
      })
      .join("");

    wireActionButtons(els.flagsTbody);
  }

  function renderQuestionFlags() {
    if (!els.qflagsTbody) return;
    const profileById = new Map(state.profiles.map((p) => [p.id, p]));
    const filter = els.qflagsFilter ? els.qflagsFilter.value : "OPEN";

    const filtered = state.questionFlags.filter((f) => {
      if (filter === "OPEN") return f.status === "open";
      if (filter === "DEACTIVATED") return f.status === "deactivated";
      if (filter === "DISMISSED") return f.status === "dismissed";
      return true;
    });

    if (!filtered.length) {
      const emptyMsg =
        filter === "OPEN"
          ? "All caught up — no open flagged questions waiting for review."
          : "No flagged questions match this filter.";
      els.qflagsTbody.innerHTML = `<tr><td colspan="7" class="muted">${emptyMsg}</td></tr>`;
      return;
    }

    els.qflagsTbody.innerHTML = filtered
      .map((f) => {
        const prof = profileById.get(f.user_id);
        const stem = state.allStemsById.get(f.stem_id);
        const reasonPill = f.reason === "diagram_question"
          ? `<span class="pill accent">Diagram</span>`
          : `<span class="pill warn">Not in syllabus</span>`;
        const refText = stem?.source_ref || f.stem_id;
        const refCell = stem?.question_image_url
          ? `<a href="${esc(stem.question_image_url)}" target="_blank" rel="noopener" class="mono">${esc(refText)} ↗</a>`
          : `<span class="mono">${esc(refText)}</span>`;
        const isKeptOut = !stem?.active && f.status === "deactivated";
        const isReenabled = Boolean(stem?.active) && f.status === "dismissed";
        const poolBadge = isReenabled
          ? `<span class="pill good">Re-enabled in pool</span>`
          : isKeptOut
          ? `<span class="pill danger">Kept Out (Confirmed)</span>`
          : stem?.active
          ? `<span class="pill good">Active in pool</span>`
          : `<span class="pill warn">Needs Review (Quarantined)</span>`;
        return `
          <tr>
            <td class="mono">${esc(formatDateTime(f.created_at))}</td>
            <td>${esc(formatStudentLabel(prof))}</td>
            <td>${reasonPill}</td>
            <td>${refCell}</td>
            <td>${esc(f.student_note || "—")}</td>
            <td>${poolBadge}</td>
            <td style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn sm good" data-reenable-stem="${esc(f.stem_id)}" type="button" ${isReenabled ? "disabled" : ""}>Re-enable in Pool</button>
              <button class="btn sm" data-deactivate-stem="${esc(f.stem_id)}" type="button" ${isKeptOut ? "disabled" : ""}>${isKeptOut ? "Kept Out ✓" : "Keep Out"}</button>
            </td>
          </tr>
        `;
      })
      .join("");

    els.qflagsTbody.querySelectorAll("[data-reenable-stem]").forEach((btn) => {
      btn.addEventListener("click", () => reviewFlaggedStem(btn.getAttribute("data-reenable-stem"), true, btn));
    });
    els.qflagsTbody.querySelectorAll("[data-deactivate-stem]").forEach((btn) => {
      btn.addEventListener("click", () => reviewFlaggedStem(btn.getAttribute("data-deactivate-stem"), false, btn));
    });
  }

  function formatDurationShort(sec) {
    if (sec == null || !Number.isFinite(Number(sec))) return "—";
    const s = Math.max(0, Math.round(Number(sec)));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem ? `${m}m ${rem}s` : `${m}m`;
  }

  function renderMarkAdjustments() {
    if (!els.selfmarksTbody || !els.selfmarksFlagBanner) return;
    const filter = els.selfmarksFilter ? els.selfmarksFilter.value : "ALL";
    const profileById = new Map(state.profiles.map((p) => [p.id, p]));
    const topicById = new Map(state.topics.map((t) => [t.id, t]));

    // Highlight students with rapid high-score streaks
    const flaggedByUser = new Map();
    for (const a of state.markAdjustments) {
      if (a.rapid_streak_flagged) {
        flaggedByUser.set(a.user_id, (flaggedByUser.get(a.user_id) || 0) + 1);
      }
    }
    if (flaggedByUser.size === 0) {
      els.selfmarksFlagBanner.innerHTML = `<span class="faint">No rapid high-score streaks flagged.</span>`;
    } else {
      els.selfmarksFlagBanner.innerHTML = [...flaggedByUser.entries()]
        .map(([uid, cnt]) => {
          const prof = profileById.get(uid);
          return `<span class="pill danger">⚑ Rapid High-Score Streak: ${esc(formatStudentLabel(prof))} (${cnt}x)</span>`;
        })
        .join("");
    }

    const rows = state.markAdjustments.filter((a) => filter === "ALL" || a.rapid_streak_flagged || a.is_rapid_high_score);
    if (!rows.length) {
      els.selfmarksTbody.innerHTML = `<tr><td colspan="7" class="muted">No self-mark edits recorded yet.</td></tr>`;
      return;
    }

    els.selfmarksTbody.innerHTML = rows
      .map((a) => {
        const prof = profileById.get(a.user_id);
        const stem = state.allStemsById.get(a.stem_id);
        const topic = topicById.get(a.topic_id);
        const deltaStr = a.delta_marks > 0 ? `+${a.delta_marks}` : `${a.delta_marks}`;
        const deltaCls = a.delta_marks > 0 ? "warn" : a.delta_marks < 0 ? "accent" : "good";
        const statusPill = a.rapid_streak_flagged
          ? `<span class="pill danger">⚑ Rapid High-Score Streak</span>`
          : a.is_rapid_high_score
          ? `<span class="pill warn">Fast High Score</span>`
          : `<span class="pill good">Normal Pace</span>`;
        return `
          <tr>
            <td class="mono">${esc(formatDateTime(a.created_at))}</td>
            <td>${esc(formatStudentLabel(prof))}</td>
            <td>
              <div class="mono">${esc(stem?.source_ref || a.stem_id)}</div>
              <div class="faint">${esc(topic?.name || a.topic_id || "")}</div>
            </td>
            <td>
              <strong>Master: ${a.student_marks}/${a.max_marks}</strong>
              <div class="faint">AI: ${a.ai_marks}/${a.max_marks} <span class="pill ${deltaCls}">${esc(deltaStr)}</span></div>
            </td>
            <td class="mono">
              ${esc(formatDurationShort(a.elapsed_seconds))}
              <div class="faint">expected ~${esc(formatDurationShort(a.expected_seconds))}</div>
            </td>
            <td>${statusPill}</td>
            <td>
              <div>${esc(a.student_note || "—")}</div>
              <button class="btn sm" style="margin-top:4px;" data-inspect="${esc(a.user_id)}" type="button">Inspect</button>
            </td>
          </tr>
        `;
      })
      .join("");

    wireActionButtons(els.selfmarksTbody);
  }

  function renderTutorQuestions() {
    if (!els.tutorTbody || !els.tutorTopicSummary) return;
    const filter = els.tutorPaperFilter ? els.tutorPaperFilter.value : "ALL";
    const profileById = new Map(state.profiles.map((p) => [p.id, p]));
    const topicById = new Map(state.topics.map((t) => [t.id, t]));

    const rows = state.tutorQuestions.filter((q) => filter === "ALL" || q.paper === filter);

    // Build top-asked topic summary chips so Blake can spot whole-class misconceptions immediately
    const topicCounts = new Map();
    const topicUniqueStudents = new Map();
    for (const q of rows) {
      if (q.is_flagged) continue;
      const tid = q.topic_id || "unknown";
      topicCounts.set(tid, (topicCounts.get(tid) || 0) + 1);
      if (!topicUniqueStudents.has(tid)) topicUniqueStudents.set(tid, new Set());
      topicUniqueStudents.get(tid).add(q.user_id);
    }

    const sortedTopics = [...topicCounts.entries()].sort((a, b) => b[1] - a[1]);
    if (sortedTopics.length === 0) {
      els.tutorTopicSummary.innerHTML = `<span class="faint">No Ask Tutor questions logged yet for this filter.</span>`;
    } else {
      els.tutorTopicSummary.innerHTML = sortedTopics
        .map(([tid, cnt]) => {
          const t = topicById.get(tid);
          const label = t ? `${t.paper} · ${t.name}` : tid;
          const stuCnt = topicUniqueStudents.get(tid)?.size || 1;
          return `<span class="pill accent">${esc(label)}: <strong>${cnt}</strong> (${stuCnt} student${stuCnt === 1 ? "" : "s"})</span>`;
        })
        .join("");
    }

    if (!rows.length) {
      els.tutorTbody.innerHTML = `<tr><td colspan="5" class="muted">No Ask Tutor exchanges recorded yet.</td></tr>`;
      return;
    }

    const kindLabel = (k) => {
      if (k === "explain_concept") return "Explain concept";
      if (k === "similar_example") return "Similar example";
      if (k === "how_to_start") return "How to start";
      return "Custom question";
    };

    els.tutorTbody.innerHTML = rows
      .map((q) => {
        const prof = profileById.get(q.user_id);
        const topic = topicById.get(q.topic_id);
        const stem = state.allStemsById.get(q.stem_id);
        const pillCls = q.is_flagged ? "danger" : q.quick_prompt_kind === "custom" ? "accent" : "good";
        const typeText = q.is_flagged ? `Flagged: ${q.verdict}` : kindLabel(q.quick_prompt_kind);
        return `
          <tr>
            <td class="mono">${esc(formatDateTime(q.created_at))}</td>
            <td>${esc(formatStudentLabel(prof))}</td>
            <td>
              <div>${esc(topic ? `${topic.paper} · ${topic.name}` : q.topic_id || "—")}</div>
              <div class="faint mono">${esc(stem?.source_ref || q.stem_id || "")}</div>
            </td>
            <td><span class="pill ${pillCls}">${esc(typeText)}</span></td>
            <td>
              <div><strong>Q:</strong> ${esc(q.student_question)}</div>
              <details style="margin-top:4px;">
                <summary class="faint" style="cursor:pointer;">Show tutor explanation</summary>
                <div class="tutor-admin-reply" style="margin-top:6px;white-space:pre-wrap;font-size:12.5px;line-height:1.5;">${esc(q.tutor_reply)}</div>
              </details>
            </td>
          </tr>
        `;
      })
      .join("");

    renderMath(els.tutorTbody);
  }

  async function reviewFlaggedStem(stemId, reactivate, triggerBtn = null) {
    if (!stemId) return;
    const stemRef = state.allStemsById.get(stemId)?.source_ref || stemId;
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = "Saving...";
    }
    const [stemRes, flagRes] = await Promise.all([
      sb.from("question_stems").update({ active: Boolean(reactivate) }).eq("id", stemId),
      sb
        .from("question_flags")
        .update({ status: reactivate ? "dismissed" : "deactivated" })
        .eq("stem_id", stemId),
    ]);
    if (stemRes.error || flagRes.error) {
      showNotice(`Failed to update stem ${stemRef}: ${(stemRes.error || flagRes.error).message}`);
      await loadAllData();
      return;
    }
    if (els.qflagsFeedback) {
      els.qflagsFeedback.textContent = reactivate
        ? `✓ Re-enabled ${stemRef} in the active question pool.`
        : `✓ Confirmed ${stemRef} kept out of the question pool (deactivated).`;
    }
    await loadAllData();
  }

  async function clearAllActiveCooldowns() {
    const penalized = state.profiles.filter(
      (p) => p.role === "student" && (p.is_locked || p.strike_count > 0 || p.cooldown_until)
    );
    if (!penalized.length) return;
    const { error } = await sb
      .from("profiles")
      .update({ strike_count: 0, last_strike_at: null, cooldown_until: null, is_locked: false })
      .in("id", penalized.map((p) => p.id));
    if (error) {
      showNotice(`Failed to clear cooldowns: ${error.message}`);
      return;
    }
    await loadAllData();
  }

  function renderStudents() {
    const filter = els.studentFilter.value;
    const students = state.profiles.filter((p) => {
      if (p.role !== "student") return false;
      if (filter === "P1") return p.course === "P1";
      if (filter === "P3") return p.course === "P3";
      if (filter === "PENALIZED") {
        return p.is_locked || effectiveStrikes(p) > 0 || (p.cooldown_until && Date.parse(p.cooldown_until) > Date.now());
      }
      return true;
    });

    if (!students.length) {
      els.studentsTbody.innerHTML = `<tr><td colspan="6" class="muted">No matching students.</td></tr>`;
      return;
    }

    els.studentsTbody.innerHTML = students
      .map((p) => {
        const eff = effectiveStrikes(p);
        const onCooldown = p.cooldown_until && Date.parse(p.cooldown_until) > Date.now();
        let statusBadge = `<span class="pill good">Active</span>`;
        if (p.is_locked) {
          statusBadge = `<span class="pill danger">Hard Locked</span>`;
        } else if (onCooldown) {
          statusBadge = `<span class="pill warn">Cooldown until ${esc(new Date(p.cooldown_until).toLocaleTimeString())}</span>`;
        }

        return `
          <tr>
            <td><strong>${esc(formatStudentLabel(p))}</strong></td>
            <td><span class="pill accent">${esc(p.course)}</span></td>
            <td>${p.onboarding_completed ? `<span class="pill good">Done</span>` : `<span class="pill">Pending</span>`}</td>
            <td class="mono">${eff} / ${p.strike_count}</td>
            <td>${statusBadge}</td>
            <td style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn sm" data-inspect="${esc(p.id)}" type="button">Profile &amp; Replies</button>
              ${(p.is_locked || onCooldown || p.strike_count > 0)
                ? `<button class="btn sm good" data-unlock="${esc(p.id)}" type="button">Unlock / Reset</button>`
                : ""}
            </td>
          </tr>
        `;
      })
      .join("");

    wireActionButtons(els.studentsTbody);
  }

  function wireActionButtons(container) {
    container.querySelectorAll("[data-inspect]").forEach((btn) => {
      btn.addEventListener("click", () => openStudentDrawer(btn.getAttribute("data-inspect")));
    });
    container.querySelectorAll("[data-unlock]").forEach((btn) => {
      btn.addEventListener("click", () => resetStudentPenalties(btn.getAttribute("data-unlock")));
    });
  }

  async function resetStudentPenalties(userId) {
    if (!userId) return;
    const { error } = await sb
      .from("profiles")
      .update({
        strike_count: 0,
        last_strike_at: null,
        cooldown_until: null,
        is_locked: false,
      })
      .eq("id", userId);

    if (error) {
      showNotice(`Failed to unlock/reset student: ${error.message}`);
      return;
    }
    await loadAllData();
    if (state.selectedUserId === userId) {
      await openStudentDrawer(userId);
    }
  }

  async function openStudentDrawer(userId) {
    const prof = state.profiles.find((p) => p.id === userId);
    if (!prof) return;
    state.selectedUserId = userId;
    els.studentDrawer.classList.remove("hidden");
    els.drawerTitle.textContent = formatStudentLabel(prof);
    els.drawerSub.textContent = `Course: ${prof.course} · Effective strikes: ${effectiveStrikes(prof)} (raw ${prof.strike_count}) · Locked: ${prof.is_locked}`;

    const [mastRes, errRes, sessRes] = await Promise.all([
      sb.from("mastery").select("*").eq("user_id", userId),
      sb.from("learner_error_stats").select("*").eq("user_id", userId).order("occurrences", { ascending: false }),
      sb.from("sessions").select("*").eq("user_id", userId).order("updated_at", { ascending: false }).limit(25),
    ]);

    const topicName = new Map(state.topics.map((t) => [t.id, `${t.code} ${t.name}`]));

    const mRows = mastRes.data || [];
    els.drawerMasteryTbody.innerHTML = mRows.length
      ? mRows
          .sort((a, b) => Number(a.score) - Number(b.score))
          .map(
            (m) => `
            <tr>
              <td>${esc(topicName.get(m.topic_id) || m.topic_id)}</td>
              <td class="mono"><strong>${Number(m.score).toFixed(2)}</strong></td>
              <td class="mono">${m.self_rating ?? "—"}</td>
              <td class="mono">${m.unaided_correct} / ${m.total_attempts}</td>
              <td class="mono">${m.total_hints}</td>
              <td class="mono">${m.transfer_success} / ${m.transfer_attempts}</td>
            </tr>
          `
          )
          .join("")
      : `<tr><td colspan="6" class="muted">No mastery rows yet.</td></tr>`;

    const eRows = errRes.data || [];
    els.drawerErrorsTbody.innerHTML = eRows.length
      ? eRows
          .map(
            (e) => `
            <tr>
              <td>${esc(topicName.get(e.topic_id) || e.topic_id)}</td>
              <td><span class="pill warn">${esc(e.error_type)}</span></td>
              <td class="mono">${e.occurrences}</td>
              <td class="mono">${esc(formatDateTime(e.last_seen_at))}</td>
            </tr>
          `
          )
          .join("")
      : `<tr><td colspan="4" class="muted">No recurring errors recorded.</td></tr>`;

    state.selectedSessions = sessRes.data || [];
    if (!state.selectedSessions.length) {
      els.drawerSessionSelect.innerHTML = `<option value="">No sessions yet</option>`;
      els.drawerTurnsList.innerHTML = `<div class="muted">This student has not started a session yet.</div>`;
    } else {
      els.drawerSessionSelect.innerHTML = state.selectedSessions
        .map(
          (s) =>
            `<option value="${esc(s.id)}">#${s.session_number} · ${esc(s.title)} (${esc(s.stage)})</option>`
        )
        .join("");
      await loadSessionTurns(state.selectedSessions[0].id);
    }

    els.studentDrawer.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function loadSessionTurns(sessionId) {
    if (!sessionId) {
      els.drawerTurnsList.innerHTML = "";
      return;
    }
    const { data, error } = await sb
      .from("turns")
      .select("*")
      .eq("session_id", sessionId)
      .order("turn_index", { ascending: true });

    if (error) {
      els.drawerTurnsList.innerHTML = `<div class="err-box">${esc(error.message)}</div>`;
      return;
    }

    const turns = data || [];
    els.drawerTurnsList.innerHTML = turns
      .map((t) => {
        const flagPill = t.is_flagged ? `<span class="pill danger">FLAGGED: ${esc(t.flag_reason)}</span>` : "";
        const leakPill = t.leak_detected ? `<span class="pill warn">Leak Blocked</span>` : "";
        return `
          <div class="turn-box">
            <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
              <span class="mono">Turn #${t.turn_index} · ${esc(t.verdict)} · ${t.awarded_marks}/${t.max_marks}m · ${esc(t.stage_before)} → ${esc(t.stage_after)}</span>
              <span style="display:flex;gap:6px;">${flagPill}${leakPill}<span class="faint">${esc(formatDateTime(t.created_at))}</span></span>
            </div>
            ${t.student_message ? `<div class="turn-student"><strong>Student:</strong> ${esc(t.student_message)}</div>` : ""}
            <div class="turn-tutor"><strong>Tutor:</strong> ${esc(t.tutor_reply).replace(/\n/g, "<br>")}</div>
          </div>
        `;
      })
      .join("");
    renderMath(els.drawerTurnsList);
  }

  function renderBudget() {
    if (!state.budget) return;
    const usedRmb = Number(state.budget.used_micro_rmb) / 1e6;
    const capRmb = Number(state.budget.cap_micro_rmb) / 1e6;
    const pct = capRmb > 0 ? Math.min(100, (usedRmb / capRmb) * 100) : 100;

    els.budgetSummaryLine.textContent = `Used: ¥${usedRmb.toFixed(6)} RMB  /  Cap: ¥${capRmb.toFixed(2)} RMB  (${pct.toFixed(2)}%)`;
    els.budgetProgressFill.style.width = `${pct}%`;
    els.budgetCapInput.value = String(Math.round(capRmb * 100) / 100);

    els.budgetEnabledPill.textContent = state.budget.enabled ? "Enabled" : "Paused";
    els.budgetEnabledPill.className = `pill ${state.budget.enabled ? "good" : "danger"}`;
    els.toggleBudgetBtn.textContent = state.budget.enabled ? "Pause Tutor" : "Resume Tutor";

    els.usageTelemetry.textContent =
      `Graded turns logged: ${state.telemetry.turns} · Total prompt tokens: ${state.telemetry.promptTokens.toLocaleString()} · ` +
      `Completion tokens: ${state.telemetry.completionTokens.toLocaleString()} · Pre-delivery leaks intercepted: ${state.telemetry.leaks}`;
  }

  function renderBank() {
    const stemById = new Map(state.stems.map((s) => [s.id, s]));
    const byTopic = new Map();
    for (const p of state.parts) {
      const stem = stemById.get(p.stem_id);
      if (!stem) continue;
      const cur = byTopic.get(p.topic_id) || { count: 0, sample: stem.source_ref };
      cur.count += 1;
      byTopic.set(p.topic_id, cur);
    }

    els.bankTbody.innerHTML = state.topics
      .map((t) => {
        const info = byTopic.get(t.id) || { count: 0, sample: "—" };
        return `
          <tr>
            <td><span class="pill accent">${esc(t.paper)}</span></td>
            <td>${esc(t.code)} ${esc(t.name)}</td>
            <td class="mono">${info.count}</td>
            <td class="mono">${esc(info.sample)}</td>
          </tr>
        `;
      })
      .join("");
  }

  /* ---------- Mutations ---------- */

  els.saveBudgetBtn.addEventListener("click", async () => {
    const rmb = Number(els.budgetCapInput.value);
    if (!Number.isFinite(rmb) || rmb < 0) return;
    const micro = Math.round(rmb * 1_000_000);
    const { error } = await sb.from("tutor_budget").update({ cap_micro_rmb: micro }).eq("id", true);
    if (error) {
      showNotice(`Could not update cap: ${error.message}`);
      return;
    }
    await loadAllData();
  });

  els.toggleBudgetBtn.addEventListener("click", async () => {
    if (!state.budget) return;
    const { error } = await sb
      .from("tutor_budget")
      .update({ enabled: !state.budget.enabled })
      .eq("id", true);
    if (error) {
      showNotice(`Could not toggle tutor budget: ${error.message}`);
      return;
    }
    await loadAllData();
  });

  /* ---------- Local Roster CSV Loader (Local-Only, Never Uploaded) ---------- */

  const ROSTER_STORAGE_KEY = "makingastar_admin_local_roster_csv";

  function parseRosterCsv(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return 0;
    const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
    const userIdx = headers.indexOf("username");
    const nameIdx = headers.indexOf("student_name");
    if (userIdx === -1 || nameIdx === -1) return -1;

    state.localNameByUsername.clear();
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      if (cols[userIdx] && cols[nameIdx]) {
        state.localNameByUsername.set(cols[userIdx], cols[nameIdx]);
      }
    }
    return state.localNameByUsername.size;
  }

  function applyRosterStatus() {
    if (state.localNameByUsername.size > 0) {
      els.rosterStatus.textContent = `Student names loaded (${state.localNameByUsername.size})`;
      els.rosterStatus.className = "pill good";
    }
  }

  async function autoLoadLocalRoster() {
    // 1. Try local gitignored admin/roster_map.local.csv served only on 127.0.0.1
    try {
      const res = await fetch("./roster_map.local.csv", { cache: "no-store" });
      if (res.ok) {
        const text = await res.text();
        if (parseRosterCsv(text) > 0) {
          applyRosterStatus();
          return;
        }
      }
    } catch (_e) { /* fall back to localStorage / manual picker */ }

    // 2. Fallback: previously picked CSV cached in browser localStorage on localhost
    try {
      const cached = window.localStorage.getItem(ROSTER_STORAGE_KEY);
      if (cached && parseRosterCsv(cached) > 0) {
        applyRosterStatus();
      }
    } catch (_e) { /* ignore storage errors */ }
  }

  els.rosterFileInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const count = parseRosterCsv(text);
    if (count < 0) {
      showNotice("CSV must contain 'username' and 'student_name' columns (from .private/roster_map.csv).");
      return;
    }
    try {
      window.localStorage.setItem(ROSTER_STORAGE_KEY, text);
    } catch (_e) { /* ignore */ }
    applyRosterStatus();
    renderFlags();
    renderQuestionFlags();
    renderMarkAdjustments();
    renderTutorQuestions();
    renderStudents();
    if (state.selectedUserId) {
      const prof = state.profiles.find((p) => p.id === state.selectedUserId);
      if (prof) els.drawerTitle.textContent = formatStudentLabel(prof);
    }
  });

  /* ---------- Tabs & Auth ---------- */

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-tab");
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
      ["flags", "qflags", "selfmarks", "tutor", "students", "budget", "bank"].forEach((id) => {
        const el = document.getElementById(`tab-${id}`);
        if (el) el.classList.toggle("hidden", id !== target);
      });
    });
  });

  if (els.clearAllCooldownsBtn) {
    els.clearAllCooldownsBtn.addEventListener("click", clearAllActiveCooldowns);
  }

  if (els.qflagsFilter) {
    els.qflagsFilter.addEventListener("change", renderQuestionFlags);
  }
  if (els.selfmarksFilter) {
    els.selfmarksFilter.addEventListener("change", renderMarkAdjustments);
  }
  if (els.tutorPaperFilter) {
    els.tutorPaperFilter.addEventListener("change", renderTutorQuestions);
  }

  els.studentFilter.addEventListener("change", renderStudents);
  els.drawerCloseBtn.addEventListener("click", () => {
    state.selectedUserId = null;
    els.studentDrawer.classList.add("hidden");
  });
  els.drawerSessionSelect.addEventListener("change", () => {
    loadSessionTurns(els.drawerSessionSelect.value);
  });
  els.refreshBtn.addEventListener("click", loadAllData);
  els.signoutBtn.addEventListener("click", async () => {
    await sb.auth.signOut();
  });

  els.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.loginError.classList.add("hidden");
    const rawUser = els.loginUsername.value.trim().toLowerCase();
    const email = rawUser.includes("@") ? rawUser : `${rawUser}@${LOGIN_DOMAIN}`;
    const password = els.loginPassword.value;
    els.loginBtn.disabled = true;
    try {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        els.loginError.textContent = error.message;
        els.loginError.classList.remove("hidden");
      }
    } finally {
      els.loginBtn.disabled = false;
    }
  });

  async function handleSession(session) {
    if (!session?.user) {
      els.dashboard.classList.add("hidden");
      els.authWrap.classList.remove("hidden");
      return;
    }
    const { data: prof, error } = await sb
      .from("profiles")
      .select("role, username")
      .eq("id", session.user.id)
      .maybeSingle();

    if (error || prof?.role !== "admin") {
      await sb.auth.signOut();
      els.loginError.textContent = "Access denied: admin account required.";
      els.loginError.classList.remove("hidden");
      return;
    }

    els.authWrap.classList.add("hidden");
    els.dashboard.classList.remove("hidden");
    await autoLoadLocalRoster();
    await loadAllData();
  }

  sb.auth.onAuthStateChange((_event, session) => {
    handleSession(session);
  });

  (async () => {
    const { data } = await sb.auth.getSession();
    await handleSession(data?.session);
  })();
})();
