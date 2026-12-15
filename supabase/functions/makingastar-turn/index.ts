import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import {
  computePenalty,
  computeTargetDifficulty,
  computeTransition,
  detectObviousMisuse,
  effectiveStrikeCount,
  isDiagramReport,
  isHintRequestWithoutAttempt,
  isOutOfCurriculumReport,
  MAX_MESSAGE_LENGTH,
  RATE_LIMIT_MAX_TURNS,
  RATE_LIMIT_WINDOW_MS,
  type MisuseVerdict,
  type SessionStage,
} from "./state_machine.ts";
import {
  type PartInfo,
  type PartSecret,
  type PriorPartContextItem,
  type StemPartWithSecret,
  runMockGrader,
  wrapStudentAnswer,
} from "./mock_llm.ts";
import {
  askTutorWithDeepSeek,
  BudgetCapError,
  type CandidateStemSummary,
  chooseNextQuestionWithDeepSeek,
  generateWorkedExplanationWithDeepSeek,
  runDeepSeekGrader,
  sanitizeMarksBreakdown,
} from "./deepseek_llm.ts";
import { detectAnswerLeak } from "./leak_detector.ts";
import { applyStudentMarkAdjustment, updateMasteryAndErrors } from "./mastery.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function isMisuseVerdict(v: string): v is MisuseVerdict {
  return (
    v === "low_effort" ||
    v === "off_topic" ||
    v === "basic_misdirect" ||
    v === "manipulation"
  );
}

interface ProfileRow {
  id: string;
  username: string;
  display_label: string;
  course: "P1" | "P3" | "BOTH";
  role: "student" | "admin";
  onboarding_completed: boolean;
  strike_count: number;
  last_strike_at: string | null;
  cooldown_until: string | null;
  is_locked: boolean;
  tutor_note: string;
}

interface SessionRow {
  id: string;
  user_id: string;
  title: string;
  paper: "P1" | "P3";
  session_number: number;
  is_diagnostic: boolean;
  is_transfer: boolean;
  selection_strategy: string | null;
  stage: SessionStage;
  current_stem_id: string | null;
  current_part_id: string | null;
  hint_level: number;
  attempts_on_part: number;
  prior_part_context: PriorPartContextItem[];
  state_summary: string;
  summary_markdown: string | null;
  study_mode?: "adaptive" | "topic_drill" | "retry_missed";
  focus_topic_id?: string | null;
  timer_running?: boolean;
  timer_started_at?: string | null;
  elapsed_active_seconds?: number;
}

interface ActiveStemInfo {
  id: string;
  paper: "P1" | "P3";
  source_ref: string;
  prompt_text: string;
  question_image_url: string | null;
  diagram_url: string | null;
  total_marks: number;
  exam_year: number | null;
}

// Module-level reusable Supabase clients (keep HTTP/2 connections warm across invocations)
// deno-lint-ignore no-explicit-any
let cachedAuthClient: any = null;
// deno-lint-ignore no-explicit-any
let cachedServiceClient: any = null;
let cachedEnvKey = "";

function getSupabaseClients(supabaseUrl: string, anonKey: string, serviceKey: string) {
  const key = `${supabaseUrl}|${anonKey.slice(0, 12)}|${serviceKey.slice(0, 12)}`;
  if (cachedAuthClient && cachedServiceClient && cachedEnvKey === key) {
    return { authClient: cachedAuthClient, service: cachedServiceClient };
  }
  cachedAuthClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  cachedServiceClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  cachedEnvKey = key;
  return { authClient: cachedAuthClient, service: cachedServiceClient };
}

// Per-isolate 5-minute TTL caches for static exam-bank metadata (reserved_test_stems stays live-fetched)
const STATIC_CACHE_TTL_MS = 5 * 60 * 1000;
const paperBankCache = new Map<
  "P1" | "P3",
  { expiresAt: number; data: { stems: ActiveStemInfo[]; firstPartByStem: Map<string, PartInfo> } }
>();
const paperTopicsCache = new Map<
  "P1" | "P3",
  { expiresAt: number; data: { id: string; name: string; sort_order: number }[] }
>();

// deno-lint-ignore no-explicit-any
async function loadActiveTopicsForPaper(
  // deno-lint-ignore no-explicit-any
  service: any,
  paper: "P1" | "P3",
): Promise<{ id: string; name: string; sort_order: number }[]> {
  const cached = paperTopicsCache.get(paper);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  const { data, error } = await service
    .from("topics")
    .select("id, name, sort_order")
    .eq("paper", paper)
    .eq("active", true)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(`Failed to load ${paper} topics: ${error.message}`);
  const list = (data || []) as { id: string; name: string; sort_order: number }[];
  paperTopicsCache.set(paper, { expiresAt: Date.now() + STATIC_CACHE_TTL_MS, data: list });
  return list;
}

// deno-lint-ignore no-explicit-any
async function loadActivePaperStemsWithFirstParts(
  // deno-lint-ignore no-explicit-any
  service: any,
  paper: "P1" | "P3",
): Promise<{ stems: ActiveStemInfo[]; firstPartByStem: Map<string, PartInfo> }> {
  const cached = paperBankCache.get(paper);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const stems: ActiveStemInfo[] = [];
  const firstPartByStem = new Map<string, PartInfo>();
  const pageSize = 1000;

  for (let from = 0; from < 10000; from += pageSize) {
    const { data, error } = await service
      .from("question_parts")
      .select(
        "id, stem_id, part_label, part_order, topic_id, prompt_text, difficulty, marks, question_stems!inner(id, paper, source_ref, prompt_text, question_image_url, diagram_url, total_marks, exam_year, active)",
      )
      .eq("part_order", 1)
      .eq("question_stems.paper", paper)
      .eq("question_stems.active", true)
      .order("stem_id", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) throw new Error(`Failed to load ${paper} questions: ${error.message}`);
    const rows = data || [];
    for (const row of rows) {
      const s = Array.isArray(row.question_stems) ? row.question_stems[0] : row.question_stems;
      if (!s || firstPartByStem.has(s.id)) continue;
      stems.push({
        id: s.id,
        paper: s.paper,
        source_ref: s.source_ref,
        prompt_text: s.prompt_text,
        question_image_url: s.question_image_url ?? null,
        diagram_url: s.diagram_url ?? null,
        total_marks: Number(s.total_marks ?? 0),
        exam_year: s.exam_year != null ? Number(s.exam_year) : null,
      });
      firstPartByStem.set(s.id, {
        id: row.id,
        stem_id: row.stem_id,
        part_label: row.part_label,
        part_order: Number(row.part_order),
        topic_id: row.topic_id,
        prompt_text: row.prompt_text,
        difficulty: Number(row.difficulty),
        marks: Number(row.marks),
      });
    }
    if (rows.length < pageSize) break;
  }

  const result = { stems, firstPartByStem };
  paperBankCache.set(paper, { expiresAt: Date.now() + STATIC_CACHE_TTL_MS, data: result });
  return result;
}

interface MasteryRowLite {
  topic_id: string;
  score: number;
  self_rating: number | null;
  unaided_correct: number;
  total_attempts: number;
  total_hints: number;
  transfer_success: number;
  transfer_attempts: number;
  supervised_score: number | null;
  supervised_evidence_count: number;
  supervised_last_assessed: string | null;
  unsupervised_score: number | null;
  unsupervised_evidence_count: number;
  unsupervised_last_assessed: string | null;
  target_difficulty: number | null;
  weak_subskills: string[] | null;
}

const SUBSKILL_STOPWORDS = new Set([
  "of", "in", "to", "for", "and", "or", "with", "the", "a", "an", "as", "by", "on", "from", "using", "via",
]);

function matchesWeakSubskills(promptText: string, weakSubskills: string[] | null | undefined): boolean {
  if (!weakSubskills || weakSubskills.length === 0 || !promptText) return false;
  const hay = promptText.toLowerCase();
  for (const raw of weakSubskills) {
    const tokens = raw
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4 && !SUBSKILL_STOPWORDS.has(t));
    if (tokens.some((tok) => hay.includes(tok))) return true;
  }
  return false;
}

/**
 * Higher priority = more urgent to practice:
 * - Low supervised_score (0-5) raises priority most strongly.
 * - Large positive gap (unsupervised_score >> supervised_score) adds a strong boost
 *   so students close homework-vs-exam recall gaps.
 */
function computeTopicPriority(m: MasteryRowLite | undefined): number {
  if (!m) return 2.5;
  const sup = m.supervised_score != null ? Number(m.supervised_score) : null;
  const unsup = m.unsupervised_score != null ? Number(m.unsupervised_score) : null;
  const base05 = sup ?? unsup ?? (Number(m.score ?? 5) / 2);
  const gap = sup !== null && unsup !== null ? Math.max(0, unsup - sup) : 0;
  return (5 - base05) + gap * 0.75;
}

/**
 * Easy-win entry difficulty floor:
 * Keeps opening / confidence-builder questions approachable (Band 1-2) when supervised
 * mastery is low or when an easy win is requested to protect student motivation.
 */
function computeTargetDifficultyForTopic(
  m: MasteryRowLite | undefined,
  preferEasyWin: boolean,
): number {
  const rawTarget = m?.target_difficulty != null ? Number(m.target_difficulty) : 2;
  const sup = m?.supervised_score != null ? Number(m.supervised_score) : null;
  if (preferEasyWin) {
    if (sup !== null && sup < 2.5) return Math.min(2, Math.max(1, rawTarget));
    return Math.min(2, Math.max(1, rawTarget - 1));
  }
  if (sup !== null && sup < 2.2) return Math.min(2, Math.max(1, rawTarget));
  return Math.min(5, Math.max(1, rawTarget));
}

// deno-lint-ignore no-explicit-any
async function recordTutorSeenStem(service: any, userId: string, stemId: string): Promise<void> {
  if (!stemId) return;
  await service
    .from("student_seen_stems")
    .upsert(
      { user_id: userId, stem_id: stemId, source: "tutor", seen_at: new Date().toISOString() },
      { onConflict: "user_id,stem_id", ignoreDuplicates: true },
    );
}

// deno-lint-ignore no-explicit-any
async function pickNextStemForStudent(
  // deno-lint-ignore no-explicit-any
  service: any,
  userId: string,
  paper: "P1" | "P3",
  options?: {
    excludeStemIds?: Set<string>;
    avoidTopicIds?: Set<string>;
    recentTopicCounts?: Map<string, number>;
    targetDifficulty?: number | null;
    preferEasyWin?: boolean;
    onlyTopicId?: string | null;
    preferStemIds?: Set<string>;
  },
) {
  const [loadedBank, recentSessRes, masteryRes, reservedRes, openFlagsRes, seenRes] = await Promise.all([
    loadActivePaperStemsWithFirstParts(service, paper),
    service
      .from("sessions")
      .select("current_stem_id")
      .eq("user_id", userId)
      .eq("paper", paper)
      .order("updated_at", { ascending: false })
      .limit(20),
    service
      .from("mastery")
      .select("topic_id, score, self_rating, unaided_correct, total_attempts, total_hints, transfer_success, transfer_attempts, supervised_score, supervised_evidence_count, supervised_last_assessed, unsupervised_score, unsupervised_evidence_count, unsupervised_last_assessed, target_difficulty, weak_subskills")
      .eq("user_id", userId),
    service.from("reserved_test_stems").select("stem_id"),
    service.from("question_flags").select("stem_id").eq("status", "open"),
    service.from("student_seen_stems").select("stem_id").eq("user_id", userId),
  ]);

  const { stems, firstPartByStem } = loadedBank;
  if (stems.length === 0) {
    throw new Error(`No active ${paper} questions are seeded yet.`);
  }

  // Hard block reserved upcoming-test stems AND any open teacher-review flagged stems globally
  const blockedIds = new Set<string>([
    ...((reservedRes.data || []).map((r: { stem_id: string }) => r.stem_id)),
    ...((openFlagsRes.data || []).map((r: { stem_id: string }) => r.stem_id)),
  ]);
  const seenProfileIds = new Set<string>(
    (seenRes.data || []).map((r: { stem_id: string }) => r.stem_id),
  );
  const recentSessionStemIds = (recentSessRes.data || [])
    .map((s: { current_stem_id: string | null }) => s.current_stem_id)
    .filter(Boolean) as string[];
  const usedIds = new Set<string>([
    ...seenProfileIds,
    ...recentSessionStemIds,
  ]);
  const excludeIds = options?.excludeStemIds ?? new Set<string>();
  const targetDiffOverride = options?.targetDifficulty ?? null;
  const preferEasyWin = Boolean(options?.preferEasyWin);
  const onlyTopicId = options?.onlyTopicId ?? null;
  const preferStemIds = options?.preferStemIds ?? null;

  // Enforce max 2 consecutive questions from the same topic across sessions as well
  const avoidTopicIds = new Set<string>(options?.avoidTopicIds ?? []);
  const recentTopicCounts = new Map<string, number>(options?.recentTopicCounts ?? []);
  const recentTopicsSeq: string[] = [];
  for (const sid of recentSessionStemIds.slice(0, 6)) {
    const tid = firstPartByStem.get(sid)?.topic_id;
    if (tid) {
      recentTopicsSeq.push(tid);
      recentTopicCounts.set(tid, (recentTopicCounts.get(tid) ?? 0) + 1);
    }
  }
  if (recentTopicsSeq.length >= 2 && recentTopicsSeq[0] === recentTopicsSeq[1]) {
    avoidTopicIds.add(recentTopicsSeq[0]);
  }

  const masteryMap = new Map<string, MasteryRowLite>();
  for (const row of (masteryRes.data || []) as MasteryRowLite[]) {
    masteryMap.set(row.topic_id, row);
  }

  let eligible = stems.filter((s) => firstPartByStem.has(s.id) && !blockedIds.has(s.id));
  if (onlyTopicId) {
    const topicFiltered = eligible.filter((s) => firstPartByStem.get(s.id)?.topic_id === onlyTopicId);
    if (topicFiltered.length > 0) {
      eligible = topicFiltered;
    }
  }
  if (eligible.length === 0) {
    throw new Error(`No unreserved active ${paper} stems with part 1 available.`);
  }

  // Effective breadth-aware priority:
  // Combines gap-aware priority with a strong breadth bonus for under-sampled topics
  // (low total_attempts + not recently practiced) so the system gathers broad evidence
  // across the syllabus before narrowing repeatedly onto one topic.
  const effectivePriority = (topicId: string, m: MasteryRowLite | undefined): number => {
    const basePri = computeTopicPriority(m);
    const attempts = Number(m?.total_attempts ?? 0);
    const recentCnt = recentTopicCounts.get(topicId) ?? 0;
    const breadthBonus = attempts === 0 ? 1.8 : attempts <= 2 ? 0.9 : 0;
    const repeatPenalty = recentCnt * 1.1;
    return basePri + breadthBonus - repeatPenalty;
  };

  const candidates = eligible.sort((a, b) => {
    const aExcl = excludeIds.has(a.id) ? 1 : 0;
    const bExcl = excludeIds.has(b.id) ? 1 : 0;
    if (aExcl !== bExcl) return aExcl - bExcl;

    // For Retry Missed Questions mode, prioritize previously missed stems BEFORE penalizing usedIds
    if (preferStemIds && preferStemIds.size > 0) {
      const aMissed = preferStemIds.has(a.id) ? 0 : 1;
      const bMissed = preferStemIds.has(b.id) ? 0 : 1;
      if (aMissed !== bMissed) return aMissed - bMissed;
    }

    const aUsed = usedIds.has(a.id) ? 1 : 0;
    const bUsed = usedIds.has(b.id) ? 1 : 0;
    if (aUsed !== bUsed) return aUsed - bUsed;

    const aPart = firstPartByStem.get(a.id)!;
    const bPart = firstPartByStem.get(b.id)!;

    // Hard cap: never serve 3rd consecutive question from the same topic
    const aAvoid = avoidTopicIds.has(aPart.topic_id) ? 1 : 0;
    const bAvoid = avoidTopicIds.has(bPart.topic_id) ? 1 : 0;
    if (aAvoid !== bAvoid) return aAvoid - bAvoid;

    const aMast = masteryMap.get(aPart.topic_id);
    const bMast = masteryMap.get(bPart.topic_id);

    // 1. Breadth-aware + gap-aware topic priority
    const aPri = effectivePriority(aPart.topic_id, aMast);
    const bPri = effectivePriority(bPart.topic_id, bMast);
    if (Math.abs(aPri - bPri) > 0.25) return bPri - aPri;

    // 2. Match target difficulty (with easy-win Band 1-2 cap for motivation floor)
    const aTarget = targetDiffOverride ?? computeTargetDifficultyForTopic(aMast, preferEasyWin);
    const bTarget = targetDiffOverride ?? computeTargetDifficultyForTopic(bMast, preferEasyWin);
    const aDelta = Math.abs(aPart.difficulty - aTarget);
    const bDelta = Math.abs(bPart.difficulty - bTarget);
    if (aDelta !== bDelta) return aDelta - bDelta;

    // 3. Prefer post-2020 syllabus papers first
    const aModern = (a.exam_year ?? 0) >= 2020 ? 1 : 0;
    const bModern = (b.exam_year ?? 0) >= 2020 ? 1 : 0;
    if (aModern !== bModern) return bModern - aModern;

    // 4. Boost stems matching student's weak_subskills
    const aWeak = matchesWeakSubskills(a.prompt_text, aMast?.weak_subskills) ? 1 : 0;
    const bWeak = matchesWeakSubskills(b.prompt_text, bMast?.weak_subskills) ? 1 : 0;
    if (aWeak !== bWeak) return bWeak - aWeak;

    // 5. Prefer recent exam papers when tied
    return (b.exam_year ?? 0) - (a.exam_year ?? 0);
  });

  const chosenStem = candidates[0];
  const chosenPart = firstPartByStem.get(chosenStem.id)!;
  return { stem: chosenStem, firstPart: chosenPart };
}

function formatPartLabelsList(labels: string[]): string {
  if (labels.length === 0) return "";
  if (labels.length === 1) return `**${labels[0]}**`;
  if (labels.length === 2) return `**${labels[0]}** and **${labels[1]}**`;
  return `${labels.slice(0, -1).map((l) => `**${l}**`).join(", ")}, and **${labels[labels.length - 1]}**`;
}

const MARK_SCHEME_BUCKET = "makingastar-mark-schemes";

// deno-lint-ignore no-explicit-any
async function signMarkSchemePath(service: any, storagePath: string | null | undefined): Promise<string | null> {
  if (!storagePath) return null;
  const { data, error } = await service.storage
    .from(MARK_SCHEME_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl as string;
}

function buildPngOnlyOpeningReply(params: {
  topicName: string;
  parts: { part_label: string; marks: number }[];
  reasonForStudent?: string;
}): string {
  const { topicName, parts, reasonForStudent } = params;
  const cleanTopic = (topicName || "this topic").trim();
  const labels = parts
    .map((p) => p.part_label)
    .filter((l) => Boolean(l) && l.toLowerCase() !== "main");

  const intro = reasonForStudent ? `${reasonForStudent.trim()}\n\n` : "";
  const lead = reasonForStudent
    ? `Let's work on **${cleanTopic}**.`
    : `Let's start with **${cleanTopic}**.`;

  if (parts.length > 1 && labels.length > 1) {
    return `${intro}${lead} Enter your working for all parts below (${formatPartLabelsList(labels)}).`;
  }
  return `${intro}${lead}`;
}

// deno-lint-ignore no-explicit-any
async function flagAndAdvanceToNextQuestion(params: {
  // deno-lint-ignore no-explicit-any
  service: any;
  userId: string;
  session: SessionRow;
  rawNote: string;
  reason?: "not_in_curriculum" | "diagram_question";
  activeMode: "deepseek" | "mock";
  profile: ProfileRow;
}): Promise<Response> {
  const { service, userId, session, rawNote, activeMode, profile } = params;
  const flagReason: "not_in_curriculum" | "diagram_question" =
    params.reason === "diagram_question" ? "diagram_question" : "not_in_curriculum";
  const flaggedStemId = session.current_stem_id;
  if (!flaggedStemId) {
    return jsonResponse({ error: "No active question to flag." }, 400);
  }

  const [{ data: oldStem }, { data: sessTurns }, { data: userFlags }, loadedBank] = await Promise.all([
    service.from("question_stems").select("source_ref").eq("id", flaggedStemId).maybeSingle(),
    service
      .from("turns")
      .select("turn_index, stem_id")
      .eq("session_id", session.id)
      .order("turn_index", { ascending: true }),
    service.from("question_flags").select("stem_id").eq("user_id", userId),
    loadActivePaperStemsWithFirstParts(service, session.paper),
  ]);

  const oldSourceRef = oldStem?.source_ref ?? flaggedStemId;
  const seenStems = new Set<string>([flaggedStemId]);
  const sessStemSeq: string[] = [];
  let maxTurnIdx = 0;
  for (const t of sessTurns || []) {
    if (t.stem_id) {
      seenStems.add(t.stem_id);
      if (sessStemSeq[sessStemSeq.length - 1] !== t.stem_id) sessStemSeq.push(t.stem_id);
    }
    if (t.turn_index > maxTurnIdx) maxTurnIdx = t.turn_index;
  }
  for (const f of userFlags || []) {
    if (f.stem_id) seenStems.add(f.stem_id);
  }
  const flagRecentTopicCounts = new Map<string, number>();
  const flagAvoidTopics = new Set<string>();
  const sessTopicsSeq = sessStemSeq
    .map((sid) => loadedBank.firstPartByStem.get(sid)?.topic_id)
    .filter(Boolean) as string[];
  for (const tid of sessTopicsSeq) {
    flagRecentTopicCounts.set(tid, (flagRecentTopicCounts.get(tid) ?? 0) + 1);
  }
  if (sessTopicsSeq.length >= 2 && sessTopicsSeq[sessTopicsSeq.length - 1] === sessTopicsSeq[sessTopicsSeq.length - 2]) {
    flagAvoidTopics.add(sessTopicsSeq[sessTopicsSeq.length - 1]);
  }

  // Evict local bank cache immediately and quarantine flagged stem (active = false) until manual teacher review
  paperBankCache.delete(session.paper);

  // Record flag + quarantine stem globally + mark old stem seen + pick fresh replacement question in parallel
  const [flagRes, , , picked] = await Promise.all([
    service
      .from("question_flags")
      .insert({
        stem_id: flaggedStemId,
        user_id: userId,
        session_id: session.id,
        reason: flagReason,
        student_note: rawNote.slice(0, 500),
        status: "open",
      })
      .select("id")
      .single(),
    service
      .from("question_stems")
      .update({ active: false })
      .eq("id", flaggedStemId),
    recordTutorSeenStem(service, userId, flaggedStemId),
    pickNextStemForStudent(service, userId, session.paper, {
      excludeStemIds: seenStems,
      avoidTopicIds: flagAvoidTopics,
      recentTopicCounts: flagRecentTopicCounts,
      preferEasyWin: true,
    }),
  ]);

  if (flagRes.error) {
    return jsonResponse({ error: `Could not record question flag: ${flagRes.error.message}` }, 500);
  }
  const flagRow = flagRes.data;
  const { stem: nextStem, firstPart: nextFirstPart } = picked;

  const [, topicsList, { data: nextPartsData }] = await Promise.all([
    recordTutorSeenStem(service, userId, nextStem.id),
    loadActiveTopicsForPaper(service, session.paper),
    service
      .from("question_parts")
      .select("id, stem_id, part_label, part_order, topic_id, prompt_text, part_image_url, difficulty, marks")
      .eq("stem_id", nextStem.id)
      .order("part_order", { ascending: true }),
  ]);

  const nextStemParts = (nextPartsData || []).length > 0
    ? nextPartsData
    : [nextFirstPart];
  const nextTotalMarks =
    nextStemParts.reduce((sum: number, p: { marks?: number }) => sum + Number(p.marks || 0), 0) ||
    nextStem.total_marks ||
    nextFirstPart.marks;
  const nextTopicName =
    topicsList.find((t) => t.id === nextFirstPart.topic_id)?.name ?? `${session.paper} Practice`;

  const flagAckReply = flagReason === "diagram_question"
    ? `Thanks for letting us know — I've flagged **${oldSourceRef}** as a diagram question for your teacher and moved you to a fresh question (no penalty).`
    : `Thanks for letting us know — I've flagged **${oldSourceRef}** for your teacher to review and moved you to a fresh question (no penalty).`;
  const nextOpeningReply = buildPngOnlyOpeningReply({
    topicName: nextTopicName,
    parts: nextStemParts,
  });

  const [upSessRes, insTurnsRes] = await Promise.all([
    service
      .from("sessions")
      .update({
        title: `${nextStem.source_ref}${nextTopicName ? ` · ${nextTopicName}` : ""}`,
        stage: "attempt",
        is_transfer: false,
        selection_strategy: "easy_win",
        current_stem_id: nextStem.id,
        current_part_id: nextFirstPart.id,
        hint_level: 0,
        attempts_on_part: 0,
        prior_part_context: [],
        state_summary: `Paper ${session.paper}, Stem ${nextStem.source_ref} (after flagging ${oldSourceRef} as ${flagReason}).`,
      })
      .eq("id", session.id)
      .select("*")
      .single(),
    service
      .from("turns")
      .insert([
        {
          session_id: session.id,
          user_id: userId,
          turn_index: maxTurnIdx + 1,
          stem_id: flaggedStemId,
          part_id: session.current_part_id,
          stage_before: session.stage,
          stage_after: "summary",
          student_message: rawNote,
          tutor_reply: flagAckReply,
          verdict: "system",
          awarded_marks: 0,
          max_marks: 0,
          marks_breakdown: [],
          hint_level_given: 0,
          is_flagged: true,
          flag_reason: flagReason,
        },
        {
          session_id: session.id,
          user_id: userId,
          turn_index: maxTurnIdx + 2,
          stem_id: nextStem.id,
          part_id: nextFirstPart.id,
          stage_before: "summary",
          stage_after: "attempt",
          student_message: "",
          tutor_reply: nextOpeningReply,
          verdict: "system",
          awarded_marks: 0,
          max_marks: nextTotalMarks,
          marks_breakdown: [],
          hint_level_given: 0,
          is_flagged: false,
        },
      ])
      .select("*")
      .order("turn_index", { ascending: true }),
  ]);

  if (upSessRes.error) {
    return jsonResponse({ error: `Could not advance after flagging: ${upSessRes.error.message}` }, 500);
  }
  if (insTurnsRes.error) {
    return jsonResponse({ error: `Could not record flagged transition: ${insTurnsRes.error.message}` }, 500);
  }

  return jsonResponse({
    ok: true,
    mode: activeMode,
    flagged: true,
    flag_id: flagRow?.id ?? null,
    flagged_stem_id: flaggedStemId,
    next_stem_id: nextStem.id,
    session: upSessRes.data,
    turns: insTurnsRes.data || [],
    next_stem: nextStem,
    next_parts: nextStemParts,
    profile,
  });
}

const MAX_CONTINUOUS_TIMER_SLICE_SEC = 45 * 60; // Cap single un-paused stretch at 45 min

function computeAccumulatedTimerSeconds(session: {
  timer_running?: boolean;
  timer_started_at?: string | null;
  elapsed_active_seconds?: number;
}, nowMs: number): number {
  const base = Math.max(0, Number(session.elapsed_active_seconds ?? 0));
  if (!session.timer_running || !session.timer_started_at) return base;
  const startedMs = Date.parse(session.timer_started_at);
  if (!Number.isFinite(startedMs) || startedMs > nowMs) return base;
  const deltaSec = Math.min(MAX_CONTINUOUS_TIMER_SLICE_SEC, Math.max(0, Math.round((nowMs - startedMs) / 1000)));
  return base + deltaSec;
}

// deno-lint-ignore no-explicit-any
async function pauseOtherRunningSessions(service: any, userId: string, exceptSessionId: string | null, nowMs: number) {
  let query = service
    .from("sessions")
    .select("id, timer_running, timer_started_at, elapsed_active_seconds")
    .eq("user_id", userId)
    .eq("timer_running", true);
  if (exceptSessionId) {
    query = query.neq("id", exceptSessionId);
  }
  const { data: runningRows } = await query;
  if (!runningRows || runningRows.length === 0) return;
  await Promise.all(
    // deno-lint-ignore no-explicit-any
    runningRows.map((row: any) =>
      service
        .from("sessions")
        .update({
          timer_running: false,
          timer_started_at: null,
          elapsed_active_seconds: computeAccumulatedTimerSeconds(row, nowMs),
        })
        .eq("id", row.id)
    ),
  );
}

// deno-lint-ignore no-explicit-any
async function loadMissedStemIdsForStudent(service: any, userId: string, paper: "P1" | "P3"): Promise<Set<string>> {
  const [turnsRes, bank] = await Promise.all([
    service
      .from("turns")
      .select("stem_id, verdict, stage_after, awarded_marks, max_marks")
      .eq("user_id", userId)
      .neq("verdict", "system")
      .neq("verdict", "clarification")
      .order("created_at", { ascending: true })
      .limit(500),
    loadActivePaperStemsWithFirstParts(service, paper),
  ]);
  const activePaperStems = new Set(bank.stems.map((s) => s.id));
  const bestByStem = new Map<string, { ratio: number; taught: boolean }>();
  for (const t of turnsRes.data || []) {
    if (!t.stem_id || !activePaperStems.has(t.stem_id)) continue;
    const maxM = Math.max(1, Number(t.max_marks ?? 1));
    const earnedM = Math.max(0, Number(t.awarded_marks ?? 0));
    const ratio = earnedM / maxM;
    const prev = bestByStem.get(t.stem_id) ?? { ratio: 0, taught: false };
    bestByStem.set(t.stem_id, {
      ratio: Math.max(prev.ratio, ratio),
      taught: prev.taught || t.stage_after === "teach",
    });
  }
  const missed = new Set<string>();
  for (const [sid, info] of bestByStem.entries()) {
    if (info.ratio < 0.6 || (info.taught && info.ratio < 0.85)) {
      missed.add(sid);
    }
  }
  return missed;
}

// deno-lint-ignore no-explicit-any
async function createNewSessionWithOpeningTurn(
  // deno-lint-ignore no-explicit-any
  service: any,
  profile: ProfileRow,
  paper: "P1" | "P3",
  isDiagnostic: boolean,
  options?: {
    studyMode?: "adaptive" | "topic_drill" | "retry_missed";
    focusTopicId?: string | null;
  },
) {
  const studyMode: "adaptive" | "topic_drill" | "retry_missed" =
    options?.studyMode === "topic_drill" || options?.studyMode === "retry_missed"
      ? options.studyMode
      : "adaptive";
  const focusTopicId = studyMode === "topic_drill" && options?.focusTopicId ? options.focusTopicId : null;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const missedStemIds = studyMode === "retry_missed"
    ? await loadMissedStemIdsForStudent(service, profile.id, paper)
    : undefined;

  // Pause any currently live session so only the new session has the green live dot
  const [, picked, lastSessionRes, topicsList] = await Promise.all([
    pauseOtherRunningSessions(service, profile.id, null, nowMs),
    pickNextStemForStudent(service, profile.id, paper, {
      preferEasyWin: studyMode !== "retry_missed",
      onlyTopicId: focusTopicId,
      preferStemIds: missedStemIds,
    }),
    service
      .from("sessions")
      .select("session_number")
      .eq("user_id", profile.id)
      .order("session_number", { ascending: false })
      .limit(1)
      .maybeSingle(),
    loadActiveTopicsForPaper(service, paper),
  ]);
  const { stem, firstPart } = picked;
  const lastSession = lastSessionRes.data;

  const [, { data: stemPartsData }] = await Promise.all([
    recordTutorSeenStem(service, profile.id, stem.id),
    service
      .from("question_parts")
      .select("id, stem_id, part_label, part_order, topic_id, prompt_text, part_image_url, difficulty, marks")
      .eq("stem_id", stem.id)
      .order("part_order", { ascending: true }),
  ]);

  const nextNum = (lastSession?.session_number ?? 0) + 1;
  const stemParts = (stemPartsData || []).length > 0
    ? stemPartsData
    : [firstPart];
  const totalStemMarks =
    stemParts.reduce((sum: number, p: { marks?: number }) => sum + Number(p.marks || 0), 0) ||
    stem.total_marks ||
    firstPart.marks;
  const topicName = topicsList.find((t) => t.id === firstPart.topic_id)?.name ?? "";

  const modeLabel =
    studyMode === "topic_drill"
      ? "Topic"
      : studyMode === "retry_missed"
      ? "Retry Missed"
      : "Adaptive";
  const title = `${modeLabel} · ${topicName || stem.source_ref}`;

  const { data: session, error: sessErr } = await service
    .from("sessions")
    .insert({
      user_id: profile.id,
      title,
      paper,
      session_number: nextNum,
      is_diagnostic: isDiagnostic,
      study_mode: studyMode,
      focus_topic_id: focusTopicId,
      timer_running: true,
      timer_started_at: nowIso,
      elapsed_active_seconds: 0,
      stage: "attempt",
      current_stem_id: stem.id,
      current_part_id: firstPart.id,
      hint_level: 0,
      attempts_on_part: 0,
      prior_part_context: [],
      state_summary: `Paper ${paper} (${modeLabel}), Stem ${stem.source_ref} (${totalStemMarks} marks, ${stemParts.length} part${stemParts.length === 1 ? "" : "s"}).`,
    })
    .select("*")
    .single();

  if (sessErr) throw new Error(`Failed to create session: ${sessErr.message}`);

  const openingReason =
    studyMode === "retry_missed"
      ? missedStemIds && missedStemIds.has(stem.id)
        ? "Retry Missed mode — let's revisit a question you missed earlier and lock in the method."
        : "No missed questions waiting yet — starting with a fresh confidence-building question!"
      : studyMode === "topic_drill"
      ? `Topic Practice mode — focusing on **${topicName || paper}**.`
      : undefined;

  const openingReply = buildPngOnlyOpeningReply({
    topicName: topicName || `${paper} Practice`,
    parts: stemParts,
    reasonForStudent: openingReason,
  });

  const { data: openingTurn, error: turnErr } = await service
    .from("turns")
    .insert({
      session_id: session.id,
      user_id: profile.id,
      turn_index: 1,
      stem_id: stem.id,
      part_id: firstPart.id,
      stage_before: isDiagnostic ? "diagnose" : "attempt",
      stage_after: "attempt",
      student_message: "",
      tutor_reply: openingReply,
      verdict: "system",
      awarded_marks: 0,
      max_marks: totalStemMarks,
      marks_breakdown: [],
      hint_level_given: 0,
      is_flagged: false,
    })
    .select("*")
    .single();

  if (turnErr) throw new Error(`Failed to insert opening turn: ${turnErr.message}`);
  return {
    session: session as SessionRow,
    openingTurn,
    stem,
    parts: stemParts,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return jsonResponse({ error: "Server environment misconfigured" }, 500);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) {
      return jsonResponse({ error: "Missing bearer token" }, 401);
    }
    const jwt = authHeader.slice(7).trim();

    const { authClient, service } = getSupabaseClients(supabaseUrl, anonKey, serviceKey);

    // Run JWT verification and JSON body parsing concurrently
    const [authResult, bodyResult] = await Promise.all([
      authClient.auth.getUser(jwt),
      req.json().then(
        (b: unknown) => ({ ok: true as const, data: b as Record<string, unknown> }),
        () => ({ ok: false as const, data: null }),
      ),
    ]);

    const { data: userRes, error: authErr } = authResult;
    if (authErr || !userRes?.user) {
      return jsonResponse({ error: "Invalid or expired session" }, 401);
    }
    if (!bodyResult.ok || !bodyResult.data) {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }
    const userId = userRes.user.id;
    const body = bodyResult.data;

    const { data: profile, error: profErr } = await service
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (profErr || !profile) {
      return jsonResponse({ error: "Profile not found for authenticated user" }, 403);
    }

    const typedProfile = profile as ProfileRow;

    const action = String(body.action ?? "");
    const nowMs = Date.now();
    const deepseekApiKey = (Deno.env.get("DEEPSEEK_API_KEY") ?? "").trim();
    const activeMode: "deepseek" | "mock" = deepseekApiKey ? "deepseek" : "mock";

    // Global lock check across all actions
    if (typedProfile.is_locked) {
      return jsonResponse(
        {
          error: "Account is locked after repeated misuse flags. Ask your teacher to unlock it.",
          code: "ACCOUNT_LOCKED",
          profile: typedProfile,
        },
        423,
      );
    }

    // Active cooldown check — enforce on chat turns, while still letting students view mark scheme, skip/flag, or sign unlocked images
    const cooldownExemptActions = new Set([
      "reveal_solution",
      "next_question",
      "report_question",
      "sign_mark_schemes",
      "end_session",
    ]);
    const cooldownUntilMs = typedProfile.cooldown_until ? Date.parse(typedProfile.cooldown_until) : 0;
    if (cooldownUntilMs > nowMs && !cooldownExemptActions.has(action)) {
      const remainingSeconds = Math.ceil((cooldownUntilMs - nowMs) / 1000);
      return jsonResponse(
        {
          error: `Cooldown active. Try again in ${remainingSeconds} seconds (you can still view the mark scheme or skip to the next question).`,
          code: "COOLDOWN_ACTIVE",
          remaining_seconds: remainingSeconds,
          cooldown_until: typedProfile.cooldown_until,
          profile: typedProfile,
        },
        429,
      );
    }

    // ------------------------------------------------------------------------
    // Action 1: submit_onboarding (Session 1 0-10 topic self-assessment)
    // ------------------------------------------------------------------------
    if (action === "submit_onboarding") {
      const requestedPaper = body.paper === "P3" ? "P3" : "P1";
      const paper: "P1" | "P3" =
        typedProfile.course === "BOTH" || typedProfile.role === "admin"
          ? requestedPaper
          : typedProfile.course;

      const ratingsObj = (body.ratings && typeof body.ratings === "object")
        ? (body.ratings as Record<string, unknown>)
        : {};

      const [activeTopics, { data: existingMastery }] = await Promise.all([
        loadActiveTopicsForPaper(service, paper),
        service
          .from("mastery")
          .select("topic_id, score, total_attempts")
          .eq("user_id", userId),
      ]);

      const validTopicIds = new Set(activeTopics.map((t) => t.id));

      const priorByTopic = new Map<string, { score: number; total_attempts: number }>();
      for (const row of existingMastery || []) {
        priorByTopic.set(row.topic_id, {
          score: Number(row.score),
          total_attempts: Number(row.total_attempts ?? 0),
        });
      }

      const masteryUpserts = [];
      for (const topicId of validTopicIds) {
        const rawVal = Number(ratingsObj[topicId]);
        const clamped = Number.isFinite(rawVal) ? Math.min(10, Math.max(0, Math.round(rawVal))) : 5;
        const existing = priorByTopic.get(topicId);
        // If historical score-report prior exists, blend 70% historical evidence + 30% self-rating
        const blendedScore = existing
          ? Math.round((existing.score * 0.7 + clamped * 0.3) * 100) / 100
          : clamped;
        masteryUpserts.push({
          user_id: userId,
          topic_id: topicId,
          self_rating: clamped,
          score: blendedScore,
        });
      }

      const [mastRes, upProfRes] = await Promise.all([
        masteryUpserts.length > 0
          ? service.from("mastery").upsert(masteryUpserts, { onConflict: "user_id,topic_id" })
          : Promise.resolve({ error: null }),
        service
          .from("profiles")
          .update({ onboarding_completed: true })
          .eq("id", userId)
          .select("*")
          .single(),
      ]);

      if (mastRes?.error) {
        return jsonResponse({ error: `Could not save ratings: ${mastRes.error.message}` }, 500);
      }
      if (upProfRes.error) {
        return jsonResponse({ error: `Could not update profile: ${upProfRes.error.message}` }, 500);
      }
      const updatedProfile = upProfRes.data;

      const created = await createNewSessionWithOpeningTurn(
        service,
        updatedProfile as ProfileRow,
        paper,
        true,
      );

      return jsonResponse({
        ok: true,
        mode: activeMode,
        session_id: created.session.id,
        session: created.session,
        turn: created.openingTurn,
        stem: created.stem,
        parts: created.parts,
        profile: updatedProfile,
      });
    }

    // ------------------------------------------------------------------------
    // Action 2: start_session (Adaptive Practice, Pick a Topic, or Retry Missed)
    // ------------------------------------------------------------------------
    if (action === "start_session") {
      if (!typedProfile.onboarding_completed) {
        return jsonResponse({ error: "Complete Session 1 topic self-check first." }, 400);
      }
      const requestedPaper = body.paper === "P3" ? "P3" : "P1";
      const paper: "P1" | "P3" =
        typedProfile.course === "BOTH" || typedProfile.role === "admin"
          ? requestedPaper
          : typedProfile.course;

      const rawStudyMode = typeof body.study_mode === "string" ? body.study_mode.trim() : "adaptive";
      const studyMode: "adaptive" | "topic_drill" | "retry_missed" =
        rawStudyMode === "topic_drill" || rawStudyMode === "retry_missed"
          ? rawStudyMode
          : "adaptive";
      const focusTopicId =
        studyMode === "topic_drill" && typeof body.focus_topic_id === "string" && body.focus_topic_id.trim()
          ? body.focus_topic_id.trim()
          : null;

      const created = await createNewSessionWithOpeningTurn(service, typedProfile, paper, false, {
        studyMode,
        focusTopicId,
      });
      return jsonResponse({
        ok: true,
        mode: activeMode,
        session_id: created.session.id,
        session: created.session,
        turn: created.openingTurn,
        stem: created.stem,
        parts: created.parts,
        profile: typedProfile,
      });
    }

    // ------------------------------------------------------------------------
    // Action 2b: toggle_session_timer (Stop/End session -> red dot; Resume -> green dot)
    // ------------------------------------------------------------------------
    if (action === "toggle_session_timer") {
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      const wantRunning = Boolean(body.running);
      if (!sessionId) {
        return jsonResponse({ error: "session_id is required" }, 400);
      }

      const { data: sessionRow, error: sessErr } = await service
        .from("sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("user_id", userId)
        .maybeSingle();

      if (sessErr || !sessionRow) {
        return jsonResponse({ error: "Session not found" }, 404);
      }

      const session = sessionRow as SessionRow;
      const nowIso = new Date(nowMs).toISOString();

      if (wantRunning) {
        await pauseOtherRunningSessions(service, userId, session.id, nowMs);
        const alreadyRunning = Boolean(session.timer_running && session.timer_started_at);
        const patch = alreadyRunning
          ? { timer_running: true }
          : {
              timer_running: true,
              timer_started_at: nowIso,
              stage: session.stage === "completed" ? "summary" : session.stage,
            };
        const { data: updated, error: upErr } = await service
          .from("sessions")
          .update(patch)
          .eq("id", session.id)
          .select("*")
          .single();
        if (upErr) return jsonResponse({ error: upErr.message }, 500);
        return jsonResponse({ ok: true, session: updated });
      } else {
        const totalElapsed = computeAccumulatedTimerSeconds(session, nowMs);
        const { data: updated, error: upErr } = await service
          .from("sessions")
          .update({
            timer_running: false,
            timer_started_at: null,
            elapsed_active_seconds: totalElapsed,
          })
          .eq("id", session.id)
          .select("*")
          .single();
        if (upErr) return jsonResponse({ error: upErr.message }, 500);
        return jsonResponse({ ok: true, session: updated });
      }
    }

    // ------------------------------------------------------------------------
    // Action 3: send_turn (Turn loop + misuse enforcement + deterministic state machine)
    // ------------------------------------------------------------------------
    if (action === "send_turn") {
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      const rawMessage = typeof body.message === "string" ? body.message.trim() : "";

      if (!sessionId) {
        return jsonResponse({ error: "session_id is required" }, 400);
      }
      if (!rawMessage) {
        return jsonResponse({ error: "Message cannot be empty" }, 400);
      }
      if (rawMessage.length > MAX_MESSAGE_LENGTH) {
        return jsonResponse(
          { error: `Message exceeds ${MAX_MESSAGE_LENGTH} character limit.` },
          400,
        );
      }

      // Run rate-limit check, session ownership lookup, and next turn_index concurrently
      const windowStartIso = new Date(nowMs - RATE_LIMIT_WINDOW_MS).toISOString();
      const [rlRes, sessRes, lastTurnRes] = await Promise.all([
        service
          .from("turns")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .neq("verdict", "system")
          .gte("created_at", windowStartIso),
        service
          .from("sessions")
          .select("*")
          .eq("id", sessionId)
          .eq("user_id", userId)
          .maybeSingle(),
        service
          .from("turns")
          .select("turn_index")
          .eq("session_id", sessionId)
          .order("turn_index", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (!rlRes.error && (rlRes.count ?? 0) >= RATE_LIMIT_MAX_TURNS) {
        return jsonResponse(
          {
            error: "Rate limit reached. Take a short pause before sending another submission.",
            code: "RATE_LIMITED",
          },
          429,
        );
      }

      if (sessRes.error || !sessRes.data) {
        return jsonResponse({ error: "Session not found" }, 404);
      }

      const session = sessRes.data as SessionRow;
      if (session.stage === "summary" || session.stage === "completed") {
        return jsonResponse({
          error: "This session is complete. Click '+ New Session' for your next question.",
        }, 400);
      }
      if (!session.current_stem_id || !session.current_part_id) {
        return jsonResponse({ error: "Session has no active question part" }, 400);
      }

      const nextTurnIndex = (lastTurnRes.data?.turn_index ?? 0) + 1;

      // 0. Check for out-of-curriculum or diagram report BEFORE misuse checks (zero strike, zero mastery penalty)
      if (isOutOfCurriculumReport(rawMessage)) {
        return await flagAndAdvanceToNextQuestion({
          service,
          userId,
          session,
          rawNote: rawMessage,
          reason: "not_in_curriculum",
          activeMode,
          profile: typedProfile,
        });
      }
      if (isDiagramReport(rawMessage)) {
        return await flagAndAdvanceToNextQuestion({
          service,
          userId,
          session,
          rawNote: rawMessage,
          reason: "diagram_question",
          activeMode,
          profile: typedProfile,
        });
      }

      // 1. Pre-LLM deterministic misuse check (zero LLM engagement)
      const obviousMisuse = detectObviousMisuse(rawMessage);
      if (obviousMisuse) {
        const penalty = computePenalty(
          obviousMisuse,
          typedProfile.strike_count,
          typedProfile.last_strike_at,
          nowMs,
        );

        const [{ data: updatedProfile }, { data: flaggedTurn }] = await Promise.all([
          service
            .from("profiles")
            .update({
              strike_count: penalty.new_strike_count,
              last_strike_at: new Date(nowMs).toISOString(),
              cooldown_until: penalty.cooldown_until,
              is_locked: penalty.is_locked,
            })
            .eq("id", userId)
            .select("*")
            .single(),
          service
            .from("turns")
            .insert({
              session_id: session.id,
              user_id: userId,
              turn_index: nextTurnIndex,
              stem_id: session.current_stem_id,
              part_id: session.current_part_id,
              stage_before: session.stage,
              stage_after: session.stage,
              student_message: rawMessage,
              tutor_reply: penalty.canned_reply,
              verdict: obviousMisuse,
              awarded_marks: 0,
              max_marks: 0,
              marks_breakdown: [],
              hint_level_given: 0,
              is_flagged: true,
              flag_reason: obviousMisuse,
            })
            .select("*")
            .single(),
        ]);

        return jsonResponse({
          ok: true,
          mode: activeMode,
          turn: flaggedTurn,
          session,
          profile: updatedProfile ?? typedProfile,
          penalty,
        });
      }

      // 2. Require an attempt before any hint (non-penalized nudge)
      if (isHintRequestWithoutAttempt(rawMessage, session.attempts_on_part)) {
        const reply =
          "Please share a first attempt before asking for a hint — write down the formula, substitution, or first algebraic step you think applies.";
        const { data: nudgeTurn } = await service
          .from("turns")
          .insert({
            session_id: session.id,
            user_id: userId,
            turn_index: nextTurnIndex,
            stem_id: session.current_stem_id,
            part_id: session.current_part_id,
            stage_before: session.stage,
            stage_after: session.stage,
            student_message: rawMessage,
            tutor_reply: reply,
            verdict: "clarification",
            awarded_marks: 0,
            max_marks: 0,
            marks_breakdown: [],
            hint_level_given: 0,
            is_flagged: false,
          })
          .select("*")
          .single();

        return jsonResponse({
          ok: true,
          mode: activeMode,
          turn: nudgeTurn,
          session,
          profile: typedProfile,
        });
      }

      // 3. Load current stem, ALL parts & secrets (whole-question grading), last 4 turns on this stem, and learner context
      const [stemRes, partsRes, recentTurnsRes, stemStartRes] = await Promise.all([
        service.from("question_stems").select("*").eq("id", session.current_stem_id).single(),
        service
          .from("question_parts")
          .select("id, stem_id, part_label, part_order, topic_id, prompt_text, difficulty, marks")
          .eq("stem_id", session.current_stem_id)
          .order("part_order", { ascending: true }),
        service
          .from("turns")
          .select("student_message, tutor_reply, verdict")
          .eq("session_id", session.id)
          .eq("stem_id", session.current_stem_id)
          .neq("verdict", "system")
          .order("turn_index", { ascending: false })
          .limit(4),
        service
          .from("turns")
          .select("created_at")
          .eq("session_id", session.id)
          .eq("stem_id", session.current_stem_id)
          .order("turn_index", { ascending: true })
          .limit(1)
          .maybeSingle(),
      ]);
      const stemStartMs = stemStartRes?.data?.created_at
        ? Date.parse(stemStartRes.data.created_at)
        : NaN;
      const elapsedSeconds = Number.isFinite(stemStartMs)
        ? Math.max(0, Math.round((nowMs - stemStartMs) / 1000))
        : null;

      const parts = (partsRes.data || []) as PartInfo[];
      if (stemRes.error || !stemRes.data || parts.length === 0) {
        return jsonResponse({ error: "Question data unavailable for this session" }, 500);
      }

      const currentPart = parts.find((p) => p.id === session.current_part_id) ?? parts[0];

      // Fetch mark-scheme secrets, recurring errors, full topic mastery row, and Ask Tutor usage in ONE parallel round-trip
      const [allSecretsRes, topErrRes, topicMastRes, tutorHelpRes] = await Promise.all([
        service
          .from("question_part_secrets")
          .select("part_id, mark_scheme, final_answer, worked_solution, forbidden_tokens, mark_scheme_image_url")
          .in("part_id", parts.map((p) => p.id)),
        service
          .from("learner_error_stats")
          .select("error_type, occurrences")
          .eq("user_id", userId)
          .eq("topic_id", currentPart.topic_id)
          .gt("occurrences", 0)
          .order("occurrences", { ascending: false })
          .limit(2),
        service
          .from("mastery")
          .select("*")
          .eq("user_id", userId)
          .eq("topic_id", currentPart.topic_id)
          .maybeSingle(),
        service
          .from("tutor_questions")
          .select("id", { count: "exact", head: true })
          .eq("session_id", session.id)
          .eq("stem_id", session.current_stem_id)
          .eq("verdict", "answered"),
      ]);
      const usedTutorHelp = (tutorHelpRes?.count ?? 0) > 0;

      const allSecretsData = allSecretsRes.data;
      if (allSecretsRes.error || !allSecretsData || allSecretsData.length === 0) {
        return jsonResponse({ error: "Question mark scheme unavailable for this session" }, 500);
      }

      const secretByPartId = new Map<string, PartSecret>();
      for (const s of allSecretsData as PartSecret[]) {
        secretByPartId.set(s.part_id, s);
      }

      const primarySecret = secretByPartId.get(currentPart.id) ?? (allSecretsData[0] as PartSecret);
      const allPartsWithSecrets: StemPartWithSecret[] = parts.map((p) => {
        const s = secretByPartId.get(p.id);
        return {
          part_id: p.id,
          part_label: p.part_label,
          topic_id: p.topic_id,
          difficulty: p.difficulty,
          marks: p.marks,
          prompt_text: p.prompt_text,
          mark_scheme: Array.isArray(s?.mark_scheme) ? s!.mark_scheme : [],
          final_answer: s?.final_answer ?? "",
          worked_solution: s?.worked_solution ?? "",
          forbidden_tokens: Array.isArray(s?.forbidden_tokens) ? s!.forbidden_tokens : [],
          mark_scheme_image_url: s?.mark_scheme_image_url ?? null,
        };
      });
      const stemMsImagePath =
        allPartsWithSecrets.find((p) => p.mark_scheme_image_url)?.mark_scheme_image_url ?? null;
      const totalStemMarks =
        allPartsWithSecrets.reduce((sum, p) => sum + Number(p.marks || 0), 0) || currentPart.marks;
      const allForbiddenTokens = allPartsWithSecrets.flatMap((p) => [
        ...(p.final_answer ? [p.final_answer] : []),
        ...p.forbidden_tokens,
      ]);
      const recentTurns = (recentTurnsRes.data || []).reverse();

      const recurringErrors = (topErrRes.data || []).map(
        (r: { error_type: string; occurrences: number }) => `${r.error_type} (${r.occurrences}x)`,
      );
      const activeWeakSubskills: string[] = Array.isArray(topicMastRes.data?.weak_subskills)
        ? topicMastRes.data.weak_subskills
        : [];

      // 4. Invoke DeepSeek (`deepseek-chat`) when DEEPSEEK_API_KEY is configured, else mock grader
      // Students submit the whole question at once, so hasNextPart is false.
      const graderInput = {
        studentMessage: rawMessage,
        wrappedStudentAnswer: wrapStudentAnswer(rawMessage),
        currentStage: session.stage,
        currentHintLevel: session.hint_level,
        attemptsOnPart: session.attempts_on_part,
        stemPrompt: stemRes.data.prompt_text,
        part: currentPart,
        secret: primarySecret,
        allPartsWithSecrets,
        totalStemMarks,
        priorPartContext: Array.isArray(session.prior_part_context) ? session.prior_part_context : [],
        recentTurns,
        stateSummary: session.state_summary || "",
      };

      let graded;
      let leakDetected = false;
      let cacheHitTokens = 0;

      if (activeMode === "deepseek") {
        try {
          const dsRes = await runDeepSeekGrader({
            service,
            apiKey: deepseekApiKey,
            userId,
            sessionId: session.id,
            input: graderInput,
            hasNextPart: false,
            recurringErrors,
            tutorNote: typedProfile.tutor_note || "",
            weakSubskills: activeWeakSubskills,
          });
          graded = dsRes;
          leakDetected = dsRes.leak_detected;
          cacheHitTokens = dsRes.cache_hit_tokens;
        } catch (err) {
          if (err instanceof BudgetCapError) {
            return jsonResponse(
              { error: err.message, code: "BUDGET_CAP_REACHED" },
              503,
            );
          }
          throw err;
        }
      } else {
        graded = runMockGrader(graderInput);
        if (
          !isMisuseVerdict(graded.verdict) &&
          graded.verdict !== "correct" &&
          graded.verdict !== "out_of_curriculum" &&
          graded.verdict !== "diagram_question" &&
          !computeTransition({
            currentStage: session.stage,
            currentHintLevel: session.hint_level,
            attemptsOnPart: session.attempts_on_part,
            verdict: graded.verdict,
            hasNextPart: false,
          }).shouldRevealWorkedSolution
        ) {
          const scan = detectAnswerLeak(
            graded.feedback_text,
            primarySecret.final_answer,
            allForbiddenTokens,
          );
          if (scan.leaked) {
            leakDetected = true;
            graded.feedback_text =
              `Focus on the key method step for this question and check each algebraic line carefully before simplifying.`;
          }
        }
      }

      // Handle LLM-detected out-of-curriculum or diagram report cleanly with zero penalty and immediate skip
      if (graded.verdict === "out_of_curriculum" || graded.verdict === "diagram_question") {
        return await flagAndAdvanceToNextQuestion({
          service,
          userId,
          session,
          rawNote: rawMessage,
          reason: graded.verdict === "diagram_question" ? "diagram_question" : "not_in_curriculum",
          activeMode,
          profile: typedProfile,
        });
      }

      // Handle LLM-classified misuse identically to pre-LLM misuse
      if (isMisuseVerdict(graded.verdict)) {
        const penalty = computePenalty(
          graded.verdict,
          typedProfile.strike_count,
          typedProfile.last_strike_at,
          nowMs,
        );
        const [{ data: updatedProfile }, { data: flaggedTurn }] = await Promise.all([
          service
            .from("profiles")
            .update({
              strike_count: penalty.new_strike_count,
              last_strike_at: new Date(nowMs).toISOString(),
              cooldown_until: penalty.cooldown_until,
              is_locked: penalty.is_locked,
            })
            .eq("id", userId)
            .select("*")
            .single(),
          service
            .from("turns")
            .insert({
              session_id: session.id,
              user_id: userId,
              turn_index: nextTurnIndex,
              stem_id: session.current_stem_id,
              part_id: session.current_part_id,
              stage_before: session.stage,
              stage_after: session.stage,
              student_message: rawMessage,
              tutor_reply: penalty.canned_reply,
              verdict: graded.verdict,
              awarded_marks: 0,
              max_marks: totalStemMarks,
              marks_breakdown: [],
              hint_level_given: 0,
              is_flagged: true,
              flag_reason: graded.verdict,
              prompt_tokens: graded.prompt_tokens,
              completion_tokens: graded.completion_tokens,
              cost_micro_rmb: graded.cost_micro_rmb,
            })
            .select("*")
            .single(),
        ]);

        return jsonResponse({
          ok: true,
          mode: activeMode,
          turn: flaggedTurn,
          session,
          profile: updatedProfile ?? typedProfile,
          penalty,
        });
      }

      // 5. Compute deterministic state transition in code (whole-question mode: hasNextPart = false)
      const transition = computeTransition({
        currentStage: session.stage,
        currentHintLevel: session.hint_level,
        attemptsOnPart: session.attempts_on_part,
        verdict: graded.verdict,
        hasNextPart: false,
      });

      const allowAnswerInBreakdown =
        graded.verdict === "correct" || transition.shouldRevealWorkedSolution;
      const safeMarksBreakdown = sanitizeMarksBreakdown(
        graded.marks_breakdown,
        primarySecret.final_answer,
        allForbiddenTokens,
        allowAnswerInBreakdown,
      );

      const clampedAwardedMarks = Math.min(totalStemMarks, Math.max(0, graded.awarded_marks));
      let tutorReply = graded.feedback_text;
      let extraPromptTokens = 0;
      let extraCompletionTokens = 0;
      let extraCostMicroRmb = 0;
      let unlockedMsPath: string | null = null;
      let unlockedMsSignedUrl: string | null = null;

      // Unlock official Mark Scheme PNG on correct answer OR Hint 3 reveal.
      // Run Storage URL signing, optional DeepSeek explanation, and mastery update concurrently!
      const shouldUnlockMs = graded.verdict === "correct" || transition.shouldRevealWorkedSolution;
      if (shouldUnlockMs) {
        unlockedMsPath = stemMsImagePath;
      }

      const [signedUrlRes, explRes, masteryUpdate] = await Promise.all([
        shouldUnlockMs ? signMarkSchemePath(service, unlockedMsPath) : Promise.resolve(null),
        shouldUnlockMs && transition.shouldRevealWorkedSolution && activeMode === "deepseek"
          ? generateWorkedExplanationWithDeepSeek({
              service,
              apiKey: deepseekApiKey,
              userId,
              sessionId: session.id,
              sourceRef: stemRes.data.source_ref,
              stemPrompt: stemRes.data.prompt_text,
              partsWithSecrets: allPartsWithSecrets,
              studentLastAttempt: rawMessage,
            }).catch(() => null)
          : Promise.resolve(null),
        updateMasteryAndErrors(service, {
          userId,
          topicId: currentPart.topic_id,
          difficulty: currentPart.difficulty,
          verdict: graded.verdict,
          awardedMarks: clampedAwardedMarks,
          maxMarks: totalStemMarks,
          attemptsBeforeTurn: session.attempts_on_part,
          hintLevelBeforeTurn: session.hint_level,
          hintLevelGiven: transition.hintLevelGiven,
          revealedWorkedSolution: transition.shouldRevealWorkedSolution,
          isTransferStem: Boolean(session.is_transfer),
          usedTutorHelp,
          errorType: graded.error_type,
          existingMastery: topicMastRes.data ?? null,
          hasPreloadedMastery: true,
        }),
      ]);

      unlockedMsSignedUrl = signedUrlRes;
      if (explRes) {
        extraPromptTokens += explRes.prompt_tokens;
        extraCompletionTokens += explRes.completion_tokens;
        extraCostMicroRmb += explRes.cost_micro_rmb;
        if (explRes.worked_solution_markdown) {
          tutorReply += `\n\n**Step-by-Step Explanation:**\n${explRes.worked_solution_markdown}`;
        }
      }

      const priorContext: PriorPartContextItem[] = Array.isArray(session.prior_part_context)
        ? [...session.prior_part_context]
        : [];
      const partOutcomeLabel = transition.shouldRevealWorkedSolution ? "taught" : graded.verdict;

      if (transition.shouldFinishStem) {
        for (const p of allPartsWithSecrets) {
          priorContext.push({
            part_label: p.part_label,
            outcome: partOutcomeLabel,
            final_answer: p.final_answer,
          });
        }
        tutorReply += `\n\n---\n**Question complete (${stemRes.data.source_ref}).** Click **Next Question** below to continue, or **Finish Session** for your summary.`;
      }

      const masteryNote = masteryUpdate
        ? ` Topic mastery ${masteryUpdate.previousScore.toFixed(1)}->${masteryUpdate.newScore.toFixed(1)}.`
        : "";
      const errNote = recurringErrors.length
        ? ` Top recurring errors: ${recurringErrors.join(", ")}.`
        : "";

      const updatedSummary =
        `Paper ${session.paper}, Stem ${stemRes.data.source_ref} (${totalStemMarks} marks), Stage ${transition.stageAfter}.${masteryNote}${errNote}`;

      const sessionPatch: Record<string, unknown> = {
        stage: transition.stageAfter,
        current_part_id: currentPart.id,
        hint_level: transition.nextHintLevel,
        attempts_on_part: transition.nextAttemptsOnPart,
        prior_part_context: priorContext,
        state_summary: updatedSummary,
      };
      if (!session.timer_running) {
        sessionPatch.timer_running = true;
        sessionPatch.timer_started_at = new Date(nowMs).toISOString();
      }

      const [upSessRes, insTurnRes] = await Promise.all([
        service
          .from("sessions")
          .update(sessionPatch)
          .eq("id", session.id)
          .select("*")
          .single(),
        service
          .from("turns")
          .insert({
            session_id: session.id,
            user_id: userId,
            turn_index: nextTurnIndex,
            stem_id: session.current_stem_id,
            part_id: currentPart.id,
            stage_before: session.stage,
            stage_after: transition.turnStageAfter,
            student_message: rawMessage,
            tutor_reply: tutorReply,
            verdict: graded.verdict,
            awarded_marks: clampedAwardedMarks,
            max_marks: totalStemMarks,
            marks_breakdown: safeMarksBreakdown,
            ai_awarded_marks: clampedAwardedMarks,
            ai_marks_breakdown: safeMarksBreakdown,
            elapsed_seconds: elapsedSeconds,
            error_type: graded.error_type,
            hint_level_given: transition.hintLevelGiven,
            is_flagged: false,
            leak_detected: leakDetected,
            mark_scheme_image_path: unlockedMsPath,
            prompt_tokens: graded.prompt_tokens + extraPromptTokens,
            completion_tokens: graded.completion_tokens + extraCompletionTokens,
            cost_micro_rmb: graded.cost_micro_rmb + extraCostMicroRmb,
          })
          .select("*")
          .single(),
      ]);

      if (upSessRes.error) {
        return jsonResponse({ error: `Failed to update session: ${upSessRes.error.message}` }, 500);
      }
      if (insTurnRes.error) {
        return jsonResponse({ error: `Failed to log turn: ${insTurnRes.error.message}` }, 500);
      }
      const updatedSession = upSessRes.data;
      const insertedTurn = insTurnRes.data;

      // Sync decayed strike info in returned profile payload
      const effectiveStrikes = effectiveStrikeCount(
        typedProfile.strike_count,
        typedProfile.last_strike_at,
        nowMs,
      );

      return jsonResponse({
        ok: true,
        mode: activeMode,
        turn: insertedTurn,
        session: updatedSession,
        mastery_update: masteryUpdate,
        cache_hit_tokens: cacheHitTokens,
        mark_scheme_signed_url: unlockedMsSignedUrl,
        profile: { ...typedProfile, effective_strike_count: effectiveStrikes },
      });
    }

    // ------------------------------------------------------------------------
    // Action 3b: reveal_solution (Student opts to view mark scheme + explanation after a missed attempt)
    // ------------------------------------------------------------------------
    if (action === "reveal_solution") {
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      if (!sessionId) {
        return jsonResponse({ error: "session_id is required" }, 400);
      }

      const { data: sessionRow, error: sessErr } = await service
        .from("sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("user_id", userId)
        .maybeSingle();

      if (sessErr || !sessionRow) {
        return jsonResponse({ error: "Session not found" }, 404);
      }
      const session = sessionRow as SessionRow;
      if (session.stage === "summary" || session.stage === "completed") {
        return jsonResponse({ error: "This question is already complete. Click Next Question to continue." }, 400);
      }
      if (!session.current_stem_id || !session.current_part_id) {
        return jsonResponse({ error: "Session has no active question" }, 400);
      }

      const [stemRes, partsRes, lastTurnRes, lastStudentTurnRes] = await Promise.all([
        service.from("question_stems").select("*").eq("id", session.current_stem_id).single(),
        service
          .from("question_parts")
          .select("id, stem_id, part_label, part_order, topic_id, prompt_text, difficulty, marks")
          .eq("stem_id", session.current_stem_id)
          .order("part_order", { ascending: true }),
        service
          .from("turns")
          .select("turn_index")
          .eq("session_id", session.id)
          .order("turn_index", { ascending: false })
          .limit(1)
          .maybeSingle(),
        service
          .from("turns")
          .select("student_message")
          .eq("session_id", session.id)
          .eq("stem_id", session.current_stem_id)
          .neq("verdict", "system")
          .order("turn_index", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      const parts = (partsRes.data || []) as PartInfo[];
      if (stemRes.error || !stemRes.data || parts.length === 0) {
        return jsonResponse({ error: "Question data unavailable" }, 500);
      }

      const { data: allSecretsData, error: secErr } = await service
        .from("question_part_secrets")
        .select("part_id, mark_scheme, final_answer, worked_solution, forbidden_tokens, mark_scheme_image_url")
        .in("part_id", parts.map((p) => p.id));

      if (secErr || !allSecretsData || allSecretsData.length === 0) {
        return jsonResponse({ error: "Mark scheme unavailable" }, 500);
      }

      const secretByPartId = new Map<string, PartSecret>();
      for (const s of allSecretsData as PartSecret[]) secretByPartId.set(s.part_id, s);

      const currentPart = parts.find((p) => p.id === session.current_part_id) ?? parts[0];
      const allPartsWithSecrets: StemPartWithSecret[] = parts.map((p) => {
        const s = secretByPartId.get(p.id);
        return {
          part_id: p.id,
          part_label: p.part_label,
          topic_id: p.topic_id,
          difficulty: p.difficulty,
          marks: p.marks,
          prompt_text: p.prompt_text,
          mark_scheme: Array.isArray(s?.mark_scheme) ? s!.mark_scheme : [],
          final_answer: s?.final_answer ?? "",
          worked_solution: s?.worked_solution ?? "",
          forbidden_tokens: Array.isArray(s?.forbidden_tokens) ? s!.forbidden_tokens : [],
          mark_scheme_image_url: s?.mark_scheme_image_url ?? null,
        };
      });
      const stemMsImagePath =
        allPartsWithSecrets.find((p) => p.mark_scheme_image_url)?.mark_scheme_image_url ?? null;
      const totalStemMarks =
        allPartsWithSecrets.reduce((sum, p) => sum + Number(p.marks || 0), 0) || currentPart.marks;
      const lastStudentAttempt = String(lastStudentTurnRes.data?.student_message ?? "");

      let workedSolutionMd = "";
      let promptTokens = 0;
      let completionTokens = 0;
      let costMicroRmb = 0;

      // Run DeepSeek worked explanation, private mark-scheme signing, and mastery update concurrently!
      let budgetCapErr: BudgetCapError | null = null;
      const [explResult, unlockedMsSignedUrl, masteryUpdate] = await Promise.all([
        activeMode === "deepseek"
          ? generateWorkedExplanationWithDeepSeek({
              service,
              apiKey: deepseekApiKey,
              userId,
              sessionId: session.id,
              sourceRef: stemRes.data.source_ref,
              stemPrompt: stemRes.data.prompt_text,
              partsWithSecrets: allPartsWithSecrets,
              studentLastAttempt: lastStudentAttempt,
            }).catch((err) => {
              if (err instanceof BudgetCapError) budgetCapErr = err;
              return null;
            })
          : Promise.resolve(null),
        signMarkSchemePath(service, stemMsImagePath),
        updateMasteryAndErrors(service, {
          userId,
          topicId: currentPart.topic_id,
          difficulty: currentPart.difficulty,
          verdict: "incorrect",
          awardedMarks: 0,
          maxMarks: totalStemMarks,
          attemptsBeforeTurn: session.attempts_on_part,
          hintLevelBeforeTurn: session.hint_level,
          hintLevelGiven: 0,
          revealedWorkedSolution: true,
          isTransferStem: Boolean(session.is_transfer),
          errorType: null,
        }),
      ]);

      if (budgetCapErr) {
        return jsonResponse({ error: (budgetCapErr as BudgetCapError).message, code: "BUDGET_CAP_REACHED" }, 503);
      }
      if (explResult) {
        workedSolutionMd = explResult.worked_solution_markdown;
        promptTokens = explResult.prompt_tokens;
        completionTokens = explResult.completion_tokens;
        costMicroRmb = explResult.cost_micro_rmb;
      }

      const tutorReply = workedSolutionMd
        ? `**Step-by-Step Explanation:**\n${workedSolutionMd}\n\n---\nTake a moment to review the official mark scheme and key steps above. Click **Next Question** below whenever you're ready.`
        : `Review the official mark scheme above. Click **Next Question** below whenever you're ready — your tutor will pick a confidence-building follow-up.`;

      const nextTurnIndex = (lastTurnRes.data?.turn_index ?? 0) + 1;
      const priorContext: PriorPartContextItem[] = allPartsWithSecrets.map((p) => ({
        part_label: p.part_label,
        outcome: "taught",
        final_answer: p.final_answer,
      }));

      const [upSessRes, insTurnRes] = await Promise.all([
        service
          .from("sessions")
          .update({
            stage: "summary",
            hint_level: 3,
            prior_part_context: priorContext,
            state_summary: `Paper ${session.paper}, Stem ${stemRes.data.source_ref} — mark scheme & worked explanation reviewed; ready for next question.`,
          })
          .eq("id", session.id)
          .select("*")
          .single(),
        // stage_after = "teach" cues next_question to treat this stem as "taught" (triggers easy_win routing)
        service
          .from("turns")
          .insert({
            session_id: session.id,
            user_id: userId,
            turn_index: nextTurnIndex,
            stem_id: session.current_stem_id,
            part_id: currentPart.id,
            stage_before: session.stage,
            stage_after: "teach",
            student_message: "[Requested mark scheme & explanation]",
            tutor_reply: tutorReply,
            verdict: "incorrect",
            awarded_marks: 0,
            max_marks: totalStemMarks,
            marks_breakdown: [],
            error_type: null,
            hint_level_given: 0,
            is_flagged: false,
            leak_detected: false,
            mark_scheme_image_path: stemMsImagePath,
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            cost_micro_rmb: costMicroRmb,
          })
          .select("*")
          .single(),
      ]);

      if (upSessRes.error) {
        return jsonResponse({ error: `Failed to update session: ${upSessRes.error.message}` }, 500);
      }
      if (insTurnRes.error) {
        return jsonResponse({ error: `Failed to record reveal turn: ${insTurnRes.error.message}` }, 500);
      }
      const updatedSession = upSessRes.data;
      const insertedTurn = insTurnRes.data;

      return jsonResponse({
        ok: true,
        mode: activeMode,
        turn: insertedTurn,
        session: updatedSession,
        mastery_update: masteryUpdate,
        mark_scheme_signed_url: unlockedMsSignedUrl,
        profile: typedProfile,
      });
    }

    // ------------------------------------------------------------------------
    // Action 3c: sign_mark_schemes (Re-sign already-unlocked mark-scheme PNGs for this student's session)
    // ------------------------------------------------------------------------
    if (action === "sign_mark_schemes") {
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      if (!sessionId) {
        return jsonResponse({ error: "session_id is required" }, 400);
      }

      const { data: unlockedRows, error: uErr } = await service
        .from("turns")
        .select("mark_scheme_image_path")
        .eq("session_id", sessionId)
        .eq("user_id", userId)
        .not("mark_scheme_image_path", "is", null);

      if (uErr) {
        return jsonResponse({ error: `Failed to load mark schemes: ${uErr.message}` }, 500);
      }

      const uniquePaths = [
        ...new Set(
          (unlockedRows || [])
            .map((r: { mark_scheme_image_path: string | null }) => r.mark_scheme_image_path)
            .filter((p: string | null): p is string => Boolean(p)),
        ),
      ];

      const urls: Record<string, string> = {};
      if (uniquePaths.length > 0) {
        const { data: signedList, error: signErr } = await service.storage
          .from(MARK_SCHEME_BUCKET)
          .createSignedUrls(uniquePaths, 3600);
        if (!signErr && Array.isArray(signedList)) {
          for (const item of signedList) {
            if (item?.path && item?.signedUrl) {
              urls[item.path] = item.signedUrl;
            }
          }
        }
      }

      return jsonResponse({ ok: true, urls });
    }

    // ------------------------------------------------------------------------
    // Action 3d: report_question (Student flags question as not in curriculum or diagram & skips cleanly)
    // ------------------------------------------------------------------------
    if (action === "report_question") {
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      const flagReason: "not_in_curriculum" | "diagram_question" =
        body.reason === "diagram_question" ? "diagram_question" : "not_in_curriculum";
      const defaultNote = flagReason === "diagram_question"
        ? "[Flagged: Requires diagram / sketch]"
        : "[Flagged: Not part of our curriculum]";
      const note = typeof body.note === "string" && body.note.trim()
        ? body.note.trim()
        : defaultNote;
      if (!sessionId) {
        return jsonResponse({ error: "session_id is required" }, 400);
      }

      const { data: sessionRow, error: sessErr } = await service
        .from("sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("user_id", userId)
        .maybeSingle();

      if (sessErr || !sessionRow) {
        return jsonResponse({ error: "Session not found" }, 404);
      }
      const session = sessionRow as SessionRow;
      if (session.stage === "completed") {
        return jsonResponse({ error: "Session already finished." }, 400);
      }

      return await flagAndAdvanceToNextQuestion({
        service,
        userId,
        session,
        rawNote: note,
        reason: flagReason,
        activeMode,
        profile: typedProfile,
      });
    }

    // ------------------------------------------------------------------------
    // Action 3c: ask_tutor ("Ask Tutor" collapsible learning drawer — zero marks,
    // conceptual explanations & parallel worked examples, persisted for class insights)
    // ------------------------------------------------------------------------
    if (action === "ask_tutor") {
      const MAX_ASK_TUTOR_PER_STEM = 5;
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      const rawQuestion = typeof body.message === "string" ? body.message.trim() : "";
      const rawKind = typeof body.quick_prompt_kind === "string" ? body.quick_prompt_kind.trim() : "custom";
      const quickPromptKind: "custom" | "explain_concept" | "similar_example" | "how_to_start" =
        rawKind === "explain_concept" || rawKind === "similar_example" || rawKind === "how_to_start"
          ? rawKind
          : "custom";

      if (!sessionId) {
        return jsonResponse({ error: "session_id is required" }, 400);
      }
      if (!rawQuestion) {
        return jsonResponse({ error: "Please enter a question for your tutor." }, 400);
      }
      if (rawQuestion.length > 800) {
        return jsonResponse({ error: "Tutor question exceeds 800 character limit." }, 400);
      }

      if (typedProfile.is_locked) {
        return jsonResponse(
          {
            error: "Your account is locked pending teacher review.",
            code: "ACCOUNT_LOCKED",
            profile: typedProfile,
          },
          403,
        );
      }
      if (typedProfile.cooldown_until && Date.parse(typedProfile.cooldown_until) > nowMs) {
        const remainingSec = Math.max(
          1,
          Math.ceil((Date.parse(typedProfile.cooldown_until) - nowMs) / 1000),
        );
        return jsonResponse(
          {
            error: `Cooldown active. Please wait ${remainingSec}s before asking your tutor.`,
            code: "COOLDOWN_ACTIVE",
            cooldown_until: typedProfile.cooldown_until,
            remaining_seconds: remainingSec,
            profile: typedProfile,
          },
          429,
        );
      }

      const { data: sessionRow, error: sessErr } = await service
        .from("sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("user_id", userId)
        .maybeSingle();

      if (sessErr || !sessionRow) {
        return jsonResponse({ error: "Session not found" }, 404);
      }
      const session = sessionRow as SessionRow;
      if (!session.current_stem_id) {
        return jsonResponse({ error: "Start a question first before opening Ask Tutor." }, 400);
      }

      const [stemRes, partsRes, recentTutorRes, topicsList] = await Promise.all([
        service
          .from("question_stems")
          .select("id, paper, source_ref, prompt_text")
          .eq("id", session.current_stem_id)
          .single(),
        service
          .from("question_parts")
          .select("id, part_label, part_order, topic_id, difficulty, marks")
          .eq("stem_id", session.current_stem_id)
          .order("part_order", { ascending: true }),
        service
          .from("tutor_questions")
          .select("id, student_question, tutor_reply, verdict, quick_prompt_kind, created_at")
          .eq("session_id", session.id)
          .eq("stem_id", session.current_stem_id)
          .order("created_at", { ascending: true }),
        loadActiveTopicsForPaper(service, session.paper),
      ]);

      if (stemRes.error || !stemRes.data) {
        return jsonResponse({ error: "Question context unavailable." }, 500);
      }

      const parts = (partsRes.data || []) as {
        id: string;
        part_label: string;
        part_order: number;
        topic_id: string;
        difficulty: number;
        marks: number;
      }[];
      const currentPart = parts.find((p) => p.id === session.current_part_id) ?? parts[0];
      const activeTopicId = currentPart?.topic_id ?? null;
      const topicName =
        topicsList.find((t) => t.id === activeTopicId)?.name ||
        activeTopicId ||
        `CAIE 9709 ${session.paper}`;

      const existingRows = (recentTutorRes.data || []) as {
        id: string;
        student_question: string;
        tutor_reply: string;
        verdict: string;
        quick_prompt_kind: string;
        created_at: string;
      }[];
      const answeredExchanges = existingRows.filter((r) => r.verdict === "answered");
      if (answeredExchanges.length >= MAX_ASK_TUTOR_PER_STEM) {
        return jsonResponse(
          {
            error: `You've used all ${MAX_ASK_TUTOR_PER_STEM} Ask Tutor turns on this question. Try writing your first step in the main box on the left, or click Show Mark Scheme & Explanation.`,
            code: "TUTOR_QUESTION_LIMIT",
            remaining: 0,
          },
          429,
        );
      }

      // Fetch secrets ONLY for post-hoc leak detection (never sent to DeepSeek!) + learner context
      const [secretsRes, topErrRes, mastRes] = await Promise.all([
        parts.length > 0
          ? service
              .from("question_part_secrets")
              .select("final_answer, forbidden_tokens")
              .in("part_id", parts.map((p) => p.id))
          : Promise.resolve({ data: [] }),
        activeTopicId
          ? service
              .from("learner_error_stats")
              .select("error_type, occurrences")
              .eq("user_id", userId)
              .eq("topic_id", activeTopicId)
              .gt("occurrences", 0)
              .order("occurrences", { ascending: false })
              .limit(2)
          : Promise.resolve({ data: [] }),
        activeTopicId
          ? service
              .from("mastery")
              .select("weak_subskills")
              .eq("user_id", userId)
              .eq("topic_id", activeTopicId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      const leakSecrets = ((secretsRes.data || []) as {
        final_answer: string;
        forbidden_tokens: string[];
      }[]).map((s) => ({
        final_answer: String(s.final_answer || ""),
        forbidden_tokens: Array.isArray(s.forbidden_tokens) ? s.forbidden_tokens : [],
      }));
      const recurringErrors = ((topErrRes.data || []) as { error_type: string }[]).map(
        (r) => r.error_type,
      );
      const weakSubskills: string[] = Array.isArray(mastRes?.data?.weak_subskills)
        ? mastRes.data.weak_subskills.filter((s: unknown): s is string => typeof s === "string")
        : [];

      // Relaxed deterministic check: allow basic math questions; only catch obvious jailbreak/off-topic trolls
      let preMisuse: "manipulation" | "off_topic" | null = null;
      if (quickPromptKind === "custom") {
        const det = detectObviousMisuse(rawQuestion);
        if (det === "manipulation" || det === "off_topic") {
          preMisuse = det;
        }
      }

      let tutorVerdict: "answered" | "off_topic" | "manipulation" | "low_effort" = "answered";
      let tutorReply = "";
      let leakDetected = false;
      let promptTokens = 0;
      let completionTokens = 0;
      let costMicroRmb = 0;

      if (preMisuse) {
        tutorVerdict = preMisuse;
      } else if (activeMode === "deepseek") {
        try {
          const dsTutor = await askTutorWithDeepSeek({
            service,
            apiKey: deepseekApiKey,
            userId,
            sessionId: session.id,
            paper: session.paper,
            topicName,
            sourceRef: stemRes.data.source_ref,
            stemPrompt: stemRes.data.prompt_text || "",
            quickPromptKind,
            studentQuestion: rawQuestion,
            recentTutorExchanges: answeredExchanges.map((r) => ({
              student_question: r.student_question,
              tutor_reply: r.tutor_reply,
            })),
            weakSubskills,
            recurringErrors,
            leakSecrets,
          });
          tutorVerdict = dsTutor.verdict;
          tutorReply = dsTutor.reply_markdown;
          leakDetected = dsTutor.leak_detected;
          promptTokens = dsTutor.prompt_tokens;
          completionTokens = dsTutor.completion_tokens;
          costMicroRmb = dsTutor.cost_micro_rmb;
        } catch (err) {
          if (err instanceof BudgetCapError) {
            return jsonResponse(
              { error: err.message, code: "BUDGET_CAP_REACHED" },
              503,
            );
          }
          throw err;
        }
      } else {
        tutorReply = `**${topicName} — Concept & Parallel Example:** Focus on identifying the standard CAIE 9709 rule first, write down the substitution or formula cleanly, and work step by step. Now try applying that setup to your question on the left!`;
      }

      // If flagged misuse inside Ask Tutor, apply the same soft warning ladder (0s on 1st & 2nd)
      if (tutorVerdict !== "answered") {
        const penalty = computePenalty(
          tutorVerdict,
          typedProfile.strike_count,
          typedProfile.last_strike_at,
          nowMs,
        );

        const [profUpdRes, logRes] = await Promise.all([
          service
            .from("profiles")
            .update({
              strike_count: penalty.new_strike_count,
              last_strike_at: new Date(nowMs).toISOString(),
              cooldown_until: penalty.cooldown_until,
              is_locked: penalty.is_locked,
            })
            .eq("id", userId),
          service
            .from("tutor_questions")
            .insert({
              user_id: userId,
              session_id: session.id,
              stem_id: session.current_stem_id,
              paper: session.paper,
              topic_id: activeTopicId,
              quick_prompt_kind: quickPromptKind,
              student_question: rawQuestion,
              tutor_reply: penalty.canned_reply,
              verdict: tutorVerdict,
              is_flagged: true,
              leak_detected: false,
              prompt_tokens: promptTokens,
              completion_tokens: completionTokens,
              cost_micro_rmb: costMicroRmb,
            })
            .select("*")
            .single(),
        ]);
        if (profUpdRes.error) {
          return jsonResponse({ error: `Failed to record warning: ${profUpdRes.error.message}` }, 500);
        }

        const updatedProfile = {
          ...typedProfile,
          strike_count: penalty.new_strike_count,
          last_strike_at: new Date(nowMs).toISOString(),
          cooldown_until: penalty.cooldown_until,
          is_locked: penalty.is_locked,
        };
        return jsonResponse({
          entry: logRes.data,
          penalty,
          profile: updatedProfile,
          remaining: Math.max(0, MAX_ASK_TUTOR_PER_STEM - answeredExchanges.length),
        });
      }

      const { data: savedRow, error: saveErr } = await service
        .from("tutor_questions")
        .insert({
          user_id: userId,
          session_id: session.id,
          stem_id: session.current_stem_id,
          paper: session.paper,
          topic_id: activeTopicId,
          quick_prompt_kind: quickPromptKind,
          student_question: rawQuestion,
          tutor_reply: tutorReply,
          verdict: "answered",
          is_flagged: false,
          leak_detected: leakDetected,
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          cost_micro_rmb: costMicroRmb,
        })
        .select("*")
        .single();

      if (saveErr) {
        return jsonResponse({ error: `Failed to save tutor reply: ${saveErr.message}` }, 500);
      }

      return jsonResponse({
        entry: savedRow,
        remaining: Math.max(0, MAX_ASK_TUTOR_PER_STEM - (answeredExchanges.length + 1)),
        profile: typedProfile,
      });
    }

    // ------------------------------------------------------------------------
    // Action 3d: update_student_marks (Student self-marks a submitted answer;
    // preserves AI marks alongside student's master copy & flags rapid high scores)
    // ------------------------------------------------------------------------
    if (action === "update_student_marks") {
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      const turnId = typeof body.turn_id === "string" ? body.turn_id.trim() : "";
      const rawStudentMarks = Number(body.student_awarded_marks);
      const rawNote = typeof body.student_note === "string" ? body.student_note.trim().slice(0, 300) : "";

      if (!sessionId || !turnId || !Number.isFinite(rawStudentMarks)) {
        return jsonResponse({ error: "session_id, turn_id, and student_awarded_marks are required" }, 400);
      }

      const [sessRes, turnRes] = await Promise.all([
        service
          .from("sessions")
          .select("*")
          .eq("id", sessionId)
          .eq("user_id", userId)
          .maybeSingle(),
        service
          .from("turns")
          .select("*")
          .eq("id", turnId)
          .eq("session_id", sessionId)
          .eq("user_id", userId)
          .maybeSingle(),
      ]);

      if (sessRes.error || !sessRes.data) {
        return jsonResponse({ error: "Session not found" }, 404);
      }
      if (turnRes.error || !turnRes.data) {
        return jsonResponse({ error: "Turn not found" }, 404);
      }

      const session = sessRes.data as SessionRow;
      // deno-lint-ignore no-explicit-any
      const turn = turnRes.data as any;

      const isGradedAttempt =
        (turn.verdict === "correct" || turn.verdict === "partial" || turn.verdict === "incorrect") &&
        String(turn.student_message || "") !== "[Requested mark scheme & explanation]";

      if (!isGradedAttempt) {
        // Also allow editing on a reveal_solution turn ONLY if the student already submitted >=1 real attempt on this stem
        const { count: priorAttempts } = await service
          .from("turns")
          .select("id", { count: "exact", head: true })
          .eq("session_id", sessionId)
          .eq("stem_id", turn.stem_id)
          .in("verdict", ["correct", "partial", "incorrect"])
          .neq("student_message", "[Requested mark scheme & explanation]");
        if (!priorAttempts || priorAttempts < 1) {
          return jsonResponse(
            { error: "Submit your working first before editing your mark scheme." },
            400,
          );
        }
      }

      const maxMarks = Math.max(1, Number(turn.max_marks ?? 1));
      const clampedStudentMarks = Math.min(maxMarks, Math.max(0, Math.round(rawStudentMarks)));

      // Preserve the AI baseline on the very first edit (never overwrite it on re-edits)
      const aiMarks = turn.ai_awarded_marks != null
        ? Number(turn.ai_awarded_marks)
        : Number(turn.awarded_marks ?? 0);
      const aiBreakdown = Array.isArray(turn.ai_marks_breakdown)
        ? turn.ai_marks_breakdown
        : Array.isArray(turn.marks_breakdown)
        ? turn.marks_breakdown
        : [];

      const incomingBreakdown = Array.isArray(body.student_marks_breakdown)
        ? body.student_marks_breakdown
            // deno-lint-ignore no-explicit-any
            .filter((b: any) => b && typeof b.code === "string")
            // deno-lint-ignore no-explicit-any
            .map((b: any) => ({
              code: String(b.code).slice(0, 32),
              earned: Boolean(b.earned),
              reason: typeof b.reason === "string" ? b.reason.slice(0, 200) : "",
            }))
        : aiBreakdown;

      const previousMasterMarks = turn.student_awarded_marks != null
        ? Number(turn.student_awarded_marks)
        : Number(turn.awarded_marks ?? 0);

      // Compute exact elapsed_seconds for 1-mark ≈ 1-minute pacing check
      let elapsedSec: number | null = turn.elapsed_seconds != null ? Number(turn.elapsed_seconds) : null;
      if (elapsedSec === null && turn.stem_id) {
        const { data: firstStemTurn } = await service
          .from("turns")
          .select("created_at")
          .eq("session_id", sessionId)
          .eq("stem_id", turn.stem_id)
          .order("turn_index", { ascending: true })
          .limit(1)
          .maybeSingle();
        if (firstStemTurn?.created_at && turn.created_at) {
          const diff = Math.round((Date.parse(turn.created_at) - Date.parse(firstStemTurn.created_at)) / 1000);
          if (Number.isFinite(diff) && diff >= 0) elapsedSec = diff;
        }
      }

      const expectedSec = maxMarks * 60; // 1 mark ≈ 1 minute of work
      const highScoreRatio = clampedStudentMarks / maxMarks;
      // Flag a stem as rapid high score when student claims >= 75% marks in < 45% of expected 1-min/mark time (min 20s)
      const rapidThresholdSec = Math.max(20, Math.round(expectedSec * 0.45));
      const isRapidHighScore = Boolean(
        highScoreRatio >= 0.75 &&
          elapsedSec !== null &&
          elapsedSec < rapidThresholdSec,
      );

      // Check how many distinct stems in the past 60 minutes were rapid high scores (multiple quick high scores -> teacher flag)
      let rapidStreakFlagged = false;
      if (isRapidHighScore) {
        const oneHourAgoIso = new Date(nowMs - 60 * 60 * 1000).toISOString();
        const { data: recentRapid } = await service
          .from("mark_adjustments")
          .select("stem_id")
          .eq("user_id", userId)
          .eq("is_rapid_high_score", true)
          .gte("created_at", oneHourAgoIso);
        const rapidStems = new Set<string>(
          ((recentRapid || []) as { stem_id: string }[]).map((r) => r.stem_id),
        );
        if (turn.stem_id) rapidStems.add(turn.stem_id);
        rapidStreakFlagged = rapidStems.size >= 2;
      }

      const partRes = turn.part_id
        ? await service
            .from("question_parts")
            .select("topic_id, difficulty")
            .eq("id", turn.part_id)
            .maybeSingle()
        : { data: null };
      const topicId: string | null = partRes?.data?.topic_id ?? null;
      const difficulty = partRes?.data?.difficulty ? Number(partRes.data.difficulty) : 3;

      const editedAtIso = new Date(nowMs).toISOString();
      const [updTurnRes, adjRes, masteryAdj] = await Promise.all([
        service
          .from("turns")
          .update({
            ai_awarded_marks: aiMarks,
            ai_marks_breakdown: aiBreakdown,
            student_awarded_marks: clampedStudentMarks,
            student_marks_breakdown: incomingBreakdown,
            awarded_marks: clampedStudentMarks, // Student's mark scheme is the master copy
            marks_breakdown: incomingBreakdown,
            student_mark_note: rawNote,
            student_edited_at: editedAtIso,
            elapsed_seconds: elapsedSec,
          })
          .eq("id", turnId)
          .select("*")
          .single(),
        service.from("mark_adjustments").insert({
          user_id: userId,
          session_id: sessionId,
          turn_id: turnId,
          stem_id: turn.stem_id,
          topic_id: topicId,
          paper: session.paper,
          ai_marks: aiMarks,
          student_marks: clampedStudentMarks,
          max_marks: maxMarks,
          delta_marks: clampedStudentMarks - aiMarks,
          elapsed_seconds: elapsedSec,
          expected_seconds: expectedSec,
          is_rapid_high_score: isRapidHighScore,
          rapid_streak_flagged: rapidStreakFlagged,
          student_note: rawNote,
        }),
        topicId
          ? applyStudentMarkAdjustment(service, {
              userId,
              topicId,
              previousMarks: previousMasterMarks,
              newMarks: clampedStudentMarks,
              maxMarks,
              difficulty,
            })
          : Promise.resolve(null),
      ]);

      if (updTurnRes.error) {
        return jsonResponse({ error: `Failed to save edited marks: ${updTurnRes.error.message}` }, 500);
      }
      if (adjRes.error) {
        console.error("Failed to insert mark_adjustments:", adjRes.error.message);
      }

      return jsonResponse({
        ok: true,
        turn: updTurnRes.data,
        ai_marks: aiMarks,
        student_marks: clampedStudentMarks,
        max_marks: maxMarks,
        mastery_adjustment: masteryAdj,
      });
    }

    // ------------------------------------------------------------------------
    // Action 4: next_question (Intelligent mastery/error-driven question routing
    // + student topic preference & occasional difficulty calibration)
    // ------------------------------------------------------------------------
    if (action === "next_question") {
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      const rawPref = typeof body.topic_preference === "string" ? body.topic_preference.trim() : "system";
      const topicPreference: "system" | "same_topic" = rawPref === "same_topic" ? "same_topic" : "system";
      const rawDiffFb = typeof body.difficulty_feedback === "string" ? body.difficulty_feedback.trim() : "";
      const difficultyFeedback: "too_easy" | "just_right" | "too_hard" | null =
        rawDiffFb === "too_easy" || rawDiffFb === "just_right" || rawDiffFb === "too_hard"
          ? rawDiffFb
          : null;
      if (!sessionId) {
        return jsonResponse({ error: "session_id is required" }, 400);
      }

      const { data: sessionRow, error: sessErr } = await service
        .from("sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("user_id", userId)
        .maybeSingle();

      if (sessErr || !sessionRow) {
        return jsonResponse({ error: "Session not found" }, 404);
      }
      const session = sessionRow as SessionRow;
      if (session.stage === "completed") {
        return jsonResponse({ error: "Session already finished. Start a new session instead." }, 400);
      }

      // Fetch session turns, previous stem/part metadata, mastery, errors, reserved blocks, seen stems, and cached bank in ONE parallel batch
      const [
        sessTurnsRes,
        prevPartRes,
        prevStemRes,
        topicsList,
        masteryRes,
        errStatsRes,
        recentSessRes,
        reservedRes,
        openFlagsRes,
        seenRes,
        loadedBank,
      ] = await Promise.all([
        service
          .from("turns")
          .select("turn_index, stem_id, part_id, stage_after, hint_level_given, verdict, awarded_marks, max_marks, error_type")
          .eq("session_id", session.id)
          .order("turn_index", { ascending: true }),
        session.current_part_id
          ? service
              .from("question_parts")
              .select("difficulty, topic_id")
              .eq("id", session.current_part_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        session.current_stem_id
          ? service
              .from("question_stems")
              .select("source_ref")
              .eq("id", session.current_stem_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        loadActiveTopicsForPaper(service, session.paper),
        service
          .from("mastery")
          .select("topic_id, score, self_rating, unaided_correct, total_attempts, total_hints, transfer_success, transfer_attempts, supervised_score, supervised_evidence_count, supervised_last_assessed, unsupervised_score, unsupervised_evidence_count, unsupervised_last_assessed, target_difficulty, weak_subskills")
          .eq("user_id", userId),
        service
          .from("learner_error_stats")
          .select("topic_id, error_type, occurrences")
          .eq("user_id", userId)
          .gt("occurrences", 0)
          .order("occurrences", { ascending: false }),
        service
          .from("sessions")
          .select("current_stem_id")
          .eq("user_id", userId)
          .eq("paper", session.paper)
          .order("started_at", { ascending: false })
          .limit(20),
        service.from("reserved_test_stems").select("stem_id"),
        service.from("question_flags").select("stem_id").eq("status", "open"),
        service.from("student_seen_stems").select("stem_id").eq("user_id", userId),
        loadActivePaperStemsWithFirstParts(service, session.paper),
      ]);

      const sessTurns = sessTurnsRes.data || [];
      const seenStems = new Set<string>();
      let maxTurnIdx = 0;
      let hintsOnLastStem = 0;
      let taughtOnLastStem = false;
      const lastStemPartMarks = new Map<string, { earned: number; max: number }>();
      const lastStemErrors = new Set<string>();

      for (const t of sessTurns) {
        if (t.stem_id) seenStems.add(t.stem_id);
        if (t.turn_index > maxTurnIdx) maxTurnIdx = t.turn_index;
        if (t.stem_id && t.stem_id === session.current_stem_id) {
          if ((t.hint_level_given ?? 0) > 0) hintsOnLastStem += 1;
          if (t.stage_after === "teach") taughtOnLastStem = true;
          if (t.error_type) lastStemErrors.add(t.error_type);
          if (t.part_id && t.verdict !== "system" && t.verdict !== "clarification") {
            const prev = lastStemPartMarks.get(t.part_id) ?? { earned: 0, max: t.max_marks ?? 0 };
            prev.earned = Math.max(prev.earned, t.awarded_marks ?? 0);
            prev.max = Math.max(prev.max, t.max_marks ?? 0);
            lastStemPartMarks.set(t.part_id, prev);
          }
        }
      }

      let lastStemMarksEarned = 0;
      let lastStemMarksMax = 0;
      for (const m of lastStemPartMarks.values()) {
        lastStemMarksEarned += m.earned;
        lastStemMarksMax += m.max;
      }

      const prevDifficulty = prevPartRes?.data?.difficulty ? Number(prevPartRes.data.difficulty) : 3;
      const prevTopicId = prevPartRes?.data?.topic_id ?? "";
      const prevSourceRef = prevStemRes?.data?.source_ref ?? session.current_stem_id ?? "";

      const stemPerf: "unaided" | "hinted" | "taught" = taughtOnLastStem
        ? "taught"
        : hintsOnLastStem > 0
        ? "hinted"
        : "unaided";

      const baseTargetDifficulty = computeTargetDifficulty(prevDifficulty, stemPerf);
      const targetDifficulty = difficultyFeedback === "too_hard"
        ? Math.max(1, baseTargetDifficulty - 1)
        : difficultyFeedback === "too_easy"
        ? Math.min(5, baseTargetDifficulty + 1)
        : baseTargetDifficulty;

      const topicNameById = new Map<string, string>();
      for (const t of topicsList) topicNameById.set(t.id, t.name);

      const masteryByTopic = new Map<string, MasteryRowLite>();
      for (const m of (masteryRes.data || []) as MasteryRowLite[]) masteryByTopic.set(m.topic_id, m);

      const masteryProfile = topicsList.map((t: { id: string; name: string }) => {
        const m = masteryByTopic.get(t.id);
        const sup = m?.supervised_score != null ? Number(m.supervised_score) : null;
        const unsup = m?.unsupervised_score != null ? Number(m.unsupervised_score) : null;
        const gap = sup !== null && unsup !== null ? Math.round((unsup - sup) * 100) / 100 : null;
        return {
          topic_id: t.id,
          topic_name: t.name,
          supervised_score: sup,
          supervised_evidence_count: Number(m?.supervised_evidence_count ?? 0),
          unsupervised_score: unsup,
          unsupervised_evidence_count: Number(m?.unsupervised_evidence_count ?? 0),
          gap,
          target_difficulty: m?.target_difficulty != null ? Number(m.target_difficulty) : null,
          weak_subskills: Array.isArray(m?.weak_subskills) ? m!.weak_subskills : [],
          score_0_10: m ? Number(m.score) : 5.0,
          unaided_correct: Number(m?.unaided_correct ?? 0),
          total_attempts: Number(m?.total_attempts ?? 0),
        };
      });

      const topErrorsByTopic: Record<string, string[]> = {};
      for (const e of errStatsRes.data || []) {
        if (!topicNameById.has(e.topic_id)) continue;
        const arr = topErrorsByTopic[e.topic_id] ?? [];
        if (arr.length < 2) {
          arr.push(`${e.error_type} (${e.occurrences}x)`);
          topErrorsByTopic[e.topic_id] = arr;
        }
      }

      const blockedIds = new Set<string>([
        ...((reservedRes.data || []).map((r: { stem_id: string }) => r.stem_id)),
        ...((openFlagsRes.data || []).map((r: { stem_id: string }) => r.stem_id)),
      ]);
      const profileSeenIds = new Set<string>(
        (seenRes.data || []).map((r: { stem_id: string }) => r.stem_id),
      );
      const recentUsedStems = new Set<string>([
        ...profileSeenIds,
        ...((recentSessRes.data || []).map((s: { current_stem_id: string | null }) => s.current_stem_id).filter(Boolean) as string[]),
      ]);

      const allStems = loadedBank.stems;
      const firstPartByStem = loadedBank.firstPartByStem;

      // Compute chronological sequence of distinct stems in this session to enforce MAX 2 consecutive questions per topic
      const sessionStemSeq: string[] = [];
      for (const t of sessTurns) {
        if (t.stem_id && sessionStemSeq[sessionStemSeq.length - 1] !== t.stem_id) {
          sessionStemSeq.push(t.stem_id);
        }
      }
      if (session.current_stem_id && sessionStemSeq[sessionStemSeq.length - 1] !== session.current_stem_id) {
        sessionStemSeq.push(session.current_stem_id);
      }

      const sessionTopicSeq = sessionStemSeq
        .map((sid) => firstPartByStem.get(sid)?.topic_id || (sid === session.current_stem_id ? prevTopicId : ""))
        .filter(Boolean);

      // If this session only has 1 stem so far, check the immediately preceding session's last stem too
      if (sessionTopicSeq.length === 1 && prevTopicId) {
        const prevOtherSessStem = (recentSessRes.data || [])
          .map((s: { current_stem_id: string | null }) => s.current_stem_id)
          .find((sid: string | null) => Boolean(sid) && sid !== session.current_stem_id);
        const prevOtherTopic = prevOtherSessStem ? firstPartByStem.get(prevOtherSessStem)?.topic_id : "";
        if (prevOtherTopic) {
          sessionTopicSeq.unshift(prevOtherTopic);
        }
      }

      let consecutiveSameTopicCount = 0;
      if (prevTopicId) {
        for (let i = sessionTopicSeq.length - 1; i >= 0; i--) {
          if (sessionTopicSeq[i] === prevTopicId) consecutiveSameTopicCount += 1;
          else break;
        }
      }
      const mustSwitchTopic = Boolean(prevTopicId && consecutiveSameTopicCount >= 2);

      // Count how many stems per topic were already worked in this session (for broad-evidence routing)
      const sessionTopicCounts = new Map<string, number>();
      for (const tid of sessionTopicSeq) {
        sessionTopicCounts.set(tid, (sessionTopicCounts.get(tid) ?? 0) + 1);
      }

      // Hard-exclude reserved upcoming-test stems, open-flagged stems, and current stem; flag seen stems
      const rawCandidates: (CandidateStemSummary & { exam_year: number; topic_priority: number })[] = allStems
        .filter((s) => firstPartByStem.has(s.id) && s.id !== session.current_stem_id && !blockedIds.has(s.id))
        .map((s) => {
          const fp = firstPartByStem.get(s.id)!;
          const m = masteryByTopic.get(fp.topic_id);
          const attempts = Number(m?.total_attempts ?? 0);
          const sessCnt = sessionTopicCounts.get(fp.topic_id) ?? 0;
          // Breadth-first boost: under-sampled topics get strong priority over repeating already-tested topics
          const breadthBonus = attempts === 0 ? 1.8 : attempts <= 2 ? 0.9 : 0;
          const repeatPenalty = sessCnt * 1.4;
          return {
            stem_id: s.id,
            source_ref: s.source_ref,
            topic_id: fp.topic_id,
            topic_name: topicNameById.get(fp.topic_id) ?? fp.topic_id,
            difficulty: fp.difficulty,
            total_marks: s.total_marks,
            seen_recently: seenStems.has(s.id) || recentUsedStems.has(s.id),
            is_easy_win_candidate: fp.difficulty <= 2,
            matches_weak_subskill: matchesWeakSubskills(s.prompt_text, m?.weak_subskills),
            exam_year: s.exam_year ?? 0,
            topic_priority: computeTopicPriority(m) + breadthBonus - repeatPenalty,
          };
        });

      // Enforce hard 2-in-a-row cap: remove prevTopicId completely when consecutiveSameTopicCount >= 2
      const nonStreakCandidates = mustSwitchTopic
        ? rawCandidates.filter((c) => c.topic_id !== prevTopicId)
        : rawCandidates;
      const allCandidates = nonStreakCandidates.length > 0 ? nonStreakCandidates : rawCandidates;

      const modernPref = (a: { exam_year: number }, b: { exam_year: number }) => {
        const am = a.exam_year >= 2020 ? 1 : 0;
        const bm = b.exam_year >= 2020 ? 1 : 0;
        if (am !== bm) return bm - am;
        return b.exam_year - a.exam_year;
      };

      // Build a breadth-first balanced shortlist of up to 10 real unseen DB candidates:
      //  - Up to 2 EASY-WIN candidates (Band 1-2 on different/under-sampled topics)
      //  - At most 2 same-topic candidates ONLY when consecutiveSameTopicCount < 2
      //  - Up to 6-8 broad other-topic candidates covering diverse syllabus topics (max 1-2 per topic)
      const easyWinPool = allCandidates
        .filter((c) => !c.seen_recently && c.difficulty <= 2)
        .sort((a, b) => {
          const aPriDiff = Math.abs(b.topic_priority - a.topic_priority);
          if (aPriDiff > 0.3) return b.topic_priority - a.topic_priority;
          return modernPref(a, b);
        });

      const confidentEasyWinPool = allCandidates
        .filter((c) => !c.seen_recently && c.difficulty <= 2 && c.topic_id !== prevTopicId)
        .sort((a, b) => {
          const aSess = sessionTopicCounts.get(a.topic_id) ?? 0;
          const bSess = sessionTopicCounts.get(b.topic_id) ?? 0;
          if (aSess !== bSess) return aSess - bSess;
          return modernPref(a, b);
        });

      const sameTopicPool = mustSwitchTopic
        ? []
        : allCandidates
            .filter((c) => c.topic_id === prevTopicId)
            .sort((a, b) => {
              if (a.seen_recently !== b.seen_recently) return a.seen_recently ? 1 : -1;
              const dDiff = Math.abs(a.difficulty - targetDifficulty) - Math.abs(b.difficulty - targetDifficulty);
              if (dDiff !== 0) return dDiff;
              if (a.matches_weak_subskill !== b.matches_weak_subskill) return a.matches_weak_subskill ? -1 : 1;
              return modernPref(a, b);
            });

      const gapTopicPool = allCandidates
        .filter((c) => c.topic_id !== prevTopicId)
        .sort((a, b) => {
          if (a.seen_recently !== b.seen_recently) return a.seen_recently ? 1 : -1;
          if (Math.abs(b.topic_priority - a.topic_priority) > 0.25) return b.topic_priority - a.topic_priority;
          const aTarget = computeTargetDifficultyForTopic(masteryByTopic.get(a.topic_id), false);
          const bTarget = computeTargetDifficultyForTopic(masteryByTopic.get(b.topic_id), false);
          const dDiff = Math.abs(a.difficulty - aTarget) - Math.abs(b.difficulty - bTarget);
          if (dDiff !== 0) return dDiff;
          if (a.matches_weak_subskill !== b.matches_weak_subskill) return a.matches_weak_subskill ? -1 : 1;
          return modernPref(a, b);
        });

      const shortlist: CandidateStemSummary[] = [];
      const pickedIds = new Set<string>();
      const pushCandidate = (c: (typeof allCandidates)[number] | undefined) => {
        if (!c || pickedIds.has(c.stem_id)) return;
        pickedIds.add(c.stem_id);
        shortlist.push({
          stem_id: c.stem_id,
          source_ref: c.source_ref,
          topic_id: c.topic_id,
          topic_name: c.topic_name,
          difficulty: c.difficulty,
          total_marks: c.total_marks,
          seen_recently: c.seen_recently,
          is_easy_win_candidate: c.is_easy_win_candidate,
          matches_weak_subskill: c.matches_weak_subskill,
        });
      };

      // Guarantee 2 easy-win candidates in the shortlist
      pushCandidate(easyWinPool[0]);
      pushCandidate(confidentEasyWinPool[0]);
      for (const c of sameTopicPool.slice(0, 2)) pushCandidate(c);

      // Spread across distinct topics first (1 per topic on pass 1, then up to 2 per topic on pass 2)
      const otherTopicCounts = new Map<string, number>();
      for (const c of gapTopicPool) {
        if (shortlist.length >= 10) break;
        const cnt = otherTopicCounts.get(c.topic_id) ?? 0;
        if (cnt >= 1) continue;
        pushCandidate(c);
        otherTopicCounts.set(c.topic_id, cnt + 1);
      }
      for (const c of gapTopicPool) {
        if (shortlist.length >= 10) break;
        const cnt = otherTopicCounts.get(c.topic_id) ?? 0;
        if (cnt >= 2) continue;
        pushCandidate(c);
        otherTopicCounts.set(c.topic_id, cnt + 1);
      }
      for (const c of allCandidates) {
        if (shortlist.length >= 10) break;
        pushCandidate(c);
      }

      const struggled =
        difficultyFeedback === "too_hard" ||
        stemPerf === "taught" ||
        (lastStemMarksMax > 0 && lastStemMarksEarned / lastStemMarksMax < 0.5);
      const wantsHarder = difficultyFeedback === "too_easy";

      let chosenStem: ActiveStemInfo | null = null;
      let chosenPart: PartInfo | null = null;
      let chosenStrategy: "easy_win" | "retry_similar" | "transfer_harder" | "switch_weak_topic" =
        topicPreference === "same_topic"
          ? (wantsHarder ? "transfer_harder" : struggled ? "easy_win" : "retry_similar")
          : mustSwitchTopic
          ? (struggled ? "easy_win" : "switch_weak_topic")
          : struggled
          ? "easy_win"
          : wantsHarder || stemPerf === "unaided"
          ? "transfer_harder"
          : "switch_weak_topic";
      let reasonForStudent = "";

      // If student explicitly chose "Stick with Same Topic" (or session is topic_drill and system mode), pick on that topic!
      const effectiveTopicDrillId =
        topicPreference === "same_topic"
          ? prevTopicId
          : session.study_mode === "topic_drill" && session.focus_topic_id
          ? session.focus_topic_id
          : null;

      if (effectiveTopicDrillId) {
        const explicitSamePool = rawCandidates
          .filter((c) => c.topic_id === effectiveTopicDrillId)
          .sort((a, b) => {
            if (a.seen_recently !== b.seen_recently) return a.seen_recently ? 1 : -1;
            const dDiff = Math.abs(a.difficulty - targetDifficulty) - Math.abs(b.difficulty - targetDifficulty);
            if (dDiff !== 0) return dDiff;
            if (a.matches_weak_subskill !== b.matches_weak_subskill) return a.matches_weak_subskill ? -1 : 1;
            return modernPref(a, b);
          });
        const pickedSame = explicitSamePool[0];
        if (pickedSame) {
          chosenStem = allStems.find((s) => s.id === pickedSame.stem_id) ?? null;
          chosenPart = firstPartByStem.get(pickedSame.stem_id) ?? null;
          const tName = topicNameById.get(effectiveTopicDrillId) ?? effectiveTopicDrillId;
          reasonForStudent = difficultyFeedback === "too_hard"
            ? `Staying on ${tName} with a gentler question to build confidence.`
            : difficultyFeedback === "too_easy"
            ? `Staying on ${tName} and stepping up the challenge.`
            : `Staying on ${tName} as you chose.`;
        }
      } else if (session.study_mode === "retry_missed") {
        const missedSet = await loadMissedStemIdsForStudent(service, userId, session.paper);
        const missedPool = rawCandidates
          .filter((c) => missedSet.has(c.stem_id) && !seenStems.has(c.stem_id))
          .sort((a, b) => Math.abs(a.difficulty - targetDifficulty) - Math.abs(b.difficulty - targetDifficulty));
        if (missedPool[0]) {
          chosenStem = allStems.find((s) => s.id === missedPool[0].stem_id) ?? null;
          chosenPart = firstPartByStem.get(missedPool[0].stem_id) ?? null;
          chosenStrategy = "retry_similar";
          reasonForStudent = "Revisiting another missed question so you can master the method cleanly.";
        }
      }

      if (!chosenStem && activeMode === "deepseek" && shortlist.length > 0) {
        try {
          const llmChoice = await chooseNextQuestionWithDeepSeek({
            service,
            apiKey: deepseekApiKey,
            userId,
            sessionId: session.id,
            paper: session.paper,
            tutorNote: [
              typedProfile.tutor_note || "",
              difficultyFeedback === "too_hard"
                ? "STUDENT DIFFICULTY FEEDBACK: Student rated the last question TOO HARD — strongly prefer a Band 1-2 easy-win question."
                : difficultyFeedback === "too_easy"
                ? "STUDENT DIFFICULTY FEEDBACK: Student rated the last question TOO EASY — step up to a Band 4-5 challenging question."
                : "",
            ].filter(Boolean).join(" "),
            lastStemSummary: {
              source_ref: prevSourceRef,
              topic_id: prevTopicId,
              difficulty: prevDifficulty,
              performance: stemPerf,
              marks_earned: lastStemMarksEarned,
              marks_max: lastStemMarksMax,
              errors_seen: [...lastStemErrors],
              consecutive_same_topic_count: consecutiveSameTopicCount,
              must_switch_topic: mustSwitchTopic,
            },
            masteryProfile,
            topErrorsByTopic,
            candidates: shortlist,
          });

          if (llmChoice) {
            const matched = allStems.find((s) => s.id === llmChoice.chosen_stem_id);
            const matchedPart = firstPartByStem.get(llmChoice.chosen_stem_id);
            const violatesStreak = Boolean(mustSwitchTopic && matchedPart && matchedPart.topic_id === prevTopicId);
            if (matched && matchedPart && !violatesStreak) {
              chosenStem = matched;
              chosenPart = matchedPart;
              chosenStrategy = llmChoice.strategy;
              reasonForStudent = llmChoice.reason_for_student;
            }
          }
        } catch (err) {
          if (err instanceof BudgetCapError) {
            return jsonResponse({ error: err.message, code: "BUDGET_CAP_REACHED" }, 503);
          }
          // Fall back gracefully to deterministic selection if router call errors
        }
      }

      if (!chosenStem || !chosenPart) {
        const fallback = await pickNextStemForStudent(
          service,
          userId,
          session.paper,
          {
            excludeStemIds: seenStems,
            avoidTopicIds: mustSwitchTopic && prevTopicId ? new Set([prevTopicId]) : undefined,
            recentTopicCounts: sessionTopicCounts,
            targetDifficulty: struggled ? 1 : targetDifficulty,
            preferEasyWin: struggled,
          },
        );
        chosenStem = fallback.stem;
        chosenPart = fallback.firstPart;
        reasonForStudent = mustSwitchTopic
          ? "Switching to a fresh syllabus topic so we build broad coverage across Paper " + session.paper + "."
          : struggled
          ? "Let's build momentum with a clean, achievable question before stepping back up."
          : stemPerf === "unaided"
          ? "Strong unaided work — stepping up to check exam transfer."
          : "Moving to your next recommended topic to broaden your profile.";
      }

      const [, { data: chosenPartsData }] = await Promise.all([
        recordTutorSeenStem(service, userId, chosenStem.id),
        service
          .from("question_parts")
          .select("id, stem_id, part_label, part_order, topic_id, prompt_text, part_image_url, difficulty, marks")
          .eq("stem_id", chosenStem.id)
          .order("part_order", { ascending: true }),
      ]);

      const chosenStemParts = (chosenPartsData || []).length > 0
        ? chosenPartsData
        : [chosenPart];
      const chosenTotalMarks =
        chosenStemParts.reduce((sum: number, p: { marks?: number }) => sum + Number(p.marks || 0), 0) ||
        chosenStem.total_marks ||
        chosenPart.marks;

      const isTransfer = chosenStrategy === "retry_similar" || chosenStrategy === "transfer_harder";
      const chosenTopicName = topicNameById.get(chosenPart.topic_id) ?? "";

      const openingReply = buildPngOnlyOpeningReply({
        topicName: chosenTopicName || `${session.paper} Practice`,
        parts: chosenStemParts,
        reasonForStudent,
      });

      const modePrefix =
        session.study_mode === "topic_drill"
          ? "Topic"
          : session.study_mode === "retry_missed"
          ? "Retry Missed"
          : "Adaptive";
      const nextSessPatch: Record<string, unknown> = {
        title: `${modePrefix} · ${chosenTopicName || chosenStem.source_ref}`,
        stage: "attempt",
        is_transfer: isTransfer,
        selection_strategy: chosenStrategy,
        current_stem_id: chosenStem.id,
        current_part_id: chosenPart.id,
        hint_level: 0,
        attempts_on_part: 0,
        prior_part_context: [],
        state_summary: `Paper ${session.paper}, Stem ${chosenStem.source_ref} (strategy=${chosenStrategy}, difficulty ${chosenPart.difficulty}/5, ${chosenTotalMarks} marks).`,
      };
      if (!session.timer_running) {
        nextSessPatch.timer_running = true;
        nextSessPatch.timer_started_at = new Date(nowMs).toISOString();
      }

      const [upRes, openRes] = await Promise.all([
        service
          .from("sessions")
          .update(nextSessPatch)
          .eq("id", session.id)
          .select("*")
          .single(),
        service
          .from("turns")
          .insert({
            session_id: session.id,
            user_id: userId,
            turn_index: maxTurnIdx + 1,
            stem_id: chosenStem.id,
            part_id: chosenPart.id,
            stage_before: session.stage,
            stage_after: "attempt",
            student_message: "",
            tutor_reply: openingReply,
            verdict: "system",
            awarded_marks: 0,
            max_marks: chosenTotalMarks,
            marks_breakdown: [],
            hint_level_given: 0,
            is_flagged: false,
          })
          .select("*")
          .single(),
      ]);

      if (upRes.error) {
        return jsonResponse({ error: `Could not advance to next question: ${upRes.error.message}` }, 500);
      }
      if (openRes.error) {
        return jsonResponse({ error: `Could not record next question turn: ${openRes.error.message}` }, 500);
      }

      return jsonResponse({
        ok: true,
        mode: activeMode,
        session: upRes.data,
        turn: openRes.data,
        stem: chosenStem,
        parts: chosenStemParts,
        strategy: chosenStrategy,
        reason_for_student: reasonForStudent,
        target_difficulty: targetDifficulty,
        stem_performance: stemPerf,
      });
    }

    // ------------------------------------------------------------------------
    // Action 5: end_session (Finalize session and record mastery-backed summary)
    // ------------------------------------------------------------------------
    if (action === "end_session") {
      const sessionId = typeof body.session_id === "string" ? body.session_id.trim() : "";
      if (!sessionId) {
        return jsonResponse({ error: "session_id is required" }, 400);
      }

      const { data: sessionRow, error: sessErr } = await service
        .from("sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("user_id", userId)
        .maybeSingle();

      if (sessErr || !sessionRow) {
        return jsonResponse({ error: "Session not found" }, 404);
      }
      const session = sessionRow as SessionRow;

      const { data: allTurns } = await service
        .from("turns")
        .select("stem_id, part_id, verdict, stage_after, awarded_marks, max_marks, hint_level_given, error_type")
        .eq("session_id", session.id)
        .order("turn_index", { ascending: true });

      const stemsSeen = new Set<string>();
      const partIdsSeen = new Set<string>();
      const partBest = new Map<string, { earned: number; max: number; taught: boolean; hints: number }>();
      const errorCounts = new Map<string, number>();

      for (const t of allTurns || []) {
        if (t.stem_id) stemsSeen.add(t.stem_id);
        if (t.part_id) partIdsSeen.add(t.part_id);
        if (!t.part_id || t.verdict === "system" || t.verdict === "clarification") continue;
        const prev = partBest.get(t.part_id) ?? { earned: 0, max: t.max_marks ?? 0, taught: false, hints: 0 };
        prev.earned = Math.max(prev.earned, t.awarded_marks ?? 0);
        prev.max = Math.max(prev.max, t.max_marks ?? 0);
        if (t.stage_after === "teach") prev.taught = true;
        if ((t.hint_level_given ?? 0) > 0) prev.hints += 1;
        partBest.set(t.part_id, prev);
        if (t.error_type) {
          errorCounts.set(t.error_type, (errorCounts.get(t.error_type) ?? 0) + 1);
        }
      }

      let totalEarned = 0;
      let totalMax = 0;
      let unaidedSolved = 0;
      let taughtCount = 0;
      let totalHints = 0;
      for (const p of partBest.values()) {
        totalEarned += p.earned;
        totalMax += p.max;
        totalHints += p.hints;
        if (p.taught) taughtCount += 1;
        else if (p.earned >= p.max && p.max > 0 && p.hints === 0) unaidedSolved += 1;
      }

      // Fetch updated mastery for topics practiced in this session
      let masterySummaryLine = "";
      if (partIdsSeen.size > 0) {
        const { data: touchedParts } = await service
          .from("question_parts")
          .select("topic_id")
          .in("id", [...partIdsSeen]);
        const touchedTopics = [...new Set((touchedParts || []).map((p: { topic_id: string }) => p.topic_id))];
        if (touchedTopics.length > 0) {
          const [tRes, mRes] = await Promise.all([
            service.from("topics").select("id, name").in("id", touchedTopics),
            service.from("mastery").select("topic_id, score").eq("user_id", userId).in("topic_id", touchedTopics),
          ]);
          const tMap = new Map<string, string>((tRes.data || []).map((t: { id: string; name: string }) => [t.id, t.name]));
          const entries = (mRes.data || []).map(
            (m: { topic_id: string; score: number }) =>
              `${tMap.get(m.topic_id) ?? m.topic_id}: ${Number(m.score).toFixed(1)}/10`,
          );
          if (entries.length > 0) {
            masterySummaryLine = `\n• Updated topic mastery: ${entries.join(" · ")}`;
          }
        }
      }

      const topErrs = [...errorCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([k, v]) => `${k.replaceAll("_", " ")} (${v})`)
        .join(", ");

      const summaryMd =
        `**Session Summary (${session.paper})**\n` +
        `• Questions worked: ${stemsSeen.size} (${partBest.size} part${partBest.size === 1 ? "" : "s"} attempted)\n` +
        `• Marks earned: ${totalEarned} / ${totalMax}\n` +
        `• Unaided full-mark parts: ${unaidedSolved} · Hints used: ${totalHints} · Worked solutions shown: ${taughtCount}` +
        masterySummaryLine +
        (topErrs ? `\n• Main focus areas: ${topErrs}` : "");

      const { data: completedSession, error: endErr } = await service
        .from("sessions")
        .update({
          stage: "completed",
          ended_at: new Date(nowMs).toISOString(),
          summary_markdown: summaryMd,
        })
        .eq("id", session.id)
        .select("*")
        .single();

      if (endErr) {
        return jsonResponse({ error: `Could not finish session: ${endErr.message}` }, 500);
      }

      return jsonResponse({
        ok: true,
        mode: activeMode,
        session: completedSession,
      });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return jsonResponse({ error: message }, 500);
  }
});
