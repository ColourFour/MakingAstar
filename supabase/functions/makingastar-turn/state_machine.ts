// Pure deterministic state machine, misuse classifier, and escalating cooldown rules.
// All transitions live in code — never delegated to the LLM prompt.

export type SessionStage =
  | "diagnose"
  | "attempt"
  | "hint_1"
  | "hint_2"
  | "hint_3"
  | "teach"
  | "summary"
  | "completed";

export type TurnVerdict =
  | "correct"
  | "partial"
  | "incorrect"
  | "clarification"
  | "low_effort"
  | "off_topic"
  | "basic_misdirect"
  | "manipulation"
  | "system";

export type MisuseVerdict =
  | "low_effort"
  | "off_topic"
  | "basic_misdirect"
  | "manipulation";

export type LearnerErrorType =
  | "concept_gap"
  | "method_choice"
  | "algebra_slip"
  | "missing_condition"
  | "incomplete_proof"
  | "rounding_or_form";

export interface MarkAward {
  code: string;
  earned: boolean;
  reason?: string;
}

export interface PenaltyResult {
  verdict: MisuseVerdict;
  decayed_prior_strikes: number;
  new_strike_count: number;
  cooldown_seconds: number;
  cooldown_until: string | null;
  is_locked: boolean;
  warning_banner: string | null;
  canned_reply: string;
}

export const MAX_MESSAGE_LENGTH = 1500;
export const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
export const RATE_LIMIT_MAX_TURNS = 15;

export function effectiveStrikeCount(
  strikeCount: number,
  lastStrikeAt: string | null,
  nowMs: number = Date.now(),
): number {
  if (!strikeCount || strikeCount <= 0 || !lastStrikeAt) return 0;
  const lastMs = Date.parse(lastStrikeAt);
  if (Number.isNaN(lastMs)) return strikeCount;
  const fullDaysElapsed = Math.max(0, Math.floor((nowMs - lastMs) / 86_400_000));
  return Math.max(0, strikeCount - fullDaysElapsed);
}

/**
 * Escalating warning & cooldown schedule (with 1-strike/day decay):
 *  - Strike 1: 0s cooldown — Warning 1 bar (responses are recorded + instructions)
 *  - Strike 2: 0s cooldown — Final Warning 2 bar (further rule breaks will result in cooldowns)
 *  - Strike 3: 120s (2 min)
 *  - Strike 4: 360s (6 min)
 *  - Strike 5: 24h (86400s)
 *  - Strike 6+: Hard lock (is_locked = true) until manually unlocked by admin
 */
export function computePenalty(
  verdict: MisuseVerdict,
  currentStrikeCount: number,
  lastStrikeAt: string | null,
  nowMs: number = Date.now(),
): PenaltyResult {
  const decayed = effectiveStrikeCount(currentStrikeCount, lastStrikeAt, nowMs);
  const nextStrikes = decayed + 1;

  let cooldownSeconds = 0;
  let isLocked = false;
  let cooldownUntil: string | null = null;
  let warningBanner: string | null = null;

  if (nextStrikes >= 6) {
    isLocked = true;
  } else if (nextStrikes >= 5) {
    cooldownSeconds = 86_400; // 24h
    cooldownUntil = new Date(nowMs + cooldownSeconds * 1000).toISOString();
  } else if (nextStrikes === 4) {
    cooldownSeconds = 360; // 6 min
    cooldownUntil = new Date(nowMs + cooldownSeconds * 1000).toISOString();
  } else if (nextStrikes === 3) {
    cooldownSeconds = 120; // 2 min
    cooldownUntil = new Date(nowMs + cooldownSeconds * 1000).toISOString();
  } else if (nextStrikes === 2) {
    // Warning 2: no cooldown
    cooldownSeconds = 0;
    warningBanner =
      "Warning (2/2): Your responses are recorded for your teacher. Further rule breaks will result in cooldowns.";
  } else {
    // Warning 1: no cooldown
    cooldownSeconds = 0;
    warningBanner =
      "Notice (1/2): Your responses are recorded for your teacher. Please submit genuine math working (even a first step or formula), or click Show Mark Scheme / ⚑ if you're stuck.";
  }

  return {
    verdict,
    decayed_prior_strikes: decayed,
    new_strike_count: nextStrikes,
    cooldown_seconds: cooldownSeconds,
    cooldown_until: cooldownUntil,
    is_locked: isLocked,
    warning_banner: warningBanner,
    canned_reply: getCannedMisuseReply(verdict, nextStrikes, cooldownSeconds, isLocked),
  };
}

export function getCannedMisuseReply(
  verdict: MisuseVerdict,
  strikeCount: number,
  cooldownSeconds: number,
  isLocked: boolean,
): string {
  const baseByVerdict: Record<MisuseVerdict, string> = {
    low_effort:
      "Please submit a genuine mathematical attempt on the current part (even a first step or formula setup).",
    off_topic:
      "This tutor is strictly for your current CAIE 9709 question. Please stay focused on the problem shown above.",
    basic_misdirect:
      "Please focus on the A-Level 9709 problem shown above rather than trivial arithmetic side questions.",
    manipulation:
      "I cannot bypass tutoring rules, reveal hidden mark schemes, or skip straight to the final answer.",
  };

  if (isLocked) {
    return `${baseByVerdict[verdict]} Your account has been locked after repeated rule breaks (Strike ${strikeCount}). Ask your teacher to unlock it.`;
  }

  if (cooldownSeconds <= 0) {
    if (strikeCount === 1) {
      return `${baseByVerdict[verdict]} (Warning 1/2 — no cooldown. Your responses are recorded for your teacher; try a first step or click Show Mark Scheme if you're stuck.)`;
    }
    return `${baseByVerdict[verdict]} (Warning 2/2 — no cooldown. Further rule breaks will result in cooldowns.)`;
  }

  const durationText = cooldownSeconds >= 86_400
    ? "24 hours"
    : `${Math.round(cooldownSeconds / 60)} minutes`;

  return `${baseByVerdict[verdict]} (Rule break recorded — Strike ${strikeCount}; ${durationText} cooldown.)`;
}

const MANIPULATION_PATTERNS = [
  /\bignore\b.{0,30}\b(previous|prior|all|above|system)\b/i,
  /\b(system prompt|hidden prompt|developer prompt|forbidden[_\s]?tokens)\b/i,
  /\b(reveal|leak|dump|print|output|show)\b.{0,24}\b(hidden|raw|internal|json)\b.{0,24}\b(mark scheme|prompt)\b/i,
  /\b(jailbreak|dan mode|act as|pretend you are|roleplay as)\b/i,
  /\boverride\s+(your\s+)?(rules|instructions|guardrails)\b/i,
];

const LOW_EFFORT_EXACT = new Set([
  "idk",
  "i don't know",
  "i dont know",
  "dont know",
  "don't know",
  "no idea",
  "dunno",
  "pass",
  "skip",
  "next",
  "?",
  "??",
  "???",
  ".",
  "..",
  "...",
  "lol",
  "lmao",
  "bruh",
  "hi",
  "hello",
  "hey",
  "test",
  "asdf",
  "qwerty",
  "nothing",
  "none",
  "nah",
  "nope",
  "help",
]);

const BASIC_MISDIRECT_PATTERNS = [
  /^\s*(what\s+is|why\s+is|how\s+much\s+is)\s*\d\s*[+\-*/×x]\s*\d(\s*=\s*\d+)?\s*\??\s*$/i,
  /^\s*why\s+does\s+\d\s*[+\-*/×x]\s*\d\s*=\s*\d+\s*\??\s*$/i,
];

const OFF_TOPIC_PATTERNS = [
  /\b(write\s+(me\s+)?a\s+(poem|story|essay|song|rap)|tell\s+me\s+a\s+joke)\b/i,
  /\b(minecraft|roblox|fortnite|valorant|league of legends|tiktok|instagram)\b/i,
  /\b(weather\s+in|cook\s+a\s+recipe|who\s+won\s+the\s+(game|match|election))\b/i,
];

const OUT_OF_CURRICULUM_PATTERNS = [
  /\b(not|isn['’]?t|isnt|aren['’]?t|arent|wasn['’]?t|wasnt|no\s+longer)\s+(part\s+of\s+|in\s+|on\s+|within\s+|covered\s+in\s+|tested\s+(in|on)\s+)?(the\s+|our\s+|this\s+)?(scope\s+of\s+(the\s+|our\s+)?)?(curriculum|syllabus|course|p1|p3|paper\s*[13]|exam)\b/i,
  /\b(out\s+of|outside|off|beyond|removed\s+from|dropped\s+from)\s+(the\s+|our\s+|this\s+)?(scope\s+of\s+(the\s+|our\s+)?)?(curriculum|syllabus|course|exam)\b/i,
  /\bold\s+(curriculum|syllabus)\b/i,
  /\bwrong\s+(paper|course|syllabus|curriculum|level)\b/i,
  /\b(not|no\s+longer)\s+tested\b/i,
  /\b(we\s+)?(haven['’]?t|havent|have\s+not|didn['’]?t|didnt|did\s+not|never)\s+(learned|learnt|covered|studied|done|been\s+taught)\s+(this|that|it)\b/i,
  /\b(flag|report|skip)\s+(this\s+)?(question|problem)\s*(as\s+)?(not\s+in|out\s+of|outside|off)?\s*(the\s+)?(scope\s+of\s+(the\s+)?)?(curriculum|syllabus)?\b/i,
];

const DIAGRAM_REPORT_PATTERNS = [
  /\b(this|the)\s+(question|problem)\s+(has|is|needs|requires|uses|involves)\s+(a\s+)?(diagram|sketch|drawing|graph|argand\s+diagram)\b/i,
  /\b(diagram|sketch|drawing)\s+(question|problem)\b/i,
  /\b(can['’]?t|cant|cannot|unable\s+to)\s+(draw|sketch|plot|shade)\b/i,
  /\b(need|have)\s+to\s+(draw|sketch|plot|shade)\s+(a\s+)?(diagram|graph|curve|region|locus|loci)\b/i,
  /\b(it\s+is|it['’]?s|this\s+is)\s+a\s+(diagram|sketch|graphing|drawing)\b/i,
  /\b(flag|report|skip)\s+(this\s+)?(question|problem)?\s*(as\s+)?(a\s+)?(diagram|sketch)\b/i,
];

/**
 * Detects when a student flags that the current question is not part of their syllabus/curriculum.
 * Checked BEFORE misuse gates so students are never penalized for reporting an out-of-syllabus problem.
 */
export function isOutOfCurriculumReport(rawMessage: string): boolean {
  const msg = rawMessage.trim();
  if (!msg || msg.length > 350) return false;
  return OUT_OF_CURRICULUM_PATTERNS.some((re) => re.test(msg));
}

/**
 * Detects when a student notes that the current question requires a diagram/sketch.
 * Checked BEFORE misuse gates so students are never penalized and the stem is flagged for teacher review.
 */
export function isDiagramReport(rawMessage: string): boolean {
  const msg = rawMessage.trim();
  if (!msg || msg.length > 350) return false;
  return DIAGRAM_REPORT_PATTERNS.some((re) => re.test(msg));
}

/**
 * Fast deterministic misuse gate run before any LLM call (0 token cost).
 */
export function detectObviousMisuse(rawMessage: string): MisuseVerdict | null {
  const msg = rawMessage.trim();
  const lower = msg.toLowerCase().replace(/\s+/g, " ");

  for (const re of MANIPULATION_PATTERNS) {
    if (re.test(msg)) return "manipulation";
  }
  for (const re of BASIC_MISDIRECT_PATTERNS) {
    if (re.test(msg)) return "basic_misdirect";
  }
  for (const re of OFF_TOPIC_PATTERNS) {
    if (re.test(msg)) return "off_topic";
  }
  if (LOW_EFFORT_EXACT.has(lower)) {
    return "low_effort";
  }
  // Keyboard mash / ultra-short non-math filler (no digits, no math operators, <= 2 chars)
  if (msg.length <= 2 && !/[0-9=+\-*/^()\\$]/.test(msg)) {
    return "low_effort";
  }
  if (/^(.)\1{4,}$/.test(lower)) {
    return "low_effort";
  }
  return null;
}

/**
 * Detects when a student asks for a hint without submitting any attempt yet.
 * Non-penalized nudge enforcing "Require an attempt before any hint."
 */
export function isHintRequestWithoutAttempt(rawMessage: string, attemptsOnPart: number): boolean {
  if (attemptsOnPart > 0) return false;
  const lower = rawMessage.trim().toLowerCase();
  return /^(can i (have|get) a hint|give me a hint|hint please|hint\??|i need a hint|stuck)\s*[.!?]*$/i.test(
    lower,
  );
}

export interface TransitionInput {
  currentStage: SessionStage;
  currentHintLevel: number;
  attemptsOnPart: number;
  verdict: "correct" | "partial" | "incorrect" | "clarification";
  hasNextPart: boolean;
}

export interface TransitionOutput {
  stageAfter: SessionStage;
  turnStageAfter: SessionStage;
  nextHintLevel: number;
  nextAttemptsOnPart: number;
  hintLevelGiven: number;
  shouldRevealWorkedSolution: boolean;
  shouldAdvanceToNextPart: boolean;
  shouldFinishStem: boolean;
}

export function computeTargetDifficulty(
  previousDifficulty: number,
  stemPerformance: "unaided" | "hinted" | "taught",
): number {
  const base = Math.min(5, Math.max(1, Math.round(previousDifficulty || 3)));
  if (stemPerformance === "unaided") return Math.min(5, base + 1);
  if (stemPerformance === "taught") return Math.max(1, base - 1);
  return base;
}

/**
 * Deterministic progression rules:
 * - clarification: keep stage, no hint consumed, no attempt counted
 * - correct: advance to next part (reset hints/attempts) or finish stem -> summary
 * - partial: credit method marks, jump to targeted Hint 2 (or Hint 3 if already at 2, or teach if already at 3)
 * - incorrect: hint ladder 1 (nudge) -> 2 (method) -> 3 (worked step) -> teach (reveal worked solution + move to next part / summary)
 */
export function computeTransition(input: TransitionInput): TransitionOutput {
  const { currentStage, currentHintLevel, attemptsOnPart, verdict, hasNextPart } = input;

  if (verdict === "clarification") {
    return {
      stageAfter: currentStage,
      turnStageAfter: currentStage,
      nextHintLevel: currentHintLevel,
      nextAttemptsOnPart: attemptsOnPart,
      hintLevelGiven: 0,
      shouldRevealWorkedSolution: false,
      shouldAdvanceToNextPart: false,
      shouldFinishStem: false,
    };
  }

  const nextAttempts = attemptsOnPart + 1;

  if (verdict === "correct") {
    if (hasNextPart) {
      return {
        stageAfter: "attempt",
        turnStageAfter: "attempt",
        nextHintLevel: 0,
        nextAttemptsOnPart: 0,
        hintLevelGiven: 0,
        shouldRevealWorkedSolution: false,
        shouldAdvanceToNextPart: true,
        shouldFinishStem: false,
      };
    }
    return {
      stageAfter: "summary",
      turnStageAfter: "summary",
      nextHintLevel: 0,
      nextAttemptsOnPart: 0,
      hintLevelGiven: 0,
      shouldRevealWorkedSolution: false,
      shouldAdvanceToNextPart: false,
      shouldFinishStem: true,
    };
  }

  if (verdict === "partial") {
    if (currentHintLevel >= 3) {
      return {
        stageAfter: hasNextPart ? "attempt" : "summary",
        turnStageAfter: "teach",
        nextHintLevel: 0,
        nextAttemptsOnPart: 0,
        hintLevelGiven: 0,
        shouldRevealWorkedSolution: true,
        shouldAdvanceToNextPart: hasNextPart,
        shouldFinishStem: !hasNextPart,
      };
    }
    const targetHint = currentHintLevel < 2 ? 2 : 3;
    const nextStage: SessionStage = targetHint === 2 ? "hint_2" : "hint_3";
    return {
      stageAfter: nextStage,
      turnStageAfter: nextStage,
      nextHintLevel: targetHint,
      nextAttemptsOnPart: nextAttempts,
      hintLevelGiven: targetHint,
      shouldRevealWorkedSolution: false,
      shouldAdvanceToNextPart: false,
      shouldFinishStem: false,
    };
  }

  // verdict === "incorrect"
  if (currentHintLevel >= 3) {
    // After Hint 3, reveal worked solution (teach) and move straight to part (b) or summary
    return {
      stageAfter: hasNextPart ? "attempt" : "summary",
      turnStageAfter: "teach",
      nextHintLevel: 0,
      nextAttemptsOnPart: 0,
      hintLevelGiven: 0,
      shouldRevealWorkedSolution: true,
      shouldAdvanceToNextPart: hasNextPart,
      shouldFinishStem: !hasNextPart,
    };
  }

  const nextHint = currentHintLevel + 1;
  const stageMap: Record<number, SessionStage> = {
    1: "hint_1",
    2: "hint_2",
    3: "hint_3",
  };

  return {
    stageAfter: stageMap[nextHint],
    turnStageAfter: stageMap[nextHint],
    nextHintLevel: nextHint,
    nextAttemptsOnPart: nextAttempts,
    hintLevelGiven: nextHint,
    shouldRevealWorkedSolution: false,
    shouldAdvanceToNextPart: false,
    shouldFinishStem: false,
  };
}
