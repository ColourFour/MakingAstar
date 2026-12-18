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

  /* ---------- CAIE 9709 Syllabus Visual Guide (for Session 1 Self-Check Overlay) ---------- */

  const TOPIC_SYLLABUS_GUIDE = {
    "1.1": {
      desc: "Completing the square, vertex & symmetry, discriminant conditions for roots, quadratic inequalities, and simultaneous equations.",
      formulas: "$a(x+p)^2+q, \\quad \\Delta = b^2-4ac$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="14" y1="74" x2="138" y2="74" stroke="#475569" stroke-width="1"/>
        <line x1="75" y1="10" x2="75" y2="88" stroke="#475569" stroke-width="1"/>
        <path d="M24,18 Q75,112 126,18" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="75" y1="20" x2="75" y2="74" stroke="#f59e0b" stroke-width="1" stroke-dasharray="3 3"/>
        <circle cx="75" cy="65" r="3.4" fill="#f59e0b"/>
        <circle cx="49" cy="74" r="2.6" fill="#93c5fd"/>
        <circle cx="101" cy="74" r="2.6" fill="#93c5fd"/>
        <text x="82" y="67" fill="#fde68a" font-size="9" font-family="monospace">(h,k)</text>
      </svg>`,
    },
    "1.2": {
      desc: "Domain & range, one-one functions, composite functions, inverse functions reflected in $y=x$, and graph transformations.",
      formulas: "$fg(x) = f(g(x)), \\quad f^{-1}(f(x))=x$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="16" y1="78" x2="136" y2="78" stroke="#475569" stroke-width="1"/>
        <line x1="30" y1="10" x2="30" y2="86" stroke="#475569" stroke-width="1"/>
        <line x1="22" y1="84" x2="122" y2="12" stroke="#64748b" stroke-width="1.1" stroke-dasharray="3 3"/>
        <path d="M32,74 Q58,64 88,16" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M34,76 Q46,46 116,28" fill="none" stroke="#34d399" stroke-width="2" stroke-linecap="round"/>
        <text x="72" y="21" fill="#93c5fd" font-size="9" font-family="monospace">f</text>
        <text x="108" y="42" fill="#6ee7b7" font-size="9" font-family="monospace">f⁻¹</text>
        <text x="115" y="18" fill="#94a3b8" font-size="8" font-family="monospace">y=x</text>
      </svg>`,
    },
    "1.3": {
      desc: "Straight-line gradients, parallel & perpendicular lines, distance/midpoint, circle equations, and tangent/chord geometry.",
      formulas: "$(x-a)^2+(y-b)^2=r^2, \\quad m_1 m_2 = -1$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="14" y1="76" x2="138" y2="76" stroke="#475569" stroke-width="1"/>
        <line x1="30" y1="10" x2="30" y2="86" stroke="#475569" stroke-width="1"/>
        <circle cx="76" cy="48" r="24" fill="rgba(59,130,246,0.12)" stroke="#60a5fa" stroke-width="2"/>
        <line x1="76" y1="48" x2="94" y2="32" stroke="#f59e0b" stroke-width="1.6"/>
        <line x1="72" y1="12" x2="122" y2="58" stroke="#34d399" stroke-width="1.6"/>
        <circle cx="76" cy="48" r="2.6" fill="#f59e0b"/>
        <circle cx="94" cy="32" r="2.6" fill="#34d399"/>
        <text x="86" y="47" fill="#fde68a" font-size="9" font-family="monospace">r</text>
      </svg>`,
    },
    "1.4": {
      desc: "Radian measure, converting degrees and radians, arc length, sector area, and shaded segment regions.",
      formulas: "$s = r\\theta, \\quad A = \\tfrac{1}{2}r^2\\theta$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <path d="M40,74 L112,74 A72,72 0 0,0 82,15 Z" fill="rgba(59,130,246,0.18)" stroke="#60a5fa" stroke-width="2"/>
        <path d="M58,74 A18,18 0 0,0 50,59" fill="none" stroke="#f59e0b" stroke-width="1.6"/>
        <text x="61" y="65" fill="#fde68a" font-size="10" font-family="serif">θ</text>
        <text x="72" y="86" fill="#cbd5e1" font-size="9" font-family="monospace">r</text>
        <text x="108" y="42" fill="#93c5fd" font-size="9" font-family="monospace">s=rθ</text>
      </svg>`,
    },
    "1.5": {
      desc: "Graphs of $\\sin x, \\cos x, \\tan x$, exact angles, trigonometric identities, and solving equations on a given interval.",
      formulas: "$\\sin^2\\theta + \\cos^2\\theta = 1, \\quad \\tan\\theta = \\frac{\\sin\\theta}{\\cos\\theta}$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="12" y1="48" x2="140" y2="48" stroke="#475569" stroke-width="1"/>
        <line x1="22" y1="12" x2="22" y2="84" stroke="#475569" stroke-width="1"/>
        <path d="M22,48 C38,14 54,14 70,48 C86,82 102,82 118,48 C126,31 132,24 138,22" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M22,22 C38,22 54,74 70,74 C86,74 102,22 118,22" fill="none" stroke="#f59e0b" stroke-width="1.4" stroke-dasharray="3 2"/>
        <text x="112" y="61" fill="#94a3b8" font-size="8" font-family="monospace">2π</text>
      </svg>`,
    },
    "1.6": {
      desc: "Binomial expansion $(a+b)^n$, arithmetic and geometric progressions, $n$th terms, sums, and sum to infinity.",
      formulas: "$\\binom{n}{r}a^{n-r}b^r, \\quad S_\\infty = \\frac{a}{1-r}\\;(|r|<1)$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="14" y1="80" x2="138" y2="80" stroke="#475569" stroke-width="1"/>
        <rect x="24" y="20" width="16" height="60" rx="3" fill="rgba(96,165,250,0.75)"/>
        <rect x="48" y="42" width="16" height="38" rx="3" fill="rgba(96,165,250,0.62)"/>
        <rect x="72" y="56" width="16" height="24" rx="3" fill="rgba(96,165,250,0.5)"/>
        <rect x="96" y="65" width="16" height="15" rx="3" fill="rgba(96,165,250,0.38)"/>
        <rect x="120" y="71" width="14" height="9" rx="2.5" fill="rgba(96,165,250,0.28)"/>
        <path d="M32,18 Q76,56 128,70" fill="none" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="3 2"/>
      </svg>`,
    },
    "1.7": {
      desc: "Derivatives of $x^n$, chain rule, tangents & normals, increasing/decreasing functions, stationary points, and connected rates.",
      formulas: "$\\frac{\\mathrm{d}y}{\\mathrm{d}x} = \\frac{\\mathrm{d}y}{\\mathrm{d}u}\\cdot\\frac{\\mathrm{d}u}{\\mathrm{d}x}, \\quad \\frac{\\mathrm{d}^2y}{\\mathrm{d}x^2}$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="14" y1="78" x2="138" y2="78" stroke="#475569" stroke-width="1"/>
        <line x1="26" y1="10" x2="26" y2="86" stroke="#475569" stroke-width="1"/>
        <path d="M28,72 C52,18 74,18 92,48 C106,72 122,52 134,24" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="40" y1="31" x2="88" y2="31" stroke="#f59e0b" stroke-width="1.6"/>
        <circle cx="64" cy="31" r="3.2" fill="#f59e0b"/>
        <text x="50" y="22" fill="#fde68a" font-size="8.5" font-family="monospace">dy/dx=0</text>
      </svg>`,
    },
    "1.8": {
      desc: "Indefinite & definite integration of $(ax+b)^n$, finding constants $+c$, area between curves, improper integrals, and volumes of revolution.",
      formulas: "$\\int_a^b y\\,\\mathrm{d}x, \\quad V = \\pi\\int_a^b y^2\\,\\mathrm{d}x$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="14" y1="76" x2="138" y2="76" stroke="#475569" stroke-width="1"/>
        <line x1="24" y1="10" x2="24" y2="86" stroke="#475569" stroke-width="1"/>
        <path d="M46,76 L46,42 Q78,12 110,38 L110,76 Z" fill="rgba(59,130,246,0.26)"/>
        <path d="M26,58 Q78,6 134,54" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="46" y1="42" x2="46" y2="76" stroke="#93c5fd" stroke-width="1.2" stroke-dasharray="2 2"/>
        <line x1="110" y1="38" x2="110" y2="76" stroke="#93c5fd" stroke-width="1.2" stroke-dasharray="2 2"/>
        <text x="43" y="87" fill="#cbd5e1" font-size="8.5" font-family="monospace">a</text>
        <text x="107" y="87" fill="#cbd5e1" font-size="8.5" font-family="monospace">b</text>
      </svg>`,
    },
    "3.1": {
      desc: "Modulus equations & inequalities $|ax+b|$, factor & remainder theorems, partial fractions, and rational binomial expansions.",
      formulas: "$|ax+b|=|cx+d|, \\quad (1+x)^n = 1+nx+\\frac{n(n-1)}{2!}x^2+\\cdots$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="14" y1="74" x2="138" y2="74" stroke="#475569" stroke-width="1"/>
        <line x1="75" y1="10" x2="75" y2="86" stroke="#475569" stroke-width="1"/>
        <polyline points="22,20 66,74 128,16" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
        <line x1="18" y1="42" x2="134" y2="42" stroke="#f59e0b" stroke-width="1.3" stroke-dasharray="3 2"/>
        <circle cx="40" cy="42" r="2.8" fill="#f59e0b"/>
        <circle cx="100" cy="42" r="2.8" fill="#f59e0b"/>
      </svg>`,
    },
    "3.2": {
      desc: "Laws of logarithms, solving $a^x = b$ and $\\mathrm{e}^x / \\ln x$ equations, and transforming non-linear relations into straight lines.",
      formulas: "$y = \\mathrm{e}^x \\iff x = \\ln y, \\quad \\ln(ab) = \\ln a + \\ln b$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="14" y1="68" x2="138" y2="68" stroke="#475569" stroke-width="1"/>
        <line x1="48" y1="10" x2="48" y2="86" stroke="#475569" stroke-width="1"/>
        <line x1="22" y1="84" x2="122" y2="12" stroke="#64748b" stroke-width="1" stroke-dasharray="3 3"/>
        <path d="M18,65 C46,64 68,54 88,14" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M52,84 C56,58 78,42 132,34" fill="none" stroke="#34d399" stroke-width="2.1" stroke-linecap="round"/>
        <text x="90" y="22" fill="#93c5fd" font-size="9" font-family="monospace">eˣ</text>
        <text x="108" y="48" fill="#6ee7b7" font-size="9" font-family="monospace">ln x</text>
      </svg>`,
    },
    "3.3": {
      desc: "Reciprocal trig functions ($\\sec, \\csc, \\cot$), compound & double-angle identities, and harmonic form $R\\sin(\\theta\\pm\\alpha)$.",
      formulas: "$a\\sin\\theta + b\\cos\\theta = R\\sin(\\theta+\\alpha), \\quad \\sec^2\\theta = 1+\\tan^2\\theta$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="12" y1="48" x2="140" y2="48" stroke="#475569" stroke-width="1"/>
        <line x1="12" y1="20" x2="140" y2="20" stroke="#f59e0b" stroke-width="1" stroke-dasharray="3 3"/>
        <path d="M16,32 C34,12 52,16 68,48 C84,80 102,80 120,44 C128,28 134,22 140,20" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round"/>
        <text x="18" y="16" fill="#fde68a" font-size="8.5" font-family="monospace">+R</text>
      </svg>`,
    },
    "3.4": {
      desc: "Differentiating $\\mathrm{e}^x, \\ln x, \\sin x, \\cos x, \\tan x$, product & quotient rules, plus implicit and parametric differentiation.",
      formulas: "$\\frac{\\mathrm{d}y}{\\mathrm{d}x} = \\frac{\\mathrm{d}y/\\mathrm{d}t}{\\mathrm{d}x/\\mathrm{d}t}, \\quad (uv)' = u'v+uv'$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="14" y1="74" x2="138" y2="74" stroke="#475569" stroke-width="1"/>
        <line x1="34" y1="10" x2="34" y2="86" stroke="#475569" stroke-width="1"/>
        <path d="M36,64 C66,14 114,22 114,48 C114,66 78,66 74,46 C70,26 106,18 132,32" fill="none" stroke="#60a5fa" stroke-width="2.1" stroke-linecap="round"/>
        <line x1="56" y1="22" x2="108" y2="48" stroke="#f59e0b" stroke-width="1.5"/>
        <circle cx="82" cy="35" r="3" fill="#f59e0b"/>
      </svg>`,
    },
    "3.5": {
      desc: "Integrating $\\mathrm{e}^{ax+b}, \\frac{1}{ax+b}$, trig identities, rational functions via partial fractions, substitution, and integration by parts.",
      formulas: "$\\int u\\frac{\\mathrm{d}v}{\\mathrm{d}x}\\,\\mathrm{d}x = uv - \\int v\\frac{\\mathrm{d}u}{\\mathrm{d}x}\\,\\mathrm{d}x$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="14" y1="76" x2="138" y2="76" stroke="#475569" stroke-width="1"/>
        <path d="M32,76 L32,30 C58,28 84,56 122,64 L122,76 Z" fill="rgba(52,211,153,0.22)"/>
        <path d="M22,26 C56,22 86,58 134,66" fill="none" stroke="#34d399" stroke-width="2.2" stroke-linecap="round"/>
        <text x="64" y="64" fill="#a7f3d0" font-size="11" font-family="serif">∫ u dv</text>
      </svg>`,
    },
    "3.6": {
      desc: "Locating roots by sign change and graphical intersection, plus fixed-point iteration $x_{n+1}=F(x_n)$ and convergence checks.",
      formulas: "$f(a)\\cdot f(b)<0, \\quad x_{n+1} = F(x_n)$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="14" y1="80" x2="138" y2="80" stroke="#475569" stroke-width="1"/>
        <line x1="22" y1="10" x2="22" y2="86" stroke="#475569" stroke-width="1"/>
        <line x1="22" y1="80" x2="128" y2="14" stroke="#64748b" stroke-width="1.2" stroke-dasharray="3 2"/>
        <path d="M22,56 Q72,30 132,26" fill="none" stroke="#60a5fa" stroke-width="2.1"/>
        <polyline points="38,80 38,48 73,48 73,37 91,37" fill="none" stroke="#f59e0b" stroke-width="1.5"/>
        <circle cx="96" cy="34" r="3" fill="#34d399"/>
      </svg>`,
    },
    "3.7": {
      desc: "3D position & direction vectors, vector equations of lines $\\mathbf{r}=\\mathbf{a}+\\lambda\\mathbf{b}$, intersections/skew lines, and scalar product angles.",
      formulas: "$\\mathbf{r} = \\mathbf{a} + \\lambda\\mathbf{b}, \\quad \\mathbf{a}\\cdot\\mathbf{b} = |\\mathbf{a}||\\mathbf{b}|\\cos\\theta$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="48" y1="68" x2="48" y2="16" stroke="#475569" stroke-width="1"/>
        <line x1="48" y1="68" x2="130" y2="68" stroke="#475569" stroke-width="1"/>
        <line x1="48" y1="68" x2="20" y2="86" stroke="#475569" stroke-width="1"/>
        <line x1="48" y1="68" x2="112" y2="28" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="48" y1="68" x2="118" y2="56" stroke="#34d399" stroke-width="2" stroke-linecap="round"/>
        <path d="M74,52 A28,28 0 0,1 78,63" fill="none" stroke="#f59e0b" stroke-width="1.5"/>
        <text x="82" y="57" fill="#fde68a" font-size="9.5" font-family="serif">θ</text>
      </svg>`,
    },
    "3.8": {
      desc: "Forming first-order differential equations from rates of change, separating variables, and finding general or particular solutions.",
      formulas: "$\\frac{\\mathrm{d}y}{\\mathrm{d}x} = f(x)g(y) \\implies \\int \\frac{\\mathrm{d}y}{g(y)} = \\int f(x)\\,\\mathrm{d}x$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <g stroke="#475569" stroke-width="1.1" stroke-linecap="round">
          <line x1="24" y1="74" x2="34" y2="66"/><line x1="54" y1="66" x2="64" y2="54"/><line x1="84" y1="48" x2="96" y2="38"/><line x1="114" y1="34" x2="128" y2="28"/>
          <line x1="24" y1="46" x2="34" y2="38"/><line x1="54" y1="36" x2="64" y2="26"/><line x1="84" y1="24" x2="96" y2="18"/><line x1="114" y1="64" x2="128" y2="58"/>
        </g>
        <path d="M20,76 C52,66 78,36 134,22" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="72" cy="48" r="3" fill="#f59e0b"/>
      </svg>`,
    },
    "3.9": {
      desc: "Complex arithmetic, conjugate roots, Argand diagrams, modulus-argument & exponential form $r\\mathrm{e}^{\\mathrm{i}\\theta}$, and loci.",
      formulas: "$z = x+\\mathrm{i}y = r\\mathrm{e}^{\\mathrm{i}\\theta}, \\quad |z - a| = r$",
      svg: `<svg viewBox="0 0 150 96" aria-hidden="true">
        <line x1="14" y1="54" x2="138" y2="54" stroke="#475569" stroke-width="1"/>
        <line x1="58" y1="10" x2="58" y2="88" stroke="#475569" stroke-width="1"/>
        <circle cx="96" cy="42" r="20" fill="rgba(59,130,246,0.14)" stroke="#60a5fa" stroke-width="1.8" stroke-dasharray="3 2"/>
        <line x1="58" y1="54" x2="96" y2="42" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/>
        <circle cx="96" cy="42" r="3" fill="#f59e0b"/>
        <text x="122" y="64" fill="#94a3b8" font-size="8" font-family="monospace">Re</text>
        <text x="40" y="18" fill="#94a3b8" font-size="8" font-family="monospace">Im</text>
      </svg>`,
    },
  };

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
    stemsById: {},
    partsByStemId: {},
    signedMarkSchemes: {},
    onboardingRatings: {},
    onboardingStepIdx: 0,
    composerLines: [], // [{ kind: "math"|"text", value: string }]
    editingLineIdx: null, // index in composerLines currently being edited in place
    mathMode: false,
    sending: false,
    pendingRequest: null, // { kind: "send"|"reveal"|"next"|"start"|"end", studentMessage?: string, stepIdx: number }
    pendingTicker: null,
    cooldownTimer: null,
    activeWarningBanner: null, // { kind: "warn"|"danger", text: string }
    tutorDrawerOpen: false,
    sidepanelTab: "tutor", // "tutor" | "overview"
    tutorMessagesByKey: {}, // { "<sessionId>:<stemId>": Array<row> }
    tutorSending: false,
    tutorPendingText: null,
    editingMarksTurnId: null,
    editingMarksDraft: null, // { turnId, marks, maxMarks, breakdown, note, saving }
    nextQDialogDiffFeedback: "just_right",
    nextQDialogShowDiff: false,
    stemsSinceDiffPrompt: 2,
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
    openProfileBtn: document.getElementById("open-profile-btn"),
    userDisplayLabel: document.getElementById("user-display-label"),
    userStatusSub: document.getElementById("user-status-sub"),
    signoutBtn: document.getElementById("signout-btn"),

    toggleSidebarBtn: document.getElementById("toggle-sidebar-btn"),
    topbarTitle: document.getElementById("topbar-title"),
    paperSelect: document.getElementById("paper-select"),
    aboutTutorBtn: document.getElementById("about-tutor-btn"),
    sessionTimerPill: document.getElementById("session-timer-pill"),
    sessionTimerText: document.getElementById("session-timer-text"),
    askTutorBtn: document.getElementById("ask-tutor-btn"),
    stagePill: document.getElementById("stage-pill"),
    endSessionBtn: document.getElementById("end-session-btn"),
    statusBanner: document.getElementById("status-banner"),
    threadScroll: document.getElementById("thread-scroll"),
    threadInner: document.getElementById("thread-inner"),

    tutorDrawerBackdrop: document.getElementById("tutor-drawer-backdrop"),
    tutorDrawer: document.getElementById("tutor-drawer"),
    tutorMoreOptionsBtn: document.getElementById("tutor-more-options-btn"),
    tutorExtraChips: document.getElementById("tutor-extra-chips"),
    sidepanelTabTutor: document.getElementById("sidepanel-tab-tutor"),
    sidepanelTabOverview: document.getElementById("sidepanel-tab-overview"),
    sidepanelPaneTutor: document.getElementById("sidepanel-pane-tutor"),
    sidepanelPaneOverview: document.getElementById("sidepanel-pane-overview"),
    overviewBody: document.getElementById("overview-body"),
    tutorDrawerRemaining: document.getElementById("tutor-drawer-remaining"),
    tutorDrawerCloseBtn: document.getElementById("tutor-drawer-close-btn"),
    tutorDrawerMessages: document.getElementById("tutor-drawer-messages"),
    tutorDrawerForm: document.getElementById("tutor-drawer-form"),
    tutorDrawerInput: document.getElementById("tutor-drawer-input"),
    tutorDrawerSendBtn: document.getElementById("tutor-drawer-send-btn"),

    newSessionOverlay: document.getElementById("new-session-overlay"),
    newSessionCloseBtn: document.getElementById("new-session-close-btn"),
    modeBtnAdaptive: document.getElementById("mode-btn-adaptive"),
    modeBtnTopic: document.getElementById("mode-btn-topic"),
    modeBtnRetry: document.getElementById("mode-btn-retry"),
    modeTopicPicker: document.getElementById("mode-topic-picker"),
    modeTopicGrid: document.getElementById("mode-topic-grid"),

    welcomeIntroOverlay: document.getElementById("welcome-intro-overlay"),
    welcomeIntroTitle: document.getElementById("welcome-intro-title"),
    welcomeIntroDismissBtn: document.getElementById("welcome-intro-dismiss-btn"),

    nextQOverlay: document.getElementById("next-question-overlay"),
    nextQSubtitle: document.getElementById("next-q-subtitle"),
    nextQDiffBox: document.getElementById("next-q-diff-box"),
    nextQDiffLabel: document.getElementById("next-q-diff-label"),
    nextQSystemBtn: document.getElementById("next-q-system-btn"),
    nextQSameBtn: document.getElementById("next-q-same-btn"),
    nextQSameTitle: document.getElementById("next-q-same-title"),
    nextQCancelBtn: document.getElementById("next-q-cancel-btn"),

    profileOverlay: document.getElementById("profile-overlay"),
    profileModalKicker: document.getElementById("profile-modal-kicker"),
    profileModalName: document.getElementById("profile-modal-name"),
    profileCloseBtn: document.getElementById("profile-close-btn"),
    profilePredictionCard: document.getElementById("profile-prediction-card"),
    profileTopicList: document.getElementById("profile-topic-list"),

    composerForm: document.getElementById("composer-form"),
    composerLines: document.getElementById("composer-lines"),
    composerInput: document.getElementById("composer-input"),
    charCount: document.getElementById("char-count"),
    sendBtn: document.getElementById("send-btn"),
    mathToggleBtn: document.getElementById("math-toggle-btn"),
    partTemplateBtn: document.getElementById("part-template-btn"),
    mathToolbar: document.getElementById("math-toolbar"),
    mathField: document.getElementById("math-field"),
    mathAddLineBtn: document.getElementById("math-add-line-btn"),
    mathCancelEditBtn: document.getElementById("math-cancel-edit-btn"),
    mathClearBtn: document.getElementById("math-clear-btn"),
    mathExitBtn: document.getElementById("math-exit-btn"),
    katexPreview: document.getElementById("katex-preview"),
    katexPreviewBody: document.getElementById("katex-preview-body"),

    onboardingOverlay: document.getElementById("onboarding-overlay"),
    onboardingTitle: document.getElementById("onboarding-modal-title"),
    onboardingSubtitle: document.getElementById("onboarding-modal-subtitle"),
    onboardingPaperSelect: document.getElementById("onboarding-paper-select"),
    onboardingProgressBar: document.getElementById("onboarding-progress-bar"),
    onboardingTopicList: document.getElementById("onboarding-topic-list"),
    onboardingBackBtn: document.getElementById("onboarding-back-btn"),
    submitOnboardingBtn: document.getElementById("submit-onboarding-btn"),

    lightbox: document.getElementById("lightbox"),
    lightboxImg: document.getElementById("lightbox-img"),
  };

  /* ---------- Utilities & Math Formatting ---------- */

  function escapeHtml(text) {
    return String(text ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function renderMath(container) {
    if (!container) return;
    if (typeof window.renderMathInElement !== "function") {
      setTimeout(() => {
        if (typeof window.renderMathInElement === "function") {
          renderMath(container);
        }
      }, 250);
      return;
    }
    try {
      window.renderMathInElement(container, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "\\[", right: "\\]", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
        ],
        throwOnError: false,
        strict: false,
      });
    } catch (_err) {
      // Keep raw text readable if malformed LaTeX is typed mid-edit
    }
  }

  /**
   * Auto-prettify plain-text student math shortcuts into inline LaTeX outside
   * existing $...$ / $$...$$ blocks. E.g.:
   *   x^1/2 -> $\sqrt{x}$
   *   (2x+1)^(1/2) -> $\sqrt{2x+1}$
   *   sqrt(x+3) -> $\sqrt{x+3}$
   *   dy/dx -> $\frac{\mathrm{d}y}{\mathrm{d}x}$
   *   3/4 -> $\frac{3}{4}$
   *   x^2 -> $x^{2}$
   */
  function autoFormatStudentMath(rawText) {
    const src = String(rawText ?? "");
    if (!src) return "";

    // Preserve any segments already wrapped in LaTeX delimiters
    const parts = src.split(/(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\$[^$\n]+?\$|\\\([\s\S]*?\\\))/g);
    return parts
      .map((seg, idx) => {
        if (idx % 2 === 1) return seg; // already LaTeX
        let s = seg;

        // 1. Fractional roots: (expr)^(1/2) or x^1/2 -> \sqrt{...}
        s = s.replace(/\(([^()]+)\)\s*\^\s*\(?\s*1\s*\/\s*2\s*\)?/g, (_, inner) => `$\\sqrt{${inner.trim()}}$`);
        s = s.replace(/\b([a-zA-Z][a-zA-Z0-9]*|\d+)\s*\^\s*\(?\s*1\s*\/\s*2\s*\)?/g, (_, base) => `$\\sqrt{${base}}$`);

        // 2. Cube roots: (expr)^(1/3) or x^1/3 -> \sqrt[3]{...}
        s = s.replace(/\(([^()]+)\)\s*\^\s*\(?\s*1\s*\/\s*3\s*\)?/g, (_, inner) => `$\\sqrt[3]{${inner.trim()}}$`);
        s = s.replace(/\b([a-zA-Z][a-zA-Z0-9]*|\d+)\s*\^\s*\(?\s*1\s*\/\s*3\s*\)?/g, (_, base) => `$\\sqrt[3]{${base}}$`);

        // 3. sqrt(...) -> \sqrt{...}
        s = s.replace(/\bsqrt\s*\(([^()]+)\)/gi, (_, inner) => `$\\sqrt{${inner.trim()}}$`);

        // 4. Derivatives: d^2y/dx^2 and dy/dx
        s = s.replace(/\bd\^2([a-zA-Z])\s*\/\s*d([a-zA-Z])\^2\b/g, (_, y, x) => `$\\frac{\\mathrm{d}^2${y}}{\\mathrm{d}${x}^2}$`);
        s = s.replace(/\bd([a-zA-Z])\s*\/\s*d([a-zA-Z])\b/g, (_, y, x) => `$\\frac{\\mathrm{d}${y}}{\\mathrm{d}${x}}$`);

        // 5. Parenthesized & variable exponents: (x+1)^2, x^(2n-1), 48x^2
        s = s.replace(/\(([^()$]+)\)\s*\^\s*\(([^()$]+)\)/g, (_, b, e) => `$(${b})^{${e}}$`);
        s = s.replace(/\(([^()$]+)\)\s*\^\s*(-?\d+|[a-zA-Z])\b/g, (_, b, e) => `$(${b})^{${e}}$`);
        s = s.replace(/\b([a-zA-Z0-9]+)\s*\^\s*\(([^()$]+)\)/g, (_, b, e) => `$${b}^{${e}}$`);
        s = s.replace(/(?<![a-zA-Z])([a-zA-Z])\s*\^\s*(-?\d+|[a-zA-Z])\b/g, (_, b, e) => `$${b}^{${e}}$`);

        // 6. Simple numeric fractions a/b (skip 4-digit codes like 9709/15 or URLs)
        s = s.replace(/(^|[\s=(,+:])(-?\d{1,3})\/(\d{1,3})(?=[\s),.;:!?]|$)/g, (_, lead, num, den) => `${lead}$\\frac{${num}}{${den}}$`);

        // 7. Common math keywords & comparison symbols
        s = s.replace(/\bpi\b/gi, "$\\pi$");
        s = s.replace(/\btheta\b/gi, "$\\theta$");
        s = s.replace(/\balpha\b/gi, "$\\alpha$");
        s = s.replace(/\bbeta\b/gi, "$\\beta$");
        s = s.replace(/<=/g, "$\\le$");
        s = s.replace(/>=/g, "$\\ge$");
        s = s.replace(/!=/g, "$\\ne$");
        s = s.replace(/\+-/g, "$\\pm$");
        s = s.replace(/->/g, "$\\to$");

        return s;
      })
      .join("");
  }

  /**
   * Protect math delimiters ($$...$$, \[...\], $...$, \(...\)) before HTML escaping
   * and newline conversion so multi-line display equations render cleanly in KaTeX.
   */
  function formatPlainToHtml(text) {
    const raw = String(text ?? "");
    const mathTokens = [];
    const protectedText = raw.replace(
      /(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\$[^$\n]+?\$|\\\([\s\S]*?\\\))/g,
      (match) => {
        const idx = mathTokens.length;
        mathTokens.push(match);
        return `@@MATH_TOKEN_${idx}@@`;
      }
    );

    let html = escapeHtml(protectedText)
      .replace(/^---+$/gm, '<hr class="tutor-hr">')
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
      .replace(/\n/g, "<br>");

    // Clean up extra <br> immediately around <hr>
    html = html
      .replace(/<br><hr class="tutor-hr"><br>/g, '<hr class="tutor-hr">')
      .replace(/<hr class="tutor-hr"><br>/g, '<hr class="tutor-hr">')
      .replace(/<br><hr class="tutor-hr">/g, '<hr class="tutor-hr">');

    for (let i = 0; i < mathTokens.length; i++) {
      // Escape HTML chars inside math safely so KaTeX reads original operators (<, >, &)
      const safeMath = escapeHtml(mathTokens[i]);
      html = html.replace(`@@MATH_TOKEN_${i}@@`, safeMath);
    }
    return html;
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

  function showBanner(kind, message, { dismissible = false } = {}) {
    if (!message) {
      els.statusBanner.classList.add("hidden");
      els.statusBanner.innerHTML = "";
      return;
    }
    els.statusBanner.className = `status-banner ${kind}${dismissible ? " pop-warning" : ""}`;
    if (dismissible) {
      els.statusBanner.innerHTML = `
        <span class="status-banner-text">${escapeHtml(message)}</span>
        <button type="button" class="status-banner-dismiss" aria-label="Dismiss warning">Got it ✕</button>
      `;
      const dismissBtn = els.statusBanner.querySelector(".status-banner-dismiss");
      if (dismissBtn) {
        dismissBtn.addEventListener("click", () => {
          state.activeWarningBanner = null;
          showBanner(null, "");
        });
      }
    } else {
      els.statusBanner.textContent = message;
    }
  }

  function stageLabel(stage) {
    const labels = {
      diagnose: "Self-Check",
      attempt: "Attempt",
      hint_1: "Hint 1 / 3",
      hint_2: "Hint 2 / 3",
      hint_3: "Hint 3 / 3",
      teach: "Mark Scheme & Solution",
      summary: "Question Complete",
      completed: "Completed",
    };
    return labels[stage] || stage || "";
  }

  /* ---------- Pending / Parsing Spinner State ---------- */

  const PENDING_MESSAGES = {
    send: [
      { title: "Working received — parsing your math...", sub: "Checking all parts against the CAIE 9709 mark scheme" },
      { title: "Evaluating method & accuracy marks...", sub: "Checking M1, A1, B1 steps and follow-through" },
      { title: "Formatting your feedback...", sub: "Preparing clear LaTeX feedback and next steps" },
    ],
    reveal: [
      { title: "Opening the official mark scheme...", sub: "Formatting CAIE marking criteria and worked steps in LaTeX" },
      { title: "Writing step-by-step explanation...", sub: "Connecting the official method to your attempt" },
    ],
    next: [
      { title: "Selecting your next question...", sub: "Choosing the best CAIE 9709 follow-up for your profile" },
    ],
    report: [
      { title: "Flagging question & loading a replacement...", sub: "Recording your syllabus report for your teacher (no penalty)" },
    ],
    start: [
      { title: "Starting your session...", sub: "Picking an approachable past-paper question to build momentum" },
    ],
    end: [
      { title: "Building your session summary...", sub: "Reviewing marks earned and updated topic mastery" },
    ],
  };

  function startPending(kind, studentMessage) {
    stopPending();
    state.pendingRequest = { kind, studentMessage: studentMessage || "", stepIdx: 0 };
    renderThread();
    scrollToBottom();

    const stages = PENDING_MESSAGES[kind] || PENDING_MESSAGES.send;
    if (stages.length > 1) {
      state.pendingTicker = setInterval(() => {
        if (!state.pendingRequest) return;
        state.pendingRequest.stepIdx = Math.min(stages.length - 1, state.pendingRequest.stepIdx + 1);
        const titleEl = document.getElementById("thinking-title");
        const subEl = document.getElementById("thinking-sub");
        const cur = stages[state.pendingRequest.stepIdx];
        if (titleEl && cur) titleEl.textContent = cur.title;
        if (subEl && cur) subEl.textContent = cur.sub;
      }, 2800);
    }
  }

  function stopPending() {
    if (state.pendingTicker) {
      clearInterval(state.pendingTicker);
      state.pendingTicker = null;
    }
    state.pendingRequest = null;
  }

  function renderThinkingCardHtml(pending) {
    const stages = PENDING_MESSAGES[pending.kind] || PENDING_MESSAGES.send;
    const cur = stages[Math.min(pending.stepIdx, stages.length - 1)];
    return `
      <div class="msg-row tutor" id="thinking-row">
        <div class="thinking-card" role="status" aria-live="polite">
          <div class="spinner-ring-wrap" aria-hidden="true">
            <svg class="spinner-ring-svg" viewBox="0 0 38 38">
              <circle class="spinner-ring-track" cx="19" cy="19" r="16"></circle>
              <circle class="spinner-ring-arc" cx="19" cy="19" r="16"></circle>
            </svg>
            <span class="spinner-core-mark">A*</span>
          </div>
          <div class="thinking-copy">
            <div id="thinking-title" class="thinking-title">${escapeHtml(cur.title)}</div>
            <div id="thinking-sub" class="thinking-sub">${escapeHtml(cur.sub)}</div>
          </div>
        </div>
      </div>
    `;
  }

  /* ---------- Cooldown, Lock & Dynamic Placeholder State ---------- */

  function isCooldownActive() {
    if (!state.profile) return false;
    if (state.profile.is_locked) return true;
    if (!state.profile.cooldown_until) return false;
    return new Date(state.profile.cooldown_until).getTime() > Date.now();
  }

  function getActivePartLabels() {
    return (state.activeParts || [])
      .map((p) => (p.part_label || "").trim())
      .filter((l) => Boolean(l) && l.toLowerCase() !== "main");
  }

  function syncComposerPlaceholder() {
    const labels = getActivePartLabels();
    if (labels.length > 1) {
      const lines = labels.map((lbl, idx) =>
        idx === 0 ? `${lbl} Write your working here...` : `${lbl} ...`
      );
      els.composerInput.placeholder = lines.join("\n");
      if (els.partTemplateBtn) {
        els.partTemplateBtn.textContent = labels.slice(0, 4).join(" ");
        els.partTemplateBtn.classList.remove("hidden");
      }
    } else {
      els.composerInput.placeholder =
        "Write your working here... Try x^1/2, 3/4, dy/dx, or click ∑ Math.";
      if (els.partTemplateBtn) {
        els.partTemplateBtn.classList.add("hidden");
      }
    }
  }

  function syncComposerLockState() {
    const locked = Boolean(state.profile?.is_locked);
    const untilMs = state.profile?.cooldown_until
      ? new Date(state.profile.cooldown_until).getTime()
      : 0;
    const remainingSec = (untilMs - Date.now()) / 1000;
    const needsOnboarding = Boolean(state.profile && !state.profile.onboarding_completed);

    if (locked) {
      state.activeWarningBanner = null;
      showBanner("danger", "Account locked after repeated rule breaks. Ask your teacher to unlock it.");
      els.userStatusSub.textContent = "Locked";
    } else if (remainingSec > 0) {
      state.activeWarningBanner = null;
      showBanner("warn", `Cooldown active — you can submit again in ${formatDuration(remainingSec)}.`);
      els.userStatusSub.textContent = `Cooldown ${formatDuration(remainingSec)}`;
    } else {
      els.userStatusSub.textContent = state.profile?.role === "admin" ? "Admin · Profile ↗" : "View profile ↗";
      if (state.activeWarningBanner) {
        const curText = els.statusBanner.querySelector(".status-banner-text")?.textContent;
        if (els.statusBanner.classList.contains("hidden") || curText !== state.activeWarningBanner.text) {
          showBanner(state.activeWarningBanner.kind, state.activeWarningBanner.text, { dismissible: true });
        }
      } else if (els.statusBanner.classList.contains("warn") || els.statusBanner.classList.contains("danger")) {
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
    if (els.partTemplateBtn) {
      els.partTemplateBtn.disabled = disableInput;
    }
    if (disableInput && state.mathMode) {
      setMathMode(false, { commitActive: false });
    }

    const totalComposed = composeFullSubmissionText();
    els.sendBtn.disabled =
      disableInput ||
      totalComposed.trim().length === 0 ||
      totalComposed.length > CFG.MAX_MESSAGE_LENGTH;
    els.newSessionBtn.disabled = state.sending || locked || needsOnboarding;
    if (els.endSessionBtn) {
      const showToggle = Boolean(activeSession && !needsOnboarding);
      els.endSessionBtn.classList.toggle("hidden", !showToggle);
      els.endSessionBtn.disabled = state.sending || locked;
      if (activeSession) {
        const running = Boolean(activeSession.timer_running);
        els.endSessionBtn.textContent = running ? "End Session" : "Resume Session";
        els.endSessionBtn.classList.toggle("resume", !running);
      }
    }
    syncSessionTimerUI();
  }

  function computeSessionElapsedSeconds(sess) {
    if (!sess) return 0;
    const base = Math.max(0, Number(sess.elapsed_active_seconds ?? 0));
    if (!sess.timer_running || !sess.timer_started_at) return base;
    const startMs = Date.parse(sess.timer_started_at);
    if (!Number.isFinite(startMs)) return base;
    const delta = Math.min(45 * 60, Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    return base + delta;
  }

  function formatClockMMSS(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const mm = String(mins).padStart(2, "0");
    const ss = String(secs).padStart(2, "0");
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function formatSidebarElapsed(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    if (s < 60) return `${s}s`;
    const mins = Math.floor(s / 60);
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    return remM ? `${hrs}h ${remM}m` : `${hrs}h`;
  }

  function syncSessionTimerUI() {
    const activeSession = state.sessions.find((s) => s.id === state.activeSessionId) || null;
    if (els.sessionTimerPill && els.sessionTimerText) {
      if (!activeSession || !state.profile?.onboarding_completed) {
        els.sessionTimerPill.classList.add("hidden");
      } else {
        const running = Boolean(activeSession.timer_running);
        const sec = computeSessionElapsedSeconds(activeSession);
        els.sessionTimerPill.classList.remove("hidden");
        els.sessionTimerPill.classList.toggle("stopped", !running);
        const dot = els.sessionTimerPill.querySelector(".status-dot");
        if (dot) {
          dot.classList.toggle("live", running);
          dot.classList.toggle("stopped", !running);
        }
        els.sessionTimerText.textContent = formatClockMMSS(sec);
      }
    }

    // Update live ticking labels in the left sidebar without rebuilding the DOM
    if (els.sessionList) {
      els.sessionList.querySelectorAll("[data-timer-session-id]").forEach((el) => {
        const sid = el.getAttribute("data-timer-session-id");
        const sess = state.sessions.find((x) => x.id === sid);
        if (sess && sess.timer_running) {
          el.textContent = formatSidebarElapsed(computeSessionElapsedSeconds(sess));
        }
      });
    }

    // Update big timer inside Overview tab if open
    const ovTimer = document.getElementById("overview-live-timer");
    if (ovTimer && activeSession) {
      ovTimer.textContent = formatClockMMSS(computeSessionElapsedSeconds(activeSession));
    }
  }

  function startCooldownTicker() {
    if (state.cooldownTimer) clearInterval(state.cooldownTimer);
    state.cooldownTimer = setInterval(() => {
      if (state.profile) syncComposerLockState();
      if (state.mathMode) syncMathVirtualKeyboardInset();
    }, 1000);
  }

  /* ---------- Unified Visual Math Composer (Zero Raw LaTeX Shown) ---------- */

  function cleanMathFieldValue(raw) {
    const val = String(raw ?? "").trim();
    if (!val) return "";
    // Ignore untouched MathLive template placeholders (e.g., clicking d/dx or ∫ and exiting without typing)
    const stripped = val
      .replace(/\\placeholder\{\}/g, "")
      .replace(/\\left\s*\(\s*\\right\)/g, "")
      .replace(/\\frac\{\\mathrm\{d\}\}\{\\mathrm\{d\}x\}/g, "")
      .replace(/\\frac\{\}\{\}/g, "")
      .replace(/\\sqrt\{\}/g, "")
      .replace(/\\ln/g, "")
      .replace(/\\int_\{\}\^\{\}/g, "")
      .replace(/\\,|\s|\\mathrm\{d\}x|\^\{\}/g, "");
    if (!stripped) return "";
    return val.replace(/\\placeholder\{\}/g, "").trim();
  }

  function composeFullSubmissionText() {
    const liveVal = state.mathMode
      ? cleanMathFieldValue(els.mathField?.value || "")
      : els.composerInput.value.trim();

    const out = [];
    for (let i = 0; i < state.composerLines.length; i++) {
      if (state.editingLineIdx === i) {
        if (liveVal) {
          out.push(state.mathMode ? `$${liveVal}$` : liveVal);
        }
        continue;
      }
      const line = state.composerLines[i];
      if (line.kind === "math" && line.value.trim()) {
        out.push(`$${line.value.trim()}$`);
      } else if (line.value.trim()) {
        out.push(line.value.trim());
      }
    }
    if (state.editingLineIdx === null && liveVal) {
      out.push(state.mathMode ? `$${liveVal}$` : liveVal);
    }
    return out.join("\n");
  }

  function syncMathEditButtons() {
    const isEditing = Number.isInteger(state.editingLineIdx);
    if (els.mathAddLineBtn) {
      els.mathAddLineBtn.textContent = isEditing
        ? `✓ Save Step ${state.editingLineIdx + 1}`
        : "+ Next line";
    }
    if (els.mathCancelEditBtn) {
      els.mathCancelEditBtn.classList.toggle("hidden", !isEditing);
    }
  }

  function renderComposerLines() {
    syncMathEditButtons();
    if (!els.composerLines) return;
    if (!state.composerLines.length) {
      els.composerLines.classList.add("hidden");
      els.composerLines.innerHTML = "";
      return;
    }

    els.composerLines.classList.remove("hidden");
    els.composerLines.innerHTML = state.composerLines
      .map((line, idx) => {
        const displaySrc = line.kind === "math" ? `$${line.value}$` : autoFormatStudentMath(line.value);
        const isEditing = state.editingLineIdx === idx;
        return `
          <div class="composer-line-item ${isEditing ? "editing" : ""}" data-line-idx="${idx}" title="Tap to edit Step ${idx + 1}">
            <span class="composer-line-step-tag">${isEditing ? `Editing ${idx + 1}` : `Step ${idx + 1}`}</span>
            <div class="composer-line-body">${formatPlainToHtml(displaySrc)}</div>
            <span class="composer-line-edit-cue" aria-hidden="true">${isEditing ? "editing" : "✎"}</span>
            <button class="composer-line-remove" type="button" data-remove-idx="${idx}" aria-label="Remove Step ${idx + 1}" title="Remove line">✕</button>
          </div>
        `;
      })
      .join("");
    renderMath(els.composerLines);

    els.composerLines.querySelectorAll(".composer-line-remove").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.getAttribute("data-remove-idx"));
        if (!Number.isInteger(idx) || idx < 0 || idx >= state.composerLines.length) return;
        state.composerLines.splice(idx, 1);
        if (state.editingLineIdx === idx) {
          state.editingLineIdx = null;
          if (state.mathMode && els.mathField) els.mathField.value = "";
          else els.composerInput.value = "";
        } else if (state.editingLineIdx !== null && state.editingLineIdx > idx) {
          state.editingLineIdx -= 1;
        }
        renderComposerLines();
        updateComposerMetrics();
      });
    });

    els.composerLines.querySelectorAll(".composer-line-item").forEach((row) => {
      row.addEventListener("click", () => {
        const idx = Number(row.getAttribute("data-line-idx"));
        editComposerLine(idx);
      });
    });
  }

  function editComposerLine(idx) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= state.composerLines.length) return;
    if (state.editingLineIdx === idx) {
      if (state.mathMode && els.mathField) els.mathField.focus();
      else els.composerInput.focus();
      return;
    }

    // Save whatever is currently in the active input before switching to Step `idx`
    if (state.mathMode) {
      commitActiveMathLine();
    } else {
      commitActiveTextLine();
    }

    if (idx >= state.composerLines.length) return;
    const item = state.composerLines[idx];
    state.editingLineIdx = idx;

    if (item.kind === "math") {
      setMathMode(true, { commitActive: false });
      if (els.mathField) {
        els.mathField.value = item.value;
        els.mathField.focus();
      }
    } else {
      setMathMode(false, { commitActive: false, keepFocus: true });
      els.composerInput.value = item.value;
      els.composerInput.focus();
    }
    renderComposerLines();
    updateComposerMetrics();
  }

  function cancelEditingComposerLine() {
    if (state.editingLineIdx === null) return;
    state.editingLineIdx = null;
    if (state.mathMode && els.mathField) els.mathField.value = "";
    else els.composerInput.value = "";
    renderComposerLines();
    updateComposerMetrics();
  }

  function commitActiveMathLine() {
    const latex = cleanMathFieldValue(els.mathField?.value || "");
    if (els.mathField) els.mathField.value = "";
    if (Number.isInteger(state.editingLineIdx) && state.editingLineIdx >= 0 && state.editingLineIdx < state.composerLines.length) {
      const idx = state.editingLineIdx;
      state.editingLineIdx = null;
      if (latex) {
        state.composerLines[idx] = { kind: "math", value: latex };
      } else {
        state.composerLines.splice(idx, 1);
      }
      renderComposerLines();
      updateComposerMetrics();
      return Boolean(latex);
    }
    if (!latex) {
      updateComposerMetrics();
      return false;
    }
    state.composerLines.push({ kind: "math", value: latex });
    renderComposerLines();
    updateComposerMetrics();
    return true;
  }

  function commitActiveTextLine() {
    const txt = els.composerInput.value.trim();
    els.composerInput.value = "";
    if (Number.isInteger(state.editingLineIdx) && state.editingLineIdx >= 0 && state.editingLineIdx < state.composerLines.length) {
      const idx = state.editingLineIdx;
      state.editingLineIdx = null;
      if (txt) {
        state.composerLines[idx] = { kind: "text", value: txt };
      } else {
        state.composerLines.splice(idx, 1);
      }
      renderComposerLines();
      updateComposerMetrics();
      return Boolean(txt);
    }
    if (!txt) {
      updateComposerMetrics();
      return false;
    }
    state.composerLines.push({ kind: "text", value: txt });
    renderComposerLines();
    updateComposerMetrics();
    return true;
  }

  function loadPreviousSubmissionForEdit(rawMessage) {
    const text = String(rawMessage || "").trim();
    if (!text) return;
    // Commit anything currently typed first so nothing is lost
    if (state.mathMode) commitActiveMathLine();
    else commitActiveTextLine();

    const parsedLines = text
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        if (l.startsWith("$$") && l.endsWith("$$") && l.length > 4) {
          return { kind: "math", value: l.slice(2, -2).trim() };
        }
        if (l.startsWith("$") && l.endsWith("$") && l.length > 2 && l.indexOf("$", 1) === l.length - 1) {
          return { kind: "math", value: l.slice(1, -1).trim() };
        }
        return { kind: "text", value: l };
      });

    if (!parsedLines.length) return;
    state.composerLines = parsedLines;
    state.editingLineIdx = null;
    renderComposerLines();
    updateComposerMetrics();
    if (els.composerLines) {
      els.composerLines.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function syncMathVirtualKeyboardInset() {
    let kbH = 0;
    try {
      const vk = window.mathVirtualKeyboard;
      if (vk && vk.visible) {
        const rect = vk.boundingRect;
        if (rect && Number.isFinite(rect.height) && rect.height > 0) {
          kbH = Math.ceil(rect.height);
        }
      }
      if (kbH === 0 && state.mathMode) {
        const bodyPb = parseFloat(document.body.style.paddingBottom || "0");
        if (Number.isFinite(bodyPb) && bodyPb > 40) {
          kbH = Math.ceil(bodyPb);
        }
      }
    } catch (_err) { /* ignore */ }
    const prev = document.documentElement.style.getPropertyValue("--math-vk-h");
    const next = `${kbH}px`;
    if (prev !== next) {
      document.documentElement.style.setProperty("--math-vk-h", next);
      if (kbH > 0) {
        requestAnimationFrame(() => {
          if (els.threadScroll) els.threadScroll.scrollTop = els.threadScroll.scrollHeight;
        });
      }
    }
  }

  function forceHideMathVirtualKeyboard() {
    document.documentElement.style.setProperty("--math-vk-h", "0px");
    try {
      if (els.mathField) {
        els.mathField.mathVirtualKeyboardPolicy = "manual";
        els.mathField.setAttribute("math-virtual-keyboard-policy", "manual");
      }
    } catch (_err) { /* ignore */ }
    try {
      if (els.mathField && typeof els.mathField.executeCommand === "function") {
        els.mathField.executeCommand("hideVirtualKeyboard");
      }
    } catch (_err) { /* ignore */ }
    try {
      if (window.mathVirtualKeyboard && typeof window.mathVirtualKeyboard.hide === "function") {
        window.mathVirtualKeyboard.hide({ animate: false });
      }
    } catch (_err) { /* ignore */ }
    try {
      if (els.mathField && typeof els.mathField.blur === "function") {
        els.mathField.blur();
      }
      if (document.activeElement && typeof document.activeElement.blur === "function" && document.activeElement !== els.composerInput) {
        document.activeElement.blur();
      }
    } catch (_err) { /* ignore */ }
  }

  let mathVkBound = false;

  function configureMathFieldForIpad(allowAutoOnTouch = false) {
    if (!els.mathField) return;
    const isCoarsePointer = Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
    const policy = allowAutoOnTouch && isCoarsePointer ? "auto" : "manual";
    try {
      els.mathField.mathVirtualKeyboardPolicy = policy;
      els.mathField.setAttribute("math-virtual-keyboard-policy", policy);
    } catch (_err) { /* ignore */ }

    if (!mathVkBound && window.mathVirtualKeyboard && typeof window.mathVirtualKeyboard.addEventListener === "function") {
      mathVkBound = true;
      window.mathVirtualKeyboard.addEventListener("geometrychange", syncMathVirtualKeyboardInset);
      window.mathVirtualKeyboard.addEventListener("virtual-keyboard-toggle", () => {
        syncMathVirtualKeyboardInset();
        setTimeout(syncMathVirtualKeyboardInset, 160);
      });
    }
  }

  function focusMathFieldReliably() {
    if (!els.mathField || !state.mathMode) return;
    const tryFocus = () => {
      if (!els.mathField || !state.mathMode || els.mathField.classList.contains("hidden")) return;
      try {
        els.mathField.focus();
      } catch (_err) { /* ignore */ }
    };
    tryFocus();
    requestAnimationFrame(() => {
      tryFocus();
      setTimeout(tryFocus, 60);
    });
  }

  let lastMathToggleTs = 0;

  function setMathMode(open, options = { commitActive: true }) {
    const shouldCommit = options?.commitActive !== false;
    if (open && !state.mathMode) {
      if (shouldCommit) commitActiveTextLine();
    } else if (!open && state.mathMode) {
      if (shouldCommit) commitActiveMathLine();
      else state.editingLineIdx = null;
    }

    state.mathMode = Boolean(open);
    els.mathToolbar.classList.toggle("hidden", !state.mathMode);
    els.mathField.classList.toggle("hidden", !state.mathMode);
    els.composerInput.classList.toggle("hidden", state.mathMode);
    if (state.mathMode) {
      els.katexPreview.classList.add("hidden");
    }

    els.mathToggleBtn.classList.toggle("active", state.mathMode);
    els.mathToggleBtn.textContent = state.mathMode ? "← Text" : "∑ Math";
    els.mathToggleBtn.setAttribute("aria-expanded", String(state.mathMode));
    els.mathToggleBtn.setAttribute("aria-pressed", String(state.mathMode));

    const isCoarsePointer = Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);

    if (state.mathMode) {
      configureMathFieldForIpad(true);
      focusMathFieldReliably();
      // On touch devices (iPads), open MathLive's keyboard and lift the composer cleanly above it
      if (isCoarsePointer && window.mathVirtualKeyboard && typeof window.mathVirtualKeyboard.show === "function") {
        requestAnimationFrame(() => {
          try {
            window.mathVirtualKeyboard.show();
            syncMathVirtualKeyboardInset();
            setTimeout(syncMathVirtualKeyboardInset, 180);
          } catch (_err) { /* ignore */ }
        });
      }
    } else {
      forceHideMathVirtualKeyboard();
      // Safety sweep for older iPad Safari where blur/VK hide can race
      setTimeout(forceHideMathVirtualKeyboard, 120);
      if (!els.composerInput.disabled && (!isCoarsePointer || options?.keepFocus)) {
        requestAnimationFrame(() => {
          try {
            els.composerInput.focus();
          } catch (_err) { /* ignore */ }
        });
      }
    }
    syncMathEditButtons();
    updateComposerMetrics();
  }

  /* ---------- Older iPad / Mobile VisualViewport Boundary Sync ---------- */

  function syncViewportHeight() {
    const vv = window.visualViewport;
    const h = vv && Number.isFinite(vv.height) && vv.height > 200 ? Math.round(vv.height) : window.innerHeight;
    if (h > 0) {
      document.documentElement.style.setProperty("--app-h", `${h}px`);
    }
    if (vv && (vv.offsetTop > 0 || window.scrollY > 0)) {
      try {
        window.scrollTo(0, 0);
      } catch (_err) { /* ignore */ }
    }
  }

  syncViewportHeight();
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncViewportHeight);
    window.visualViewport.addEventListener("scroll", syncViewportHeight);
  }
  window.addEventListener("resize", syncViewportHeight);
  window.addEventListener("orientationchange", () => setTimeout(syncViewportHeight, 150));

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

    const canSwitchPaper = profile.course === "BOTH" || profile.role === "admin";
    els.paperSelect.classList.toggle("hidden", !canSwitchPaper);
    if (canSwitchPaper) els.paperSelect.value = state.activePaper;
    if (els.onboardingPaperSelect) {
      els.onboardingPaperSelect.classList.toggle("hidden", !canSwitchPaper);
      if (canSwitchPaper) els.onboardingPaperSelect.value = state.activePaper;
    }

    await Promise.all([loadTopics(), loadSessions()]);

    if (state.profile.onboarding_completed) {
      els.onboardingOverlay.classList.add("hidden");
      if (state.sessions.length > 0) {
        await selectSession(state.sessions[0].id);
      } else {
        state.activeSessionId = null;
        state.activeTurns = [];
        state.activeStem = null;
        state.activeParts = [];
        syncAskTutorButton();
        renderThread();
      }
      maybeShowWelcomeIntro(false);
    } else {
      state.activeSessionId = null;
      state.activeTurns = [];
      state.activeStem = null;
      state.activeParts = [];
      syncAskTutorButton();
      renderOnboardingOverlay();
      renderThread();
    }

    syncComposerPlaceholder();
    syncComposerLockState();
    startCooldownTicker();
    startComposerSnow();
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

    const { data: turnsData, error: turnsErr } = await supabaseClient
      .from("turns")
      .select("*")
      .eq("session_id", sessionId)
      .order("turn_index", { ascending: true });

    if (turnsErr) {
      showBanner("danger", `Could not load messages: ${turnsErr.message}`);
      return;
    }

    const turns = turnsData || [];
    const stemIdSet = new Set();
    const neededMsPaths = new Set();
    if (session.current_stem_id) stemIdSet.add(session.current_stem_id);
    for (const t of turns) {
      if (t.stem_id) stemIdSet.add(t.stem_id);
      if (t.mark_scheme_image_path && !state.signedMarkSchemes[t.mark_scheme_image_path]) {
        neededMsPaths.add(t.mark_scheme_image_path);
      }
    }
    const stemIds = [...stemIdSet];
    const missingStemIds = stemIds.filter((id) => !state.stemsById[id]);
    const missingPartsStemIds = stemIds.filter((id) => !state.partsByStemId[id]);

    const stemsReq = missingStemIds.length
      ? supabaseClient.from("question_stems").select("*").in("id", missingStemIds)
      : Promise.resolve({ data: [], error: null });

    const partsReq = missingPartsStemIds.length
      ? supabaseClient
          .from("question_parts")
          .select("id, stem_id, part_label, part_order, topic_id, prompt_text, part_image_url, difficulty, marks")
          .in("stem_id", missingPartsStemIds)
          .order("part_order", { ascending: true })
      : Promise.resolve({ data: [], error: null });

    const signReq = neededMsPaths.size
      ? invokeTutorFunction({ action: "sign_mark_schemes", session_id: sessionId }).catch(() => null)
      : Promise.resolve(null);

    const [stemsRes, partsRes, signRes] = await Promise.all([stemsReq, partsReq, signReq]);

    for (const s of stemsRes.data || []) state.stemsById[s.id] = s;

    for (const p of partsRes.data || []) {
      if (!state.partsByStemId[p.stem_id]) state.partsByStemId[p.stem_id] = [];
      if (!state.partsByStemId[p.stem_id].some((x) => x.id === p.id)) {
        state.partsByStemId[p.stem_id].push(p);
      }
    }

    if (signRes?.urls && typeof signRes.urls === "object") {
      Object.assign(state.signedMarkSchemes, signRes.urls);
    }

    state.activeTurns = turns;
    state.activeStem = session.current_stem_id ? state.stemsById[session.current_stem_id] || null : null;
    state.activeParts = session.current_stem_id ? state.partsByStemId[session.current_stem_id] || [] : [];
    syncAskTutorButton();
    if (state.tutorDrawerOpen) {
      if (state.sidepanelTab === "overview") {
        renderOverviewPane();
      } else {
        loadTutorMessagesForCurrentStem().then(() => renderTutorDrawer());
      }
    }
    syncComposerPlaceholder();
    renderThread();
    syncComposerLockState();
    scrollToBottom();
  }

  /* ---------- Rendering ---------- */

  function studyModeLabel(mode) {
    if (mode === "topic_drill") return "Topic Drill";
    if (mode === "retry_missed") return "Retry Missed";
    return "Adaptive";
  }

  function renderSessionList() {
    if (!state.sessions.length) {
      els.sessionList.innerHTML = `<div class="sidebar-empty">No sessions yet.</div>`;
      return;
    }

    els.sessionList.innerHTML = state.sessions
      .map((s) => {
        const activeClass = s.id === state.activeSessionId ? "active" : "";
        const running = Boolean(s.timer_running);
        const dotCls = running ? "live" : "stopped";
        const elapsedText = formatSidebarElapsed(computeSessionElapsedSeconds(s));
        return `
          <button class="session-item ${activeClass}" type="button" data-session-id="${escapeHtml(s.id)}">
            <span class="session-item-top-row">
              <span class="session-item-title-wrap">
                <span class="status-dot ${dotCls}" title="${running ? "Live session" : "Stopped — click to resume"}"></span>
                <span class="session-item-title">${escapeHtml(s.title)}</span>
              </span>
              <span class="session-item-timer ${dotCls}" data-timer-session-id="${escapeHtml(s.id)}">${escapeHtml(elapsedText)}</span>
            </span>
            <span class="session-item-meta">
              <span>${escapeHtml(s.paper)} · ${escapeHtml(studyModeLabel(s.study_mode))}</span>
              <span>${escapeHtml(formatShortDate(s.updated_at))}</span>
            </span>
          </button>
        `;
      })
      .join("");

    els.sessionList.querySelectorAll(".session-item").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-session-id");
        if (!id) return;
        const clickedSess = state.sessions.find((x) => x.id === id);
        await selectSession(id);
        // Returning to a stopped (red) session automatically makes it green & live again!
        if (clickedSess && !clickedSess.timer_running && !state.profile?.is_locked) {
          toggleSessionTimer(id, true);
        }
      });
    });
  }

  function renderOnboardingOverlay() {
    const firstName = (state.profile?.display_label || state.profile?.username || "").trim();
    els.topbarTitle.textContent = `Session 1 · ${state.activePaper} Self-Check`;
    els.stagePill.textContent = "Self-Check";
    els.stagePill.classList.remove("hidden");

    if (els.onboardingTitle) {
      els.onboardingTitle.textContent = firstName
        ? `Welcome, ${firstName} — Rate Your Confidence (${state.activePaper})`
        : `Rate Your Confidence (${state.activePaper})`;
    }
    if (els.onboardingPaperSelect) {
      els.onboardingPaperSelect.value = state.activePaper;
    }

    const total = state.topics.length;
    if (!total) {
      els.onboardingTopicList.innerHTML = "";
      return;
    }

    state.onboardingStepIdx = Math.max(0, Math.min(total - 1, state.onboardingStepIdx));
    const idx = state.onboardingStepIdx;
    const topic = state.topics[idx];
    const current = state.onboardingRatings[topic.id] ?? 5;
    const guide = TOPIC_SYLLABUS_GUIDE[topic.code] || {
      desc: "CAIE 9709 syllabus topic — rate how confident you feel solving past-paper exam questions.",
      formulas: "",
      svg: "",
    };

    if (els.onboardingProgressBar) {
      els.onboardingProgressBar.style.width = `${Math.round(((idx + 1) / total) * 100)}%`;
    }

    const buttons = Array.from({ length: 11 }, (_, n) => {
      const sel = n === current ? "selected" : "";
      return `<button class="rating-pill ${sel}" type="button" data-topic="${escapeHtml(topic.id)}" data-val="${n}">${n}</button>`;
    }).join("");

    els.onboardingTopicList.innerHTML = `
      <article class="topic-rating-row single-step">
        <div class="topic-rating-head">
          <div class="topic-rating-title">
            <span class="topic-rating-code">${escapeHtml(topic.code)}</span>
            ${escapeHtml(topic.name)}
          </div>
          <span class="topic-rating-val" id="rating-val-${escapeHtml(topic.id)}">${current} / 10</span>
        </div>
        <div class="topic-rating-body">
          <div class="topic-rating-info">
            <p class="topic-syllabus-desc">${formatPlainToHtml(guide.desc)}</p>
            ${guide.formulas ? `<div class="topic-formula-strip">${formatPlainToHtml(guide.formulas)}</div>` : ""}
          </div>
          ${guide.svg ? `<div class="topic-visual-box">${guide.svg}</div>` : ""}
        </div>
        <div class="rating-scale">${buttons}</div>
        <div class="scale-legend">
          <span>0 — know nothing</span>
          <span>10 — know everything</span>
        </div>
      </article>
    `;

    renderMath(els.onboardingTopicList);

    els.onboardingTopicList.querySelectorAll(".rating-pill").forEach((btn) => {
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

    if (els.onboardingBackBtn) {
      els.onboardingBackBtn.classList.toggle("hidden", idx === 0);
      els.onboardingBackBtn.disabled = state.sending;
    }

    if (els.submitOnboardingBtn && !state.sending) {
      els.submitOnboardingBtn.textContent =
        idx < total - 1
          ? `Save Rating & Next ${idx + 1}/${total} →`
          : `Save Ratings & Start First Question →`;
    }

    els.onboardingOverlay.classList.remove("hidden");
  }

  function renderQuestionCardForStem(stem, parts, session, isCurrentStem) {
    if (!stem) return "";

    const priorByLabel = new Map();
    if (isCurrentStem && Array.isArray(session.prior_part_context)) {
      for (const item of session.prior_part_context) {
        if (item?.part_label) priorByLabel.set(item.part_label, item.outcome);
      }
    }

    const totalMarks =
      (parts || []).reduce((sum, p) => sum + Number(p.marks || 0), 0) || Number(stem.total_marks || 0);
    const isSingleMain =
      parts.length === 1 && String(parts[0].part_label || "").trim().toLowerCase() === "main";

    let pillsHtml = "";
    if (isSingleMain || parts.length <= 1) {
      const outcome = parts[0] ? priorByLabel.get(parts[0].part_label) : null;
      const cls = outcome === "correct" ? "good" : outcome === "taught" ? "warn" : "accent";
      const suffix = outcome === "correct" ? " ✓" : "";
      pillsHtml = `<span class="pill ${cls}">${totalMarks} mark${totalMarks === 1 ? "" : "s"}${suffix}</span>`;
    } else {
      const partPills = parts
        .map((p) => {
          const outcome = priorByLabel.get(p.part_label);
          if (outcome === "correct") {
            return `<span class="pill good">${escapeHtml(p.part_label)} ✓ ${p.marks}m</span>`;
          }
          if (outcome === "taught") {
            return `<span class="pill warn">${escapeHtml(p.part_label)} · ${p.marks}m</span>`;
          }
          return `<span class="pill accent">${escapeHtml(p.part_label)} · ${p.marks}m</span>`;
        })
        .join("");
      pillsHtml = `${partPills}<span class="pill">${totalMarks}m total</span>`;
    }

    const imgHtml = stem.question_image_url
      ? `
        <div class="question-img-frame">
          <img
            src="${escapeHtml(stem.question_image_url)}"
            alt="Past-paper question ${escapeHtml(stem.source_ref)}"
            class="zoomable-img"
          />
        </div>
      `
      : "";

    const diagramHtml =
      stem.diagram_url && stem.diagram_url !== stem.question_image_url
        ? `
          <div class="question-img-frame">
            <img
              src="${escapeHtml(stem.diagram_url)}"
              alt="Diagram for ${escapeHtml(stem.source_ref)}"
              class="zoomable-img"
            />
          </div>
        `
        : "";

    // PNG-only display whenever question_image_url exists (never show OCR text)
    const textFallback =
      !stem.question_image_url && stem.prompt_text
        ? `<div class="question-text-fallback">${formatPlainToHtml(stem.prompt_text)}</div>`
        : "";

    const flagBtnHtml =
      isCurrentStem && session.stage !== "completed" && session.stage !== "summary"
        ? `<button class="btn-flag-q" type="button" data-action="report-question" data-reason="diagram_question" title="Flag this question as needing a diagram or sketch and move to the next question">⚑ Diagram</button><button class="btn-flag-q" type="button" data-action="report-question" data-reason="not_in_curriculum" title="Flag this question as not part of our curriculum and move to the next question">⚑ Not in syllabus</button>`
        : "";

    return `
      <article class="question-card" data-stem-card="${escapeHtml(stem.id)}">
        <div class="question-meta">
          <span class="question-ref">${escapeHtml(stem.paper)} · ${escapeHtml(stem.source_ref)}</span>
          <div class="part-pills">${pillsHtml}${flagBtnHtml}</div>
        </div>
        ${imgHtml}
        ${diagramHtml}
        ${textFallback}
      </article>
    `;
  }

  function renderMarkSchemePngCard(turn) {
    if (!turn.mark_scheme_image_path) return "";
    const signedUrl = state.signedMarkSchemes[turn.mark_scheme_image_path];
    if (!signedUrl) return "";
    const stem = turn.stem_id ? state.stemsById[turn.stem_id] : null;
    const refLabel = stem?.source_ref ? `Official Mark Scheme · ${stem.source_ref}` : "Official Mark Scheme";
    return `
      <article class="mark-scheme-card">
        <div class="question-meta">
          <span class="question-ref">${escapeHtml(refLabel)}</span>
          <span class="pill good">Official CAIE Mark Scheme</span>
        </div>
        <div class="question-img-frame">
          <img
            src="${escapeHtml(signedUrl)}"
            alt="${escapeHtml(refLabel)}"
            class="zoomable-img"
          />
        </div>
      </article>
    `;
  }

  function renderThread() {
    if (!state.profile) {
      els.threadInner.innerHTML = "";
      return;
    }

    if (!state.profile.onboarding_completed) {
      els.threadInner.innerHTML = "";
      return;
    }

    const session = state.sessions.find((s) => s.id === state.activeSessionId);
    if (!session) {
      els.topbarTitle.textContent = "MakingAstar";
      els.stagePill.classList.add("hidden");
      if (state.pendingRequest) {
        els.threadInner.innerHTML = renderThinkingCardHtml(state.pendingRequest);
        return;
      }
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
      if (btn) btn.addEventListener("click", openNewSessionModal);
      return;
    }

    const blocks = [];
    let lastRenderedStemId = null;

    if (state.activeTurns.length === 0 && state.activeStem) {
      blocks.push(renderQuestionCardForStem(state.activeStem, state.activeParts, session, true));
      lastRenderedStemId = state.activeStem.id;
    }

    for (const turn of state.activeTurns) {
      // Render each question's PNG card inline right where that question starts in the thread!
      if (turn.stem_id && turn.stem_id !== lastRenderedStemId) {
        const stem = state.stemsById[turn.stem_id];
        const parts = state.partsByStemId[turn.stem_id] || [];
        if (stem) {
          blocks.push(
            renderQuestionCardForStem(stem, parts, session, stem.id === session.current_stem_id)
          );
          lastRenderedStemId = turn.stem_id;
        }
      }

      if (turn.student_message) {
        if (turn.student_message.startsWith("[") && turn.student_message.endsWith("]")) {
          const cleanLabel = turn.student_message.slice(1, -1);
          blocks.push(`
            <div class="msg-row student">
              <span class="msg-action-chip">${escapeHtml(cleanLabel)}</span>
            </div>
          `);
        } else {
          const formattedStudent = autoFormatStudentMath(turn.student_message);
          const canEditRetry =
            turn.stem_id === session.current_stem_id &&
            session.stage !== "completed" &&
            session.stage !== "summary" &&
            !state.profile?.is_locked;
          const editBtn = canEditRetry
            ? `<button type="button" class="btn-edit-prev-work" data-edit-prev-turn="${escapeHtml(turn.id)}" title="Load these steps back into the editor to edit and resubmit">✎ Edit steps</button>`
            : "";
          blocks.push(`
            <div class="msg-row student">
              <div class="msg-bubble">${formatPlainToHtml(formattedStudent)}</div>
              ${editBtn}
            </div>
          `);
        }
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

      let totalBadgeHtml = "";
      let aiRefHtml = "";
      let editMarksBtnHtml = "";
      let selfMarkEditorHtml = "";

      const isSubmittedGradedTurn =
        Number(turn.max_marks ?? 0) > 0 &&
        (turn.verdict === "correct" || turn.verdict === "partial" || turn.verdict === "incorrect") &&
        String(turn.student_message || "") !== "[Requested mark scheme & explanation]";

      if (
        (markPills.length > 0 || isSubmittedGradedTurn) &&
        Number(turn.max_marks ?? 0) > 0 &&
        turn.verdict !== "system" &&
        turn.verdict !== "clarification"
      ) {
        const earnedM = Number(turn.awarded_marks ?? 0);
        const maxM = Number(turn.max_marks ?? 0);
        const totalCls = earnedM >= maxM ? "good" : earnedM > 0 ? "accent" : "warn";
        totalBadgeHtml = `<span class="marks-total-badge ${totalCls}"><strong>TOTAL: ${earnedM}/${maxM}</strong></span>`;

        if (turn.student_awarded_marks != null) {
          const aiM = turn.ai_awarded_marks != null ? Number(turn.ai_awarded_marks) : earnedM;
          aiRefHtml = `<span class="ai-mark-ref" title="Your self-mark is saved as the master copy; AI score is also recorded">AI: ${aiM}/${maxM} · Master</span>`;
        }

        if (isSubmittedGradedTurn && !state.profile?.is_locked) {
          const isEditingThis = state.editingMarksTurnId === turn.id;
          editMarksBtnHtml = `<button class="btn-edit-marks" type="button" data-action="toggle-edit-marks" data-turn-id="${escapeHtml(turn.id)}">${isEditingThis ? "Close" : "✎ Edit Marks"}</button>`;
          if (isEditingThis && state.editingMarksDraft && state.editingMarksDraft.turnId === turn.id) {
            const d = state.editingMarksDraft;
            const pillsEditHtml = Array.isArray(d.breakdown) && d.breakdown.length > 0
              ? `<div class="self-mark-pills">${d.breakdown
                  .map(
                    (b, i) =>
                      `<button type="button" class="self-mark-pill-btn ${b.earned ? "earned" : ""}" data-mark-idx="${i}" title="${escapeHtml(b.reason || "Click to toggle mark")}">${escapeHtml(b.code || "M")} ${b.earned ? "✓" : "·"}</button>`
                  )
                  .join("")}</div>`
              : "";
            const aiBase = turn.ai_awarded_marks != null ? Number(turn.ai_awarded_marks) : Number(turn.awarded_marks ?? 0);
            selfMarkEditorHtml = `
              <div class="self-mark-editor" data-editor-turn="${escapeHtml(turn.id)}">
                <div class="self-mark-head">
                  <strong>Edit Your Mark Scheme (Your score becomes the master copy)</strong>
                  <span class="faint-note">AI marked: ${aiBase}/${d.maxMarks}</span>
                </div>
                ${pillsEditHtml}
                <div class="self-mark-controls">
                  <div class="self-mark-stepper">
                    <button type="button" class="self-mark-step-btn" data-mark-step="-1" aria-label="Subtract 1 mark">−</button>
                    <strong><span id="self-mark-val">${d.marks}</span> / ${d.maxMarks}</strong>
                    <button type="button" class="self-mark-step-btn" data-mark-step="1" aria-label="Add 1 mark">+</button>
                  </div>
                  <input
                    id="self-mark-note"
                    class="self-mark-note-input"
                    type="text"
                    maxlength="240"
                    placeholder="Optional note (e.g. used equivalent method)"
                    value="${escapeHtml(d.note || "")}"
                  />
                </div>
                <div class="self-mark-actions">
                  <button type="button" class="btn-ghost" data-action="cancel-edit-marks">Cancel</button>
                  <button type="button" class="btn-primary" data-action="save-edit-marks" ${d.saving ? "disabled" : ""}>${d.saving ? "Saving..." : "Save My Marks"}</button>
                </div>
              </div>
            `;
          }
        }
      }

      const msCardHtml = renderMarkSchemePngCard(turn);
      const isExplanationTurn = turn.stage_after === "teach" || Boolean(msCardHtml);
      const bubbleClass = isExplanationTurn ? "msg-bubble explanation-box" : "msg-bubble";

      blocks.push(`
        <div class="msg-row tutor">
          ${msCardHtml}
          <div class="${bubbleClass}">${formatPlainToHtml(turn.tutor_reply)}</div>
          <div class="msg-meta">
            <span>${escapeHtml(stageLabel(turn.stage_after))}</span>
            ${markPills}
            ${totalBadgeHtml}
            ${aiRefHtml}
            ${editMarksBtnHtml}
          </div>
          ${selfMarkEditorHtml}
        </div>
      `);
    }

    // Fallback: if session's current_stem_id wasn't seen in turns yet, show it now
    if (session.current_stem_id && session.current_stem_id !== lastRenderedStemId && state.activeStem) {
      blocks.push(renderQuestionCardForStem(state.activeStem, state.activeParts, session, true));
    }

    // Optimistic student reply + spinning A* parsing indicator while request is in flight
    if (state.pendingRequest) {
      if (state.pendingRequest.kind === "send" && state.pendingRequest.studentMessage) {
        const formattedPending = autoFormatStudentMath(state.pendingRequest.studentMessage);
        blocks.push(`
          <div class="msg-row student">
            <div class="msg-bubble">${formatPlainToHtml(formattedPending)}</div>
          </div>
        `);
      }
      blocks.push(renderThinkingCardHtml(state.pendingRequest));
    } else {
      // Always offer Show Mark Scheme & Explanation on active questions (even after low-effort responses or before a full attempt)
      const canRevealMarkScheme =
        session.stage !== "summary" &&
        session.stage !== "completed" &&
        !state.profile?.is_locked;

      if (canRevealMarkScheme) {
        blocks.push(`
          <div class="reveal-bar">
            <span class="reveal-bar-text">Stuck or want to check the official method and move on?</span>
            <button id="reveal-solution-btn" class="btn-reveal" type="button">
              Show Mark Scheme &amp; Explanation
            </button>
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

    const revealBtn = document.getElementById("reveal-solution-btn");
    if (revealBtn) revealBtn.addEventListener("click", handleRevealSolution);
    const nextQBtn = document.getElementById("next-question-btn");
    if (nextQBtn) nextQBtn.addEventListener("click", openNextQuestionDialog);
    const finInlineBtn = document.getElementById("finish-session-inline-btn");
    if (finInlineBtn) finInlineBtn.addEventListener("click", handleEndSession);

    els.threadInner.querySelectorAll('[data-action="toggle-edit-marks"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        const turnId = btn.getAttribute("data-turn-id");
        if (turnId) toggleEditMarks(turnId);
      });
    });

    const editorEl = els.threadInner.querySelector(".self-mark-editor");
    if (editorEl && state.editingMarksDraft) {
      editorEl.querySelectorAll("[data-mark-idx]").forEach((pBtn) => {
        pBtn.addEventListener("click", () => {
          const idx = Number(pBtn.getAttribute("data-mark-idx"));
          const d = state.editingMarksDraft;
          if (!d || !Array.isArray(d.breakdown) || !d.breakdown[idx]) return;
          d.breakdown[idx].earned = !d.breakdown[idx].earned;
          const earnedCnt = d.breakdown.filter((b) => b.earned).length;
          d.marks = Math.min(d.maxMarks, Math.max(0, earnedCnt));
          renderThread();
        });
      });
      editorEl.querySelectorAll("[data-mark-step]").forEach((sBtn) => {
        sBtn.addEventListener("click", () => {
          const delta = Number(sBtn.getAttribute("data-mark-step"));
          const d = state.editingMarksDraft;
          if (!d) return;
          d.marks = Math.min(d.maxMarks, Math.max(0, d.marks + delta));
          renderThread();
        });
      });
      const noteInput = editorEl.querySelector("#self-mark-note");
      if (noteInput) {
        noteInput.addEventListener("input", () => {
          if (state.editingMarksDraft) state.editingMarksDraft.note = noteInput.value;
        });
      }
      const cancelBtn = editorEl.querySelector('[data-action="cancel-edit-marks"]');
      if (cancelBtn) {
        cancelBtn.addEventListener("click", () => {
          state.editingMarksTurnId = null;
          state.editingMarksDraft = null;
          renderThread();
        });
      }
      const saveBtn = editorEl.querySelector('[data-action="save-edit-marks"]');
      if (saveBtn) {
        saveBtn.addEventListener("click", handleSaveEditedMarks);
      }
    }

    els.threadInner.querySelectorAll("[data-edit-prev-turn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tid = btn.getAttribute("data-edit-prev-turn");
        const matchedTurn = state.activeTurns.find((t) => t.id === tid);
        if (matchedTurn?.student_message) {
          loadPreviousSubmissionForEdit(matchedTurn.student_message);
        }
      });
    });

    els.threadInner.querySelectorAll('[data-action="report-question"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        const reason = btn.getAttribute("data-reason") || "not_in_curriculum";
        handleReportQuestion(reason);
      });
    });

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

  /* ---------- Edge Function Calls ---------- */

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
        throw new Error(`Edge Function '${CFG.TURN_FUNCTION_NAME}' is unreachable.`);
      }
      throw new Error(msg || "Tutor request failed.");
    }
    return data;
  }

  function upsertSessionInState(session) {
    if (!session || !session.id) return;
    const rest = state.sessions.filter((s) => s.id !== session.id);
    state.sessions = [session, ...rest];
  }

  function appendTurnsDedup(newTurns) {
    if (!Array.isArray(newTurns) || !newTurns.length) return;
    const existingIds = new Set(state.activeTurns.map((t) => t.id));
    for (const t of newTurns) {
      if (t && t.id && !existingIds.has(t.id)) {
        state.activeTurns.push(t);
        existingIds.add(t.id);
      }
    }
    state.activeTurns.sort((a, b) => Number(a.turn_index ?? 0) - Number(b.turn_index ?? 0));
  }

  /**
   * Apply an Edge Function response directly into local state and re-render immediately
   * without triggering 3-5 redundant follow-up Supabase round-trips.
   * Returns true if applied cleanly; false if caller should fall back to full reload.
   */
  function applyEdgeResponseDirect(res, { isNewSession = false } = {}) {
    if (!res || !res.session || !res.session.id) return false;
    const session = res.session;

    if (res.profile) {
      state.profile = { ...state.profile, ...res.profile };
    }
    if (res.penalty?.warning_banner && !res.penalty.is_locked && !(res.penalty.cooldown_seconds > 0)) {
      state.activeWarningBanner = {
        kind: Number(res.penalty.new_strike_count ?? 1) >= 2 ? "danger" : "warn",
        text: res.penalty.warning_banner,
      };
    } else if (!res.penalty) {
      state.activeWarningBanner = null;
    }
    if (res.mark_scheme_signed_url && res.turn?.mark_scheme_image_path) {
      state.signedMarkSchemes[res.turn.mark_scheme_image_path] = res.mark_scheme_signed_url;
    }

    const incomingStem = res.stem || res.next_stem || null;
    const incomingParts = res.parts || res.next_parts || null;
    if (incomingStem && incomingStem.id) {
      state.stemsById[incomingStem.id] = incomingStem;
    }
    if (incomingStem && incomingStem.id && Array.isArray(incomingParts)) {
      state.partsByStemId[incomingStem.id] = incomingParts;
    }

    // Make sure current stem is in memory before direct render (else fall back to selectSession)
    if (session.current_stem_id && !state.stemsById[session.current_stem_id]) {
      return false;
    }

    upsertSessionInState(session);

    if (isNewSession) {
      state.activeSessionId = session.id;
      state.activeTurns = [];
    }

    if (Array.isArray(res.turns) && res.turns.length > 0) {
      appendTurnsDedup(res.turns);
    } else if (res.turn) {
      appendTurnsDedup([res.turn]);
    }

    const prevStemId = state.activeStem?.id || null;
    state.activeStem = session.current_stem_id ? state.stemsById[session.current_stem_id] || null : null;
    state.activeParts = session.current_stem_id ? state.partsByStemId[session.current_stem_id] || [] : [];
    syncAskTutorButton();
    if (state.tutorDrawerOpen && state.activeStem?.id && state.activeStem.id !== prevStemId) {
      loadTutorMessagesForCurrentStem().then(() => renderTutorDrawer());
    }

    els.topbarTitle.textContent = session.title || "Practice Session";
    els.stagePill.textContent = stageLabel(session.stage);
    els.stagePill.classList.remove("hidden");

    renderSessionList();
    syncComposerPlaceholder();
    renderThread();
    if (state.tutorDrawerOpen && state.sidepanelTab === "overview") {
      renderOverviewPane();
    }
    syncComposerLockState();
    scrollToBottom();
    return true;
  }

  async function handleOnboardingNextOrSubmit() {
    if (state.sending) return;
    const total = state.topics.length;
    if (state.onboardingStepIdx < total - 1) {
      state.onboardingStepIdx += 1;
      renderOnboardingOverlay();
      return;
    }
    await handleOnboardingSubmit();
  }

  async function handleOnboardingSubmit() {
    if (state.sending) return;
    state.sending = true;
    syncComposerLockState();
    const btn = els.submitOnboardingBtn;
    const origText = btn ? btn.textContent : "";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Saving ratings & picking your first question...";
    }
    if (els.onboardingBackBtn) els.onboardingBackBtn.disabled = true;
    try {
      const res = await invokeTutorFunction({
        action: "submit_onboarding",
        paper: state.activePaper,
        ratings: state.onboardingRatings,
      });
      // They already read the welcome note inside onboarding
      try {
        localStorage.setItem(welcomeIntroStorageKey(), "1");
      } catch (_e) { /* ignore storage errors */ }
      els.onboardingOverlay.classList.add("hidden");
      showBanner(null, "");
      if (!applyEdgeResponseDirect(res, { isNewSession: true })) {
        await loadProfileAndData();
        if (res?.session_id) {
          await selectSession(res.session_id);
        }
      }
    } catch (err) {
      showBanner("info", err.message);
    } finally {
      state.sending = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = origText || "Save Ratings & Start First Question →";
      }
      if (els.onboardingBackBtn) els.onboardingBackBtn.disabled = false;
      syncComposerLockState();
    }
  }

  function openNewSessionModal() {
    if (state.sending || isCooldownActive() || !state.profile?.onboarding_completed) return;
    if (!els.newSessionOverlay) {
      handleNewSession({ studyMode: "adaptive" });
      return;
    }
    if (els.modeTopicPicker) els.modeTopicPicker.classList.add("hidden");
    if (els.modeTopicGrid) {
      els.modeTopicGrid.innerHTML = (state.topics || [])
        .map(
          (t) =>
            `<button type="button" class="mode-topic-btn" data-pick-topic="${escapeHtml(t.id)}"><strong>${escapeHtml(t.code)}</strong> ${escapeHtml(t.name)}</button>`
        )
        .join("");
      els.modeTopicGrid.querySelectorAll("[data-pick-topic]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const tid = btn.getAttribute("data-pick-topic");
          if (tid) {
            closeNewSessionModal();
            handleNewSession({ studyMode: "topic_drill", focusTopicId: tid });
          }
        });
      });
    }
    els.newSessionOverlay.classList.remove("hidden");
  }

  function closeNewSessionModal() {
    if (els.newSessionOverlay) els.newSessionOverlay.classList.add("hidden");
  }

  async function handleNewSession({ studyMode = "adaptive", focusTopicId = null } = {}) {
    if (state.sending || isCooldownActive()) return;
    closeNewSessionModal();
    state.sending = true;
    syncComposerLockState();
    startPending("start");
    try {
      // Mark other sessions paused locally so sidebar flips to single green dot immediately
      for (const s of state.sessions) {
        if (s.timer_running) {
          s.elapsed_active_seconds = computeSessionElapsedSeconds(s);
          s.timer_running = false;
          s.timer_started_at = null;
        }
      }
      const payload = {
        action: "start_session",
        paper: state.activePaper,
        study_mode: studyMode,
      };
      if (focusTopicId) payload.focus_topic_id = focusTopicId;
      const res = await invokeTutorFunction(payload);
      stopPending();
      showBanner(null, "");
      if (!applyEdgeResponseDirect(res, { isNewSession: true })) {
        await loadSessions();
        if (res?.session_id) {
          await selectSession(res.session_id);
        }
      }
    } catch (err) {
      stopPending();
      renderThread();
      showBanner("info", err.message);
    } finally {
      state.sending = false;
      syncComposerLockState();
    }
  }

  async function handleRevealSolution() {
    if (state.sending || !state.activeSessionId || state.profile?.is_locked) return;
    state.sending = true;
    syncComposerLockState();
    startPending("reveal");
    try {
      const res = await invokeTutorFunction({
        action: "reveal_solution",
        session_id: state.activeSessionId,
      });
      stopPending();
      showBanner(null, "");
      if (!applyEdgeResponseDirect(res)) {
        await loadSessions();
        await selectSession(state.activeSessionId);
      }
    } catch (err) {
      stopPending();
      renderThread();
      showBanner("info", err.message);
    } finally {
      state.sending = false;
      syncComposerLockState();
    }
  }

  async function handleReportQuestion(reason = "not_in_curriculum") {
    if (state.sending || !state.activeSessionId || state.profile?.is_locked) return;
    const flagReason = reason === "diagram_question" ? "diagram_question" : "not_in_curriculum";
    const note =
      flagReason === "diagram_question"
        ? "[Flagged: Requires diagram / sketch]"
        : "[Flagged: Not part of our curriculum]";
    state.sending = true;
    syncComposerLockState();
    startPending("report");
    try {
      const res = await invokeTutorFunction({
        action: "report_question",
        session_id: state.activeSessionId,
        reason: flagReason,
        note,
      });
      stopPending();
      showBanner(null, "");
      if (!applyEdgeResponseDirect(res)) {
        await loadSessions();
        await selectSession(state.activeSessionId);
      }
    } catch (err) {
      stopPending();
      renderThread();
      showBanner("info", err.message);
    } finally {
      state.sending = false;
      syncComposerLockState();
    }
  }

  function toggleEditMarks(turnId) {
    if (state.editingMarksTurnId === turnId) {
      state.editingMarksTurnId = null;
      state.editingMarksDraft = null;
      renderThread();
      return;
    }
    const turn = state.activeTurns.find((t) => t.id === turnId);
    if (!turn) return;
    const maxMarks = Math.max(1, Number(turn.max_marks ?? 1));
    const currentMarks = Math.min(maxMarks, Math.max(0, Number(turn.awarded_marks ?? 0)));
    const breakdown = Array.isArray(turn.marks_breakdown)
      ? turn.marks_breakdown.map((b) => ({
          code: String(b.code || b.mark || "M"),
          earned: Boolean(b.earned),
          reason: typeof b.reason === "string" ? b.reason : "",
        }))
      : [];
    state.editingMarksTurnId = turnId;
    state.editingMarksDraft = {
      turnId,
      marks: currentMarks,
      maxMarks,
      breakdown,
      note: turn.student_mark_note || "",
      saving: false,
    };
    renderThread();
  }

  async function handleSaveEditedMarks() {
    const d = state.editingMarksDraft;
    if (!d || d.saving || !state.activeSessionId) return;
    d.saving = true;
    renderThread();
    try {
      const res = await invokeTutorFunction({
        action: "update_student_marks",
        session_id: state.activeSessionId,
        turn_id: d.turnId,
        student_awarded_marks: d.marks,
        student_marks_breakdown: d.breakdown,
        student_note: d.note || "",
      });
      if (res?.turn?.id) {
        const idx = state.activeTurns.findIndex((t) => t.id === res.turn.id);
        if (idx >= 0) state.activeTurns[idx] = res.turn;
      }
      state.editingMarksTurnId = null;
      state.editingMarksDraft = null;
      renderThread();
    } catch (err) {
      d.saving = false;
      renderThread();
      showBanner("warn", err.message || "Could not save your marks.", { dismissible: true });
    }
  }

  function openNextQuestionDialog() {
    if (state.sending || !state.activeSessionId || state.profile?.is_locked) return;
    if (!els.nextQOverlay) {
      handleNextQuestion({ topicPreference: "system", difficultyFeedback: null });
      return;
    }

    const activeTopicId = state.activeParts?.[0]?.topic_id || null;
    const activeTopic = state.topics.find((t) => t.id === activeTopicId);
    const topicName = activeTopic?.name || "this topic";

    if (els.nextQSubtitle) {
      els.nextQSubtitle.textContent = activeTopic
        ? `Just finished a ${state.activePaper} question on ${topicName}.`
        : `Choose how to pick your next ${state.activePaper} question.`;
    }
    if (els.nextQSameTitle) {
      els.nextQSameTitle.textContent = `Stick with ${topicName}`;
    }

    // Decide whether to show the occasional Too Easy / Just Right / Too Hard pulse
    const stemId = state.activeStem?.id;
    const stemTurns = state.activeTurns.filter(
      (t) => t.stem_id === stemId && t.verdict !== "system" && t.verdict !== "clarification"
    );
    const latestGraded = stemTurns[stemTurns.length - 1] || null;
    const maxM = Number(latestGraded?.max_marks ?? 0);
    const earnedM = Number(latestGraded?.awarded_marks ?? 0);
    const ratio = maxM > 0 ? earnedM / maxM : null;
    const revealed = stemTurns.some((t) => t.stage_after === "teach");

    const didVeryWell = ratio !== null && ratio >= 0.85 && !revealed && stemTurns.length <= 2;
    const didVeryPoorly = revealed || (ratio !== null && ratio < 0.4);
    const shouldPromptDiff = (didVeryWell || didVeryPoorly) && state.stemsSinceDiffPrompt >= 2;

    state.nextQDialogShowDiff = shouldPromptDiff;
    state.nextQDialogDiffFeedback = "just_right";

    if (els.nextQDiffBox) {
      els.nextQDiffBox.classList.toggle("hidden", !shouldPromptDiff);
      if (shouldPromptDiff && els.nextQDiffLabel) {
        els.nextQDiffLabel.textContent = didVeryWell
          ? "Strong work on that one! How did the difficulty feel?"
          : "That question was challenging — how did the difficulty feel?";
      }
      els.nextQDiffBox.querySelectorAll(".next-q-diff-pill").forEach((pill) => {
        pill.classList.toggle("selected", pill.getAttribute("data-diff") === "just_right");
      });
    }

    els.nextQOverlay.classList.remove("hidden");
  }

  function closeNextQuestionDialog() {
    if (els.nextQOverlay) els.nextQOverlay.classList.add("hidden");
  }

  async function handleNextQuestion({ topicPreference = "system", difficultyFeedback = null } = {}) {
    if (state.sending || !state.activeSessionId || state.profile?.is_locked) return;
    closeNextQuestionDialog();
    if (state.nextQDialogShowDiff) {
      state.stemsSinceDiffPrompt = 0;
    } else {
      state.stemsSinceDiffPrompt += 1;
    }
    state.editingMarksTurnId = null;
    state.editingMarksDraft = null;
    state.sending = true;
    syncComposerLockState();
    startPending("next");
    try {
      const payload = {
        action: "next_question",
        session_id: state.activeSessionId,
        topic_preference: topicPreference,
      };
      if (difficultyFeedback) {
        payload.difficulty_feedback = difficultyFeedback;
      }
      const res = await invokeTutorFunction(payload);
      stopPending();
      showBanner(null, "");
      if (!applyEdgeResponseDirect(res)) {
        await loadSessions();
        await selectSession(state.activeSessionId);
      }
    } catch (err) {
      stopPending();
      renderThread();
      showBanner("info", err.message);
    } finally {
      state.sending = false;
      syncComposerLockState();
    }
  }

  async function toggleSessionTimer(sessionId, running) {
    if (!sessionId || state.profile?.is_locked) return;
    try {
      const res = await invokeTutorFunction({
        action: "toggle_session_timer",
        session_id: sessionId,
        running: Boolean(running),
      });
      if (res?.session?.id) {
        if (running) {
          for (const s of state.sessions) {
            if (s.id !== res.session.id && s.timer_running) {
              s.elapsed_active_seconds = computeSessionElapsedSeconds(s);
              s.timer_running = false;
              s.timer_started_at = null;
            }
          }
        }
        upsertSessionInState(res.session);
        renderSessionList();
        syncComposerLockState();
        if (state.tutorDrawerOpen && state.sidepanelTab === "overview") {
          renderOverviewPane();
        }
      }
    } catch (err) {
      showBanner("warn", err.message || "Could not update session timer.", { dismissible: true });
    }
  }

  async function handleEndSession() {
    if (state.sending || !state.activeSessionId) return;
    const activeSession = state.sessions.find((s) => s.id === state.activeSessionId);
    if (!activeSession) return;
    // End Session stops the timer (green -> red stop sign); clicking again resumes (red -> green)!
    const nextRunning = !Boolean(activeSession.timer_running);
    await toggleSessionTimer(activeSession.id, nextRunning);
  }

  async function handleSendTurn(event) {
    event.preventDefault();
    const text = composeFullSubmissionText().trim();
    if (!text || text.length > CFG.MAX_MESSAGE_LENGTH || state.sending || !state.activeSessionId) {
      return;
    }

    const prevLines = state.composerLines.slice();
    const prevInput = els.composerInput.value;
    const prevMath = els.mathField ? els.mathField.value : "";

    state.sending = true;
    state.composerLines = [];
    state.editingLineIdx = null;
    els.composerInput.value = "";
    if (els.mathField) els.mathField.value = "";
    renderComposerLines();
    if (state.mathMode) {
      setMathMode(false, { commitActive: false });
    }
    updateComposerMetrics();
    startPending("send", text);

    try {
      const res = await invokeTutorFunction({
        action: "send_turn",
        session_id: state.activeSessionId,
        message: text,
      });
      stopPending();
      if (!applyEdgeResponseDirect(res)) {
        await loadSessions();
        await selectSession(state.activeSessionId);
      }
    } catch (err) {
      stopPending();
      // Restore student working if the request failed so they never lose anything
      state.composerLines = prevLines;
      els.composerInput.value = prevInput;
      if (els.mathField) els.mathField.value = prevMath;
      renderComposerLines();
      updateComposerMetrics();
      renderThread();
      showBanner("info", err.message);
    } finally {
      state.sending = false;
      syncComposerLockState();
    }
  }

  /* ---------- Composer, MathLive, & Smart KaTeX Preview ---------- */

  function updateComposerMetrics() {
    const composed = composeFullSubmissionText();
    const len = composed.length;
    els.charCount.textContent = `${len} / ${CFG.MAX_MESSAGE_LENGTH}`;
    els.charCount.classList.toggle("near-limit", len > CFG.MAX_MESSAGE_LENGTH * 0.85);

    if (!state.mathMode) {
      const val = els.composerInput.value;
      els.composerInput.style.height = "auto";
      els.composerInput.style.height = `${Math.min(200, Math.max(48, els.composerInput.scrollHeight))}px`;

      // Live KaTeX preview for plain-text math shortcuts (no raw LaTeX ever shown)
      const autoFormatted = autoFormatStudentMath(val);
      const hasMath = val.trim().length > 0 && autoFormatted !== val;

      if (hasMath) {
        els.katexPreview.classList.remove("hidden");
        els.katexPreviewBody.innerHTML = formatPlainToHtml(autoFormatted);
        renderMath(els.katexPreviewBody);
      } else {
        els.katexPreview.classList.add("hidden");
        els.katexPreviewBody.innerHTML = "";
      }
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

  function insertPartTemplate() {
    const labels = getActivePartLabels();
    if (labels.length < 2) return;
    const template = labels.map((l) => `${l} `).join("\n");
    const el = els.composerInput;
    if (!el.value.trim()) {
      el.value = template;
      const firstLineEnd = `${labels[0]} `.length;
      el.focus();
      el.setSelectionRange(firstLineEnd, firstLineEnd);
    } else {
      const prefix = el.value.endsWith("\n") ? "" : "\n";
      el.value = el.value + prefix + template;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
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
      const layer = i % 9 === 0 ? 2 : i % 3 === 0 ? 1 : 0;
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

  /* ---------- Antigravity-Style Composer Snowfall ---------- */

  const composerSnow = {
    rafId: null,
    flakes: [],
    width: 0,
    height: 58,
    resizeBound: false,
  };

  function resizeComposerSnowCanvas() {
    const canvas = document.getElementById("composer-snow-canvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width || window.innerWidth * 0.8));
    const h = 58;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    composerSnow.width = w;
    composerSnow.height = h;
  }

  function initComposerFlakes() {
    const count = Math.min(72, Math.max(34, Math.round(composerSnow.width / 18)));
    const flakes = [];
    for (let i = 0; i < count; i++) {
      flakes.push({
        x: Math.random() * composerSnow.width,
        y: Math.random() * composerSnow.height,
        r: 0.75 + Math.random() * 1.45,
        vy: 0.22 + Math.random() * 0.36,
        vx: (Math.random() - 0.5) * 0.16,
        phase: Math.random() * Math.PI * 2,
        freq: 0.008 + Math.random() * 0.012,
        alpha: 0.35 + Math.random() * 0.52,
      });
    }
    composerSnow.flakes = flakes;
  }

  function drawComposerSnow(ctx, advance) {
    ctx.clearRect(0, 0, composerSnow.width, composerSnow.height);
    for (const f of composerSnow.flakes) {
      if (advance) {
        f.phase += f.freq;
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.phase) * 0.18;
        if (f.y > composerSnow.height + 4) {
          f.y = -3;
          f.x = Math.random() * composerSnow.width;
        }
        if (f.x < -4) f.x = composerSnow.width + 4;
        if (f.x > composerSnow.width + 4) f.x = -4;
      }
      ctx.fillStyle = `rgba(240, 248, 255, ${f.alpha})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function startComposerSnow() {
    const canvas = document.getElementById("composer-snow-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    resizeComposerSnowCanvas();
    initComposerFlakes();

    if (!composerSnow.resizeBound) {
      composerSnow.resizeBound = true;
      window.addEventListener("resize", () => {
        if (els.appShell.classList.contains("hidden")) return;
        resizeComposerSnowCanvas();
        initComposerFlakes();
      });
    }

    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      drawComposerSnow(ctx, false);
      return;
    }

    if (composerSnow.rafId) return;
    const tick = () => {
      if (els.appShell.classList.contains("hidden")) {
        composerSnow.rafId = null;
        return;
      }
      drawComposerSnow(ctx, true);
      composerSnow.rafId = window.requestAnimationFrame(tick);
    };
    composerSnow.rafId = window.requestAnimationFrame(tick);
  }

  function stopComposerSnow() {
    if (composerSnow.rafId) {
      window.cancelAnimationFrame(composerSnow.rafId);
      composerSnow.rafId = null;
    }
  }

  function showSignedOut() {
    state.authUser = null;
    state.profile = null;
    state.sessions = [];
    state.activeSessionId = null;
    state.stemsById = {};
    state.partsByStemId = {};
    state.signedMarkSchemes = {};
    state.onboardingStepIdx = 0;
    state.composerLines = [];
    state.editingLineIdx = null;
    state.activeWarningBanner = null;
    if (state.mathMode) setMathMode(false, { commitActive: false });
    renderComposerLines();
    stopPending();
    stopComposerSnow();
    if (state.cooldownTimer) clearInterval(state.cooldownTimer);
    els.onboardingOverlay.classList.add("hidden");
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
  els.newSessionBtn.addEventListener("click", openNewSessionModal);
  els.endSessionBtn.addEventListener("click", handleEndSession);
  els.composerForm.addEventListener("submit", handleSendTurn);
  if (els.submitOnboardingBtn) {
    els.submitOnboardingBtn.addEventListener("click", handleOnboardingNextOrSubmit);
  }
  if (els.onboardingBackBtn) {
    els.onboardingBackBtn.addEventListener("click", () => {
      if (state.sending || state.onboardingStepIdx <= 0) return;
      state.onboardingStepIdx -= 1;
      renderOnboardingOverlay();
    });
  }

  els.toggleSidebarBtn.addEventListener("click", () => {
    els.appShell.classList.toggle("sidebar-collapsed");
    // Re-fit composer snowfall width after sidebar transition
    setTimeout(() => {
      if (!els.appShell.classList.contains("hidden")) {
        resizeComposerSnowCanvas();
      }
    }, 220);
  });

  async function handlePaperChange(nextPaper) {
    state.activePaper = nextPaper === "P3" ? "P3" : "P1";
    state.onboardingStepIdx = 0;
    els.paperSelect.value = state.activePaper;
    if (els.onboardingPaperSelect) els.onboardingPaperSelect.value = state.activePaper;
    await loadTopics();
    if (state.profile && !state.profile.onboarding_completed) {
      renderOnboardingOverlay();
    } else {
      renderThread();
    }
  }

  els.paperSelect.addEventListener("change", () => handlePaperChange(els.paperSelect.value));
  if (els.onboardingPaperSelect) {
    els.onboardingPaperSelect.addEventListener("change", () =>
      handlePaperChange(els.onboardingPaperSelect.value)
    );
  }

  els.composerInput.addEventListener("input", updateComposerMetrics);
  els.composerInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      els.composerInput.blur();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!els.sendBtn.disabled) {
        els.composerForm.requestSubmit();
      }
    }
  });

  if (els.mathField) {
    configureMathFieldForIpad(false);
    if (window.customElements && typeof window.customElements.whenDefined === "function") {
      window.customElements.whenDefined("math-field").then(() => configureMathFieldForIpad(state.mathMode)).catch(() => {});
    }
    els.mathField.addEventListener("input", updateComposerMetrics);
    els.mathField.addEventListener("focus", () => {
      syncMathVirtualKeyboardInset();
      setTimeout(syncMathVirtualKeyboardInset, 160);
    });
    els.mathField.addEventListener("blur", () => {
      setTimeout(syncMathVirtualKeyboardInset, 160);
    });
    // Capture-phase keydown so MathLive cannot swallow Escape
    els.mathField.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setMathMode(false, { commitActive: true });
          return;
        }
        if (e.key === "Enter" && e.shiftKey) {
          e.preventDefault();
          commitActiveMathLine();
          els.mathField.focus();
        } else if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          if (state.editingLineIdx !== null) {
            commitActiveMathLine();
            els.mathField.focus();
          } else if (!els.sendBtn.disabled) {
            els.composerForm.requestSubmit();
          }
        }
      },
      true
    );
  }

  function bindTouchSafeAction(el, handler) {
    if (!el) return;
    let lastHandled = 0;
    const invoke = (e) => {
      if (el.disabled) return;
      const now = Date.now();
      if (now - lastHandled < 280) return;
      lastHandled = now;
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      handler();
    };
    // pointerdown fires BEFORE iPad Safari blur/keyboard collapse can swallow the tap
    el.addEventListener("pointerdown", invoke);
    el.addEventListener("click", invoke);
  }

  bindTouchSafeAction(els.mathExitBtn, () => {
    setMathMode(false, { commitActive: true });
  });

  // Use click when entering ∑ Math so browser preserves user-gesture focus into Shadow DOM math-field;
  // use pointerdown when exiting ← Text so iPad keyboard collapse never swallows the tap.
  if (els.mathToggleBtn) {
    els.mathToggleBtn.addEventListener("pointerdown", (e) => {
      if (els.mathToggleBtn.disabled || !state.mathMode) return;
      const now = Date.now();
      if (now - lastMathToggleTs < 280) return;
      lastMathToggleTs = now;
      e.preventDefault();
      e.stopPropagation();
      setMathMode(false, { commitActive: true });
    });
    els.mathToggleBtn.addEventListener("click", () => {
      if (els.mathToggleBtn.disabled) return;
      const now = Date.now();
      if (now - lastMathToggleTs < 280) return;
      lastMathToggleTs = now;
      setMathMode(!state.mathMode, { commitActive: true });
    });
  }

  bindTouchSafeAction(els.mathCancelEditBtn, () => {
    cancelEditingComposerLine();
  });

  if (els.partTemplateBtn) {
    els.partTemplateBtn.addEventListener("click", () => {
      if (state.mathMode) setMathMode(false, { commitActive: true });
      insertPartTemplate();
    });
  }

  els.mathToolbar.querySelectorAll(".math-chip").forEach((chip) => {
    bindTouchSafeAction(chip, () => {
      const latex = chip.getAttribute("data-latex");
      if (latex && els.mathField && typeof els.mathField.executeCommand === "function") {
        els.mathField.executeCommand(["insert", latex]);
        els.mathField.focus();
        updateComposerMetrics();
      }
    });
  });

  bindTouchSafeAction(els.mathAddLineBtn, () => {
    commitActiveMathLine();
    if (els.mathField) els.mathField.focus();
  });

  bindTouchSafeAction(els.mathClearBtn, () => {
    if (els.mathField) {
      els.mathField.value = "";
      els.mathField.focus();
      updateComposerMetrics();
    }
  });

  els.lightbox.addEventListener("click", () => {
    els.lightbox.classList.add("hidden");
    els.lightboxImg.src = "";
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (els.newSessionOverlay && !els.newSessionOverlay.classList.contains("hidden")) {
        closeNewSessionModal();
      } else if (els.profileOverlay && !els.profileOverlay.classList.contains("hidden")) {
        closeLearnerProfileModal();
      } else if (els.nextQOverlay && !els.nextQOverlay.classList.contains("hidden")) {
        closeNextQuestionDialog();
      } else if (els.welcomeIntroOverlay && !els.welcomeIntroOverlay.classList.contains("hidden")) {
        dismissWelcomeIntro();
      } else if (!els.lightbox.classList.contains("hidden")) {
        els.lightbox.classList.add("hidden");
        els.lightboxImg.src = "";
      } else if (state.mathMode) {
        setMathMode(false, { commitActive: true });
      } else if (state.tutorDrawerOpen) {
        setTutorDrawerOpen(false);
      }
    }
  });

  /* ---------- Welcome Intro & Ask Tutor Side Drawer ---------- */

  const MAX_ASK_TUTOR_PER_STEM = 5;

  function welcomeIntroStorageKey() {
    const uid = state.authUser?.id || state.profile?.username || "anon";
    return `makingastar_welcome_intro_v1_${uid}`;
  }

  function maybeShowWelcomeIntro(force = false) {
    if (!els.welcomeIntroOverlay) return;
    if (!force) {
      try {
        if (localStorage.getItem(welcomeIntroStorageKey()) === "1") return;
      } catch (_e) { /* ignore */ }
    }
    const firstName = (state.profile?.display_label || state.profile?.username || "").trim();
    if (els.welcomeIntroTitle) {
      els.welcomeIntroTitle.textContent = firstName
        ? `Welcome, ${firstName} — Your Personal Math Tutor`
        : "Your Personal Math Tutor";
    }
    els.welcomeIntroOverlay.classList.remove("hidden");
  }

  function dismissWelcomeIntro() {
    if (els.welcomeIntroOverlay) {
      els.welcomeIntroOverlay.classList.add("hidden");
    }
    try {
      localStorage.setItem(welcomeIntroStorageKey(), "1");
    } catch (_e) { /* ignore */ }
  }

  function currentTutorKey() {
    if (!state.activeSessionId || !state.activeStem?.id) return null;
    return `${state.activeSessionId}:${state.activeStem.id}`;
  }

  function syncAskTutorButton() {
    if (!els.askTutorBtn) return;
    const hasActiveQuestion = Boolean(state.activeSessionId && state.activeStem?.id);
    els.askTutorBtn.classList.toggle("hidden", !hasActiveQuestion);
    if (!hasActiveQuestion && state.tutorDrawerOpen) {
      state.tutorDrawerOpen = false;
      if (els.tutorDrawer) els.tutorDrawer.classList.add("hidden");
      if (els.tutorDrawerBackdrop) els.tutorDrawerBackdrop.classList.add("hidden");
    }
    els.askTutorBtn.classList.toggle("active", state.tutorDrawerOpen && hasActiveQuestion);
    els.askTutorBtn.setAttribute("aria-expanded", String(Boolean(state.tutorDrawerOpen && hasActiveQuestion)));
  }

  function setSidepanelTab(tab) {
    state.sidepanelTab = tab === "overview" ? "overview" : "tutor";
    if (els.sidepanelTabTutor) {
      const active = state.sidepanelTab === "tutor";
      els.sidepanelTabTutor.classList.toggle("active", active);
      els.sidepanelTabTutor.setAttribute("aria-selected", String(active));
    }
    if (els.sidepanelTabOverview) {
      const active = state.sidepanelTab === "overview";
      els.sidepanelTabOverview.classList.toggle("active", active);
      els.sidepanelTabOverview.setAttribute("aria-selected", String(active));
    }
    if (els.sidepanelPaneTutor) {
      els.sidepanelPaneTutor.classList.toggle("hidden", state.sidepanelTab !== "tutor");
    }
    if (els.sidepanelPaneOverview) {
      els.sidepanelPaneOverview.classList.toggle("hidden", state.sidepanelTab !== "overview");
    }
    if (state.tutorDrawerOpen) {
      if (state.sidepanelTab === "overview") {
        renderOverviewPane();
      } else {
        loadTutorMessagesForCurrentStem().then(() => renderTutorDrawer());
      }
    }
  }

  function renderOverviewPane() {
    if (!els.overviewBody) return;
    const session = state.sessions.find((s) => s.id === state.activeSessionId);
    if (!session) {
      els.overviewBody.innerHTML = `<div class="tutor-empty-card">Start or select a session to see your live overview.</div>`;
      return;
    }

    const running = Boolean(session.timer_running);
    const elapsedSec = computeSessionElapsedSeconds(session);

    // Aggregate per-stem progress inside this session
    const stemOrder = [];
    const stemStats = new Map();
    for (const t of state.activeTurns) {
      if (!t.stem_id) continue;
      if (!stemStats.has(t.stem_id)) {
        stemOrder.push(t.stem_id);
        stemStats.set(t.stem_id, { earned: 0, max: Number(t.max_marks ?? 0), attempts: 0, taught: false, done: false });
      }
      const st = stemStats.get(t.stem_id);
      if (Number(t.max_marks ?? 0) > st.max) st.max = Number(t.max_marks ?? 0);
      if (t.verdict !== "system" && t.verdict !== "clarification") {
        st.attempts += 1;
        if (Number(t.awarded_marks ?? 0) > st.earned) st.earned = Number(t.awarded_marks ?? 0);
        if (t.verdict === "correct" || t.stage_after === "summary") st.done = true;
        if (t.stage_after === "teach") {
          st.taught = true;
          st.done = true;
        }
      }
    }

    let totalEarned = 0;
    let totalMax = 0;
    for (const st of stemStats.values()) {
      if (st.attempts > 0) {
        totalEarned += st.earned;
        totalMax += st.max;
      }
    }

    const qItemsHtml = stemOrder
      .map((sid, idx) => {
        const stem = state.stemsById[sid];
        const st = stemStats.get(sid);
        const ref = stem?.source_ref || sid;
        let badge = `<span class="pill">In progress</span>`;
        if (st.attempts > 0) {
          const cls = st.earned >= st.max && st.max > 0 ? "good" : st.earned > 0 ? "accent" : "warn";
          badge = `<span class="pill ${cls}">${st.earned}/${st.max}${st.earned >= st.max && st.max > 0 ? " ✓" : ""}</span>`;
        }
        return `
          <button type="button" class="overview-q-item" data-jump-stem="${escapeHtml(sid)}">
            <span><strong>Q${idx + 1}</strong> · ${escapeHtml(ref)}</span>
            ${badge}
          </button>
        `;
      })
      .join("");

    els.overviewBody.innerHTML = `
      <div class="overview-status-card">
        <div class="overview-status-row">
          <span class="pill accent">${escapeHtml(session.paper)} · ${escapeHtml(studyModeLabel(session.study_mode))}</span>
          <span class="pill ${running ? "good" : "danger"}">${running ? "Live" : "Stopped"}</span>
        </div>
        <div class="overview-status-row">
          <div class="overview-timer-big">
            <span class="status-dot ${running ? "live" : "stopped"}"></span>
            <span id="overview-live-timer">${escapeHtml(formatClockMMSS(elapsedSec))}</span>
          </div>
          <button id="overview-toggle-timer-btn" class="btn-end-session ${running ? "" : "resume"}" type="button">
            ${running ? "End Session" : "Resume Session"}
          </button>
        </div>
        <div class="faint-note">
          ${running ? "Click End Session to pause the timer (turns red). Returning resumes right where you left off." : "Session stopped. Click Resume Session or submit working to go live again."}
        </div>
      </div>

      <div class="overview-kpi-row">
        <div class="overview-kpi">
          <div class="overview-kpi-label">Questions</div>
          <div class="overview-kpi-val">${stemOrder.length}</div>
        </div>
        <div class="overview-kpi">
          <div class="overview-kpi-label">Session Marks</div>
          <div class="overview-kpi-val">${totalMax > 0 ? `${totalEarned} / ${totalMax}` : "—"}</div>
        </div>
      </div>

      <div>
        <div class="faint-note" style="margin-bottom:6px;">Questions in this session (click to jump):</div>
        <div class="overview-q-list">${qItemsHtml || `<div class="faint-note">No questions yet.</div>`}</div>
      </div>
    `;

    const toggleBtn = document.getElementById("overview-toggle-timer-btn");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", handleEndSession);
    }
    els.overviewBody.querySelectorAll("[data-jump-stem]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sid = btn.getAttribute("data-jump-stem");
        const card = els.threadInner.querySelector(`[data-stem-card="${CSS.escape(sid)}"]`);
        if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  async function setTutorDrawerOpen(open) {
    const hasActiveQuestion = Boolean(state.activeSessionId && state.activeStem?.id);
    state.tutorDrawerOpen = Boolean(open && hasActiveQuestion);
    if (els.tutorDrawer) {
      els.tutorDrawer.classList.toggle("hidden", !state.tutorDrawerOpen);
    }
    if (els.tutorDrawerBackdrop) {
      els.tutorDrawerBackdrop.classList.toggle("hidden", !state.tutorDrawerOpen);
    }
    // On laptop widths (1024-1380px), collapse the left sidebar automatically so both PNG and Ask Tutor stay wide & readable
    if (state.tutorDrawerOpen && window.innerWidth >= 1024 && window.innerWidth < 1380) {
      els.appShell.classList.add("sidebar-collapsed");
    }
    syncAskTutorButton();
    if (state.tutorDrawerOpen) {
      if (state.sidepanelTab === "overview") {
        renderOverviewPane();
      } else {
        await loadTutorMessagesForCurrentStem();
        renderTutorDrawer();
        if (els.tutorDrawerInput) els.tutorDrawerInput.focus();
      }
    }
  }

  async function loadTutorMessagesForCurrentStem() {
    const key = currentTutorKey();
    if (!key) return [];
    if (Array.isArray(state.tutorMessagesByKey[key])) {
      return state.tutorMessagesByKey[key];
    }
    const { data, error } = await supabaseClient
      .from("tutor_questions")
      .select("id, student_question, tutor_reply, verdict, quick_prompt_kind, is_flagged, created_at")
      .eq("session_id", state.activeSessionId)
      .eq("stem_id", state.activeStem.id)
      .order("created_at", { ascending: true });
    if (!error) {
      state.tutorMessagesByKey[key] = data || [];
    } else {
      state.tutorMessagesByKey[key] = [];
    }
    return state.tutorMessagesByKey[key];
  }

  function formatTutorReplyWithSteps(rawText) {
    const src = String(rawText || "").trim();
    if (!src) return "";
    // Split on blank lines or before "Step N" headers so each concept step becomes highlightable
    const normalized = src.replace(/\n(?=(?:\*\*)?Step\s+\d+\b)/gi, "\n\n");
    const blocks = normalized.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    const hasStepBlocks = blocks.some((b) => /^(?:\d+\.\s*)?(?:\*\*)?Step\s+\d+\b/i.test(b));
    if (!hasStepBlocks) {
      return formatPlainToHtml(src);
    }
    return blocks
      .map((blk) => {
        if (/^(?:\d+\.\s*)?(?:\*\*)?Step\s+\d+\b/i.test(blk)) {
          const firstLine = blk.split("\n")[0].replace(/\*\*/g, "").trim().slice(0, 140);
          return `
            <div class="tutor-step-block" data-step-label="${escapeHtml(firstLine)}" title="Click to highlight this step for an example or deeper concept explanation">
              <div>${formatPlainToHtml(blk)}</div>
              <div class="tutor-step-actions hidden">
                <button type="button" class="tutor-step-action-btn" data-step-act="example">Similar example for this step</button>
                <button type="button" class="tutor-step-action-btn" data-step-act="concept">Explain this concept more</button>
              </div>
            </div>
          `;
        }
        return `<div>${formatPlainToHtml(blk)}</div>`;
      })
      .join("");
  }

  function renderTutorDrawer() {
    if (!els.tutorDrawerMessages) return;
    const key = currentTutorKey();
    const rows = key && Array.isArray(state.tutorMessagesByKey[key]) ? state.tutorMessagesByKey[key] : [];
    const answeredCount = rows.filter((r) => r.verdict === "answered").length;
    const remaining = Math.max(0, MAX_ASK_TUTOR_PER_STEM - answeredCount);

    if (els.tutorDrawerRemaining) {
      els.tutorDrawerRemaining.textContent = `${remaining} left`;
      els.tutorDrawerRemaining.className = remaining > 0 ? "pill accent" : "pill warn";
    }

    const partsHtml = [];
    if (rows.length === 0 && !state.tutorSending) {
      partsHtml.push(`
        <div class="tutor-empty-card">
          <strong>Step-by-step concepts &amp; examples</strong>
          Pick an option above or ask a question below. No marks deducted.
        </div>
      `);
    }

    for (const r of rows) {
      const bodyHtml = r.is_flagged ? formatPlainToHtml(r.tutor_reply) : formatTutorReplyWithSteps(r.tutor_reply);
      partsHtml.push(`
        <div class="tutor-bubble-student">${formatPlainToHtml(r.student_question)}</div>
        <div class="tutor-bubble-reply ${r.is_flagged ? "flagged" : ""}">
          ${bodyHtml}
          <div class="tutor-bubble-meta">${r.is_flagged ? "Notice" : "Tutor · No marks"}</div>
        </div>
      `);
    }

    if (state.tutorSending) {
      if (state.tutorPendingText) {
        partsHtml.push(`<div class="tutor-bubble-student">${formatPlainToHtml(state.tutorPendingText)}</div>`);
      }
      partsHtml.push(`
        <div class="tutor-bubble-reply">
          <div class="thinking-card" style="padding:2px 0;border:none;background:none;">
            <span class="spinner-ring" aria-hidden="true">
              <svg class="spinner-ring-svg" viewBox="0 0 28 28">
                <circle class="spinner-track" cx="14" cy="14" r="11"></circle>
                <circle class="spinner-arc" cx="14" cy="14" r="11"></circle>
              </svg>
            </span>
            <span>Preparing step-by-step concepts…</span>
          </div>
        </div>
      `);
    }

    els.tutorDrawerMessages.innerHTML = partsHtml.join("");
    renderMath(els.tutorDrawerMessages);

    // Wire clickable/highlightable step cards inside tutor replies
    els.tutorDrawerMessages.querySelectorAll(".tutor-step-block").forEach((stepEl) => {
      stepEl.addEventListener("click", (ev) => {
        if (ev.target && ev.target.closest(".tutor-step-action-btn")) return;
        const already = stepEl.classList.contains("highlighted");
        els.tutorDrawerMessages.querySelectorAll(".tutor-step-block.highlighted").forEach((other) => {
          other.classList.remove("highlighted");
          const acts = other.querySelector(".tutor-step-actions");
          if (acts) acts.classList.add("hidden");
        });
        if (!already) {
          stepEl.classList.add("highlighted");
          const acts = stepEl.querySelector(".tutor-step-actions");
          if (acts) acts.classList.remove("hidden");
        }
      });

      const stepLabel = stepEl.getAttribute("data-step-label") || "this step";
      stepEl.querySelectorAll(".tutor-step-action-btn").forEach((btn) => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const act = btn.getAttribute("data-step-act");
          if (act === "example") {
            submitAskTutor(`Can you show a similar worked example (with different numbers) focusing on: ${stepLabel}?`, "similar_example");
          } else {
            submitAskTutor(`Can you explain the concept behind "${stepLabel}" in a bit more detail?`, "custom");
          }
        });
      });
    });

    els.tutorDrawerMessages.scrollTop = els.tutorDrawerMessages.scrollHeight;

    const disabled = state.tutorSending || remaining <= 0;
    if (els.tutorDrawerInput) {
      els.tutorDrawerInput.disabled = disabled;
      els.tutorDrawerInput.placeholder =
        remaining <= 0
          ? "Limit reached on this question — try writing your working on the left!"
          : "Ask about any concept or step...";
    }
    if (els.tutorDrawerSendBtn) {
      els.tutorDrawerSendBtn.disabled = disabled;
    }
    if (els.tutorDrawer) {
      els.tutorDrawer.querySelectorAll(".tutor-quick-chip, .tutor-step-action-btn").forEach((chip) => {
        chip.disabled = disabled;
      });
    }
  }

  async function submitAskTutor(questionText, quickKind = "custom") {
    const text = String(questionText || "").trim();
    const key = currentTutorKey();
    if (!text || !key || state.tutorSending) return;

    state.tutorSending = true;
    state.tutorPendingText = text;
    if (quickKind === "custom" && els.tutorDrawerInput) {
      els.tutorDrawerInput.value = "";
    }
    renderTutorDrawer();

    try {
      const res = await invokeTutorFunction({
        action: "ask_tutor",
        session_id: state.activeSessionId,
        message: text,
        quick_prompt_kind: quickKind,
      });

      if (res.profile) {
        state.profile = { ...state.profile, ...res.profile };
      }
      if (res.penalty?.warning_banner && !res.penalty.is_locked && !(res.penalty.cooldown_seconds > 0)) {
        state.activeWarningBanner = {
          kind: Number(res.penalty.new_strike_count ?? 1) >= 2 ? "danger" : "warn",
          text: res.penalty.warning_banner,
        };
      }
      if (res.entry) {
        if (!Array.isArray(state.tutorMessagesByKey[key])) {
          state.tutorMessagesByKey[key] = [];
        }
        state.tutorMessagesByKey[key].push(res.entry);
      }
      syncComposerLockState();
    } catch (err) {
      showBanner("warn", err.message || "Could not reach Ask Tutor right now.", { dismissible: true });
    } finally {
      state.tutorSending = false;
      state.tutorPendingText = null;
      renderTutorDrawer();
      if (els.tutorDrawerInput && !els.tutorDrawerInput.disabled) {
        els.tutorDrawerInput.focus();
      }
    }
  }

  if (els.aboutTutorBtn) {
    els.aboutTutorBtn.addEventListener("click", () => maybeShowWelcomeIntro(true));
  }
  if (els.welcomeIntroDismissBtn) {
    els.welcomeIntroDismissBtn.addEventListener("click", dismissWelcomeIntro);
  }
  if (els.welcomeIntroOverlay) {
    els.welcomeIntroOverlay.addEventListener("click", (e) => {
      if (e.target === els.welcomeIntroOverlay) dismissWelcomeIntro();
    });
  }
  if (els.nextQDiffBox) {
    els.nextQDiffBox.querySelectorAll(".next-q-diff-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        const val = pill.getAttribute("data-diff") || "just_right";
        state.nextQDialogDiffFeedback = val;
        els.nextQDiffBox.querySelectorAll(".next-q-diff-pill").forEach((p) => {
          p.classList.toggle("selected", p === pill);
        });
      });
    });
  }
  if (els.nextQSystemBtn) {
    els.nextQSystemBtn.addEventListener("click", () => {
      handleNextQuestion({
        topicPreference: "system",
        difficultyFeedback: state.nextQDialogShowDiff ? state.nextQDialogDiffFeedback : null,
      });
    });
  }
  if (els.nextQSameBtn) {
    els.nextQSameBtn.addEventListener("click", () => {
      handleNextQuestion({
        topicPreference: "same_topic",
        difficultyFeedback: state.nextQDialogShowDiff ? state.nextQDialogDiffFeedback : null,
      });
    });
  }
  if (els.nextQCancelBtn) {
    els.nextQCancelBtn.addEventListener("click", closeNextQuestionDialog);
  }
  if (els.nextQOverlay) {
    els.nextQOverlay.addEventListener("click", (e) => {
      if (e.target === els.nextQOverlay) closeNextQuestionDialog();
    });
  }
  if (els.askTutorBtn) {
    els.askTutorBtn.addEventListener("click", () => setTutorDrawerOpen(!state.tutorDrawerOpen));
  }
  if (els.tutorDrawerCloseBtn) {
    els.tutorDrawerCloseBtn.addEventListener("click", () => setTutorDrawerOpen(false));
  }
  if (els.tutorDrawerBackdrop) {
    els.tutorDrawerBackdrop.addEventListener("click", () => setTutorDrawerOpen(false));
  }
  if (els.tutorMoreOptionsBtn && els.tutorExtraChips) {
    els.tutorMoreOptionsBtn.addEventListener("click", () => {
      const nowHidden = els.tutorExtraChips.classList.toggle("hidden");
      els.tutorMoreOptionsBtn.classList.toggle("open", !nowHidden);
      els.tutorMoreOptionsBtn.setAttribute("aria-expanded", String(!nowHidden));
      els.tutorMoreOptionsBtn.textContent = nowHidden ? "More options ▾" : "Fewer options ▴";
    });
  }
  if (els.sidepanelTabTutor) {
    els.sidepanelTabTutor.addEventListener("click", () => setSidepanelTab("tutor"));
  }
  if (els.sidepanelTabOverview) {
    els.sidepanelTabOverview.addEventListener("click", () => setSidepanelTab("overview"));
  }
  if (els.newSessionCloseBtn) {
    els.newSessionCloseBtn.addEventListener("click", closeNewSessionModal);
  }
  if (els.newSessionOverlay) {
    els.newSessionOverlay.addEventListener("click", (e) => {
      if (e.target === els.newSessionOverlay) closeNewSessionModal();
    });
  }
  if (els.modeBtnAdaptive) {
    els.modeBtnAdaptive.addEventListener("click", () => handleNewSession({ studyMode: "adaptive" }));
  }
  if (els.modeBtnRetry) {
    els.modeBtnRetry.addEventListener("click", () => handleNewSession({ studyMode: "retry_missed" }));
  }
  if (els.modeBtnTopic) {
    els.modeBtnTopic.addEventListener("click", () => {
      if (els.modeTopicPicker) els.modeTopicPicker.classList.toggle("hidden");
    });
  }
  if (els.tutorDrawer) {
    els.tutorDrawer.querySelectorAll(".tutor-quick-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const kind = chip.getAttribute("data-kind") || "custom";
        const prompt = chip.getAttribute("data-prompt") || chip.textContent.trim();
        submitAskTutor(prompt, kind);
      });
    });
  }
  if (els.tutorDrawerForm) {
    els.tutorDrawerForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (els.tutorDrawerInput) {
        submitAskTutor(els.tutorDrawerInput.value, "custom");
      }
    });
  }
  if (els.tutorDrawerInput) {
    els.tutorDrawerInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        submitAskTutor(els.tutorDrawerInput.value, "custom");
      }
    });
  }

  /* ---------- Student Learner Profile Page ---------- */

  /**
   * Honest evidence-based confidence calculation (0-100 score -> Low / Medium / High).
   * Prevents Term-1 unit tests alone from claiming "High" confidence without full
   * syllabus coverage, tighter prediction bands, and independent unaided practice.
   */
  function computeCalibratedConfidence({
    latestPred,
    totalTopics,
    supCoveredCount,
    practiceCoveredCount,
    totalUnaided,
  }) {
    const tCount = Math.max(1, totalTopics || 8);
    if (!latestPred || latestPred.predicted_raw == null) {
      // Early estimate from tutor mastery only
      const score = Math.round(
        Math.min(1, practiceCoveredCount / tCount) * 28 + Math.min(1, totalUnaided / 12) * 22
      );
      if (score >= 42) return { tier: "medium", label: "Medium", cls: "accent", score, reason: "Based on tutor practice only (no supervised exam calibration yet)" };
      return { tier: "low", label: "Low", cls: "warn", score, reason: "Early estimate — complete more topics & tests to build confidence" };
    }

    const supCount = Math.max(0, Number(latestPred.supervised_count ?? 0));
    const bandWidth =
      Array.isArray(latestPred.band) && latestPred.band.length === 2
        ? Math.max(0, Number(latestPred.band[1]) - Number(latestPred.band[0]))
        : 16;

    // 1. Supervised test depth (max 30 pts; 4-5 unit tests earn 15-19 pts; 8+ earns full 30)
    const testPts = Math.min(1, supCount / 8) * 30;
    // 2. Supervised syllabus coverage (max 30 pts)
    const supCovPts = Math.min(1, supCoveredCount / tCount) * 30;
    // 3. Independent tutor practice breadth & unaided solves (max 25 pts)
    const pracPts =
      Math.min(1, practiceCoveredCount / tCount) * 15 +
      Math.min(1, totalUnaided / 12) * 10;
    // 4. Prediction band tightness (max 15 pts; wide ±8 P3 bands get only 4 pts)
    const bandPts = bandWidth <= 8 ? 15 : bandWidth <= 11 ? 10 : bandWidth <= 14 ? 7 : 4;

    const totalPts = Math.round(testPts + supCovPts + pracPts + bandPts);

    // High confidence is strictly gated: strong evidence score + near-full coverage + >=8 unaided solves + tight band
    const qualifiesHigh =
      totalPts >= 78 &&
      supCoveredCount >= Math.max(1, tCount - 1) &&
      totalUnaided >= 8 &&
      bandWidth <= 12;

    if (qualifiesHigh) {
      return {
        tier: "high",
        label: "High",
        cls: "good",
        score: totalPts,
        reason: `${supCount} supervised tests, ${supCoveredCount}/${tCount} topics covered, ${totalUnaided} unaided solves`,
      };
    }
    if (totalPts >= 45) {
      return {
        tier: "medium",
        label: "Medium",
        cls: "accent",
        score: totalPts,
        reason: `${supCount} supervised tests (${supCoveredCount}/${tCount} topics) · ${totalUnaided} unaided tutor solves`,
      };
    }
    return {
      tier: "low",
      label: "Low",
      cls: "warn",
      score: totalPts,
      reason: `Wide ±${Math.round(bandWidth / 2)} band or limited topic evidence (${supCoveredCount}/${tCount} supervised, ${totalUnaided} unaided)`,
    };
  }

  /**
   * Maps predicted raw mark (/75) + confidence tier to CAIE 9709 grade badge.
   * A* strictly requires >= 66/75 AND High confidence.
   */
  function computePredictedGrade(rawMark, maxMark, confidenceTier) {
    const pct75 = maxMark > 0 ? (rawMark / maxMark) * 75 : rawMark;
    if (pct75 >= 66) {
      if (confidenceTier === "high") {
        return { letter: "A*", gradeClass: "grade-astar", astarPendingConfidence: false };
      }
      return { letter: "A", gradeClass: "grade-a", astarPendingConfidence: true };
    }
    if (pct75 >= 56) return { letter: "A", gradeClass: "grade-a", astarPendingConfidence: false };
    if (pct75 >= 48) return { letter: "B", gradeClass: "grade-b", astarPendingConfidence: false };
    if (pct75 >= 40) return { letter: "C", gradeClass: "grade-c", astarPendingConfidence: false };
    if (pct75 >= 32) return { letter: "D", gradeClass: "grade-d", astarPendingConfidence: false };
    if (pct75 >= 24) return { letter: "E", gradeClass: "grade-e", astarPendingConfidence: false };
    return { letter: "U", gradeClass: "grade-u", astarPendingConfidence: false };
  }

  function renderGradeBadgeHtml(gradeInfo) {
    if (gradeInfo.gradeClass === "grade-astar") {
      return `
        <span class="grade-badge grade-astar" title="Predicted A* (High Confidence unlocked)">
          <span class="astar-sparkle s1" aria-hidden="true">✦</span>
          <span class="astar-sparkle s2" aria-hidden="true">✦</span>
          <span class="astar-sparkle s3" aria-hidden="true">✧</span>
          <span class="grade-badge-text">A*</span>
        </span>
      `;
    }
    return `<span class="grade-badge ${gradeInfo.gradeClass}">${escapeHtml(gradeInfo.letter)}</span>`;
  }

  function renderGradePathwayHtml(rawMark, maxMark) {
    const pct = Math.max(0, Math.min(100, (rawMark / Math.max(1, maxMark)) * 100));
    // Visual pathway maps 35/75 (47%) -> 75/75 (100%) across the yellow -> green -> A* track
    const normPos = Math.max(3, Math.min(97, ((pct - 40) / 60) * 100));
    return `
      <div class="grade-pathway-wrap" aria-label="Grade progression pathway">
        <div class="grade-pathway-track">
          <div class="grade-pathway-pin" style="left: ${normPos.toFixed(1)}%;"></div>
        </div>
        <div class="grade-pathway-ticks">
          <span>C</span>
          <span>B</span>
          <span>A</span>
          <span>A*</span>
        </div>
      </div>
    `;
  }

  function closeLearnerProfileModal() {
    if (els.profileOverlay) els.profileOverlay.classList.add("hidden");
  }

  async function openLearnerProfileModal() {
    if (!els.profileOverlay || !state.authUser || !state.profile) return;

    const displayName = (state.profile.display_label || state.profile.username || "Student").trim();
    const paper = state.activePaper || (state.profile.course === "P3" ? "P3" : "P1");
    const paperLabel = paper === "P3" ? "Paper 3 (A2 Pure)" : "Paper 1 (AS Pure)";

    if (els.profileModalKicker) {
      els.profileModalKicker.textContent = `Learner Profile · CAIE 9709 ${paperLabel}`;
    }
    if (els.profileModalName) {
      els.profileModalName.textContent = displayName;
    }
    if (els.profilePredictionCard) {
      els.profilePredictionCard.innerHTML = `<div class="faint-note">Loading your latest profile…</div>`;
    }
    if (els.profileTopicList) {
      els.profileTopicList.innerHTML = "";
    }
    els.profileOverlay.classList.remove("hidden");

    const [profRes, mastRes] = await Promise.all([
      supabaseClient
        .from("profiles")
        .select("display_label, course, predictions")
        .eq("id", state.authUser.id)
        .maybeSingle(),
      supabaseClient
        .from("mastery")
        .select("topic_id, score, self_rating, supervised_score, supervised_evidence_count, unsupervised_score, unaided_correct, total_attempts")
        .eq("user_id", state.authUser.id),
    ]);

    if (profRes?.data) {
      state.profile = { ...state.profile, ...profRes.data };
    }

    const masteryByTopic = new Map();
    for (const row of mastRes?.data || []) {
      masteryByTopic.set(row.topic_id, row);
    }

    const topicsForPaper = state.topics || [];
    const scoredValues = [];
    let supCoveredCount = 0;
    let practiceCoveredCount = 0;
    let totalUnaided = 0;

    const topicRowsHtml = topicsForPaper
      .map((t) => {
        const m = masteryByTopic.get(t.id);
        if (m) {
          if (Number(m.supervised_evidence_count ?? 0) > 0 || m.supervised_score != null) {
            supCoveredCount += 1;
          }
          if (Number(m.total_attempts ?? 0) > 0) {
            practiceCoveredCount += 1;
          }
          totalUnaided += Number(m.unaided_correct ?? 0);
        }

        let scoreVal = null;
        if (m && m.score != null && Number.isFinite(Number(m.score))) {
          scoreVal = Math.min(10, Math.max(0, Number(m.score)));
        } else if (m && m.self_rating != null && Number.isFinite(Number(m.self_rating))) {
          scoreVal = Math.min(10, Math.max(0, Number(m.self_rating)));
        }
        if (scoreVal !== null) scoredValues.push(scoreVal);

        const pct = scoreVal !== null ? Math.round((scoreVal / 10) * 100) : 0;
        const barCls = scoreVal === null ? "mid" : scoreVal >= 7.5 ? "high" : scoreVal >= 5 ? "mid" : "low";
        const scoreText = scoreVal !== null ? `${scoreVal.toFixed(1)}` : "—";

        return `
          <div class="profile-topic-row">
            <div class="profile-topic-name">
              <span class="profile-topic-code">${escapeHtml(t.code)}</span>
              <span>${escapeHtml(t.name)}</span>
            </div>
            <div class="profile-bar-track" aria-hidden="true">
              <div class="profile-bar-fill ${barCls}" style="width: ${pct}%;"></div>
            </div>
            <div class="profile-topic-score">${scoreText} <span class="faint-note">/ 10</span></div>
          </div>
        `;
      })
      .join("");

    if (els.profileTopicList) {
      els.profileTopicList.innerHTML =
        topicRowsHtml || `<div class="faint-note">No syllabus topics loaded yet.</div>`;
    }

    // Render Predicted Score + Grade Badge + Calibrated Confidence card
    const preds = state.profile?.predictions && typeof state.profile.predictions === "object"
      ? state.profile.predictions
      : {};
    const latestPred = preds[paper]?.latest || null;

    const conf = computeCalibratedConfidence({
      latestPred,
      totalTopics: topicsForPaper.length,
      supCoveredCount,
      practiceCoveredCount,
      totalUnaided,
    });

    if (els.profilePredictionCard) {
      if (latestPred && latestPred.predicted_raw != null) {
        const rawNum = Number(latestPred.predicted_raw);
        const maxNum = Number(latestPred.max || 75);
        const roundedRaw = Number.isInteger(rawNum) ? String(rawNum) : rawNum.toFixed(1);
        const gradeInfo = computePredictedGrade(rawNum, maxNum, conf.tier);
        const bandText =
          Array.isArray(latestPred.band) && latestPred.band.length === 2
            ? `Expected band: ${latestPred.band[0]}–${latestPred.band[1]} / ${maxNum}`
            : "";
        const astarGateNote = gradeInfo.astarPendingConfidence
          ? `<div class="astar-gate-note">On A* pace — build <strong>High</strong> confidence across topics to unlock A*</div>`
          : "";
        els.profilePredictionCard.innerHTML = `
          <div class="profile-pred-top">
            <div>
              <div class="profile-pred-label">Predicted ${escapeHtml(paper)} Exam Score</div>
              <div class="profile-pred-score-row">
                <div class="profile-pred-score">${escapeHtml(roundedRaw)} <span>/ ${escapeHtml(maxNum)}</span></div>
                ${renderGradeBadgeHtml(gradeInfo)}
              </div>
              ${bandText ? `<div class="profile-pred-range">${escapeHtml(bandText)}</div>` : ""}
              ${astarGateNote}
            </div>
            <div class="profile-pred-conf">
              <span class="profile-pred-conf-label">Confidence</span>
              <span class="pill ${conf.cls}" title="${escapeHtml(conf.reason)}">${escapeHtml(conf.label)}</span>
            </div>
          </div>
          ${renderGradePathwayHtml(rawNum, maxNum)}
        `;
      } else if (scoredValues.length > 0) {
        const avg10 = scoredValues.reduce((a, b) => a + b, 0) / scoredValues.length;
        const estRawNum = Math.round((avg10 / 10) * 75 * 2) / 2;
        const estRaw = estRawNum.toFixed(1).replace(/\.0$/, "");
        const gradeInfo = computePredictedGrade(estRawNum, 75, conf.tier);
        const astarGateNote = gradeInfo.astarPendingConfidence
          ? `<div class="astar-gate-note">On A* pace — build <strong>High</strong> confidence across topics to unlock A*</div>`
          : "";
        els.profilePredictionCard.innerHTML = `
          <div class="profile-pred-top">
            <div>
              <div class="profile-pred-label">Estimated ${escapeHtml(paper)} Score</div>
              <div class="profile-pred-score-row">
                <div class="profile-pred-score">${escapeHtml(estRaw)} <span>/ 75</span></div>
                ${renderGradeBadgeHtml(gradeInfo)}
              </div>
              <div class="profile-pred-range">Based on your current topic mastery across ${scoredValues.length} topics</div>
              ${astarGateNote}
            </div>
            <div class="profile-pred-conf">
              <span class="profile-pred-conf-label">Confidence</span>
              <span class="pill ${conf.cls}" title="${escapeHtml(conf.reason)}">${escapeHtml(conf.label)}</span>
            </div>
          </div>
          ${renderGradePathwayHtml(estRawNum, 75)}
        `;
      } else {
        els.profilePredictionCard.innerHTML = `
          <div class="profile-pred-top">
            <div>
              <div class="profile-pred-label">Predicted ${escapeHtml(paper)} Exam Score</div>
              <div class="profile-pred-score">— <span>/ 75</span></div>
              <div class="profile-pred-range">Complete a few practice questions to build your estimate.</div>
            </div>
            <div class="profile-pred-conf">
              <span class="profile-pred-conf-label">Confidence</span>
              <span class="pill warn">Low</span>
            </div>
          </div>
        `;
      }
    }
  }

  if (els.openProfileBtn) {
    els.openProfileBtn.addEventListener("click", openLearnerProfileModal);
  }
  if (els.profileCloseBtn) {
    els.profileCloseBtn.addEventListener("click", closeLearnerProfileModal);
  }
  if (els.profileOverlay) {
    els.profileOverlay.addEventListener("click", (e) => {
      if (e.target === els.profileOverlay) closeLearnerProfileModal();
    });
  }

  /* ---------- Bootstrap Auth Session ---------- */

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
