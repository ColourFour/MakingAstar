import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import {
  computePenalty,
  computeTargetDifficulty,
  computeTransition,
  detectObviousMisuse,
  effectiveStrikeCount,
  isHintRequestWithoutAttempt,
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
  runMockGrader,
  wrapStudentAnswer,
} from "./mock_llm.ts";
import {
  BudgetCapError,
  runDeepSeekGrader,
  sanitizeMarksBreakdown,
} from "./deepseek_llm.ts";
import { detectAnswerLeak } from "./leak_detector.ts";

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
}

interface SessionRow {
  id: string;
  user_id: string;
  title: string;
  paper: "P1" | "P3";
  session_number: number;
  is_diagnostic: boolean;
  stage: SessionStage;
  current_stem_id: string | null;
  current_part_id: string | null;
  hint_level: number;
  attempts_on_part: number;
  prior_part_context: PriorPartContextItem[];
  state_summary: string;
  summary_markdown: string | null;
}

// deno-lint-ignore no-explicit-any
async function pickNextStemForStudent(
  // deno-lint-ignore no-explicit-any
  service: any,
  userId: string,
  paper: "P1" | "P3",
  options?: { excludeStemIds?: Set<string>; targetDifficulty?: number | null },
) {
  const { data: stems, error: stemErr } = await service
    .from("question_stems")
    .select("id, paper, source_ref, prompt_text, total_marks")
    .eq("paper", paper)
    .eq("active", true)
    .order("created_at", { ascending: true });

  if (stemErr) throw new Error(`Failed to load question stems: ${stemErr.message}`);
  if (!stems || stems.length === 0) {
    throw new Error(`No active ${paper} questions are seeded yet.`);
  }

  const { data: recentSessions } = await service
    .from("sessions")
    .select("current_stem_id")
    .eq("user_id", userId)
    .eq("paper", paper)
    .order("created_at", { ascending: false })
    .limit(10);

  const usedIds = new Set<string>(
    (recentSessions || []).map((s: { current_stem_id: string | null }) => s.current_stem_id).filter(Boolean),
  );
  const excludeIds = options?.excludeStemIds ?? new Set<string>();
  const targetDiff = options?.targetDifficulty ?? null;

  // Prefer lowest-mastery topic when no targetDifficulty override is requested
  const { data: masteryRows } = await service
    .from("mastery")
    .select("topic_id, score")
    .eq("user_id", userId);

  const masteryMap = new Map<string, number>();
  for (const row of masteryRows || []) {
    masteryMap.set(row.topic_id, Number(row.score));
  }

  const { data: firstParts } = await service
    .from("question_parts")
    .select("id, stem_id, part_label, part_order, topic_id, prompt_text, difficulty, marks")
    .in("stem_id", stems.map((s: { id: string }) => s.id))
    .eq("part_order", 1);

  const firstPartByStem = new Map<string, PartInfo>();
  for (const p of firstParts || []) {
    firstPartByStem.set(p.stem_id, p);
  }

  const candidates = stems
    .filter((s: { id: string }) => firstPartByStem.has(s.id))
    .sort((a: { id: string }, b: { id: string }) => {
      const aExcl = excludeIds.has(a.id) ? 1 : 0;
      const bExcl = excludeIds.has(b.id) ? 1 : 0;
      if (aExcl !== bExcl) return aExcl - bExcl;

      const aUsed = usedIds.has(a.id) ? 1 : 0;
      const bUsed = usedIds.has(b.id) ? 1 : 0;
      if (aUsed !== bUsed) return aUsed - bUsed;

      const aPart = firstPartByStem.get(a.id)!;
      const bPart = firstPartByStem.get(b.id)!;

      if (targetDiff !== null) {
        const aDelta = Math.abs(aPart.difficulty - targetDiff);
        const bDelta = Math.abs(bPart.difficulty - targetDiff);
        if (aDelta !== bDelta) return aDelta - bDelta;
      }

      const aScore = masteryMap.get(aPart.topic_id) ?? 5;
      const bScore = masteryMap.get(bPart.topic_id) ?? 5;
      return aScore - bScore;
    });

  if (candidates.length === 0) {
    throw new Error(`Active ${paper} stems exist, but none have part 1 configured.`);
  }

  const chosenStem = candidates[0];
  const chosenPart = firstPartByStem.get(chosenStem.id)!;
  return { stem: chosenStem, firstPart: chosenPart };
}

// deno-lint-ignore no-explicit-any
async function createNewSessionWithOpeningTurn(
  // deno-lint-ignore no-explicit-any
  service: any,
  profile: ProfileRow,
  paper: "P1" | "P3",
  isDiagnostic: boolean,
) {
  const { stem, firstPart } = await pickNextStemForStudent(service, profile.id, paper);

  const { data: lastSession } = await service
    .from("sessions")
    .select("session_number")
    .eq("user_id", profile.id)
    .order("session_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextNum = (lastSession?.session_number ?? 0) + 1;

  const { data: topicRow } = await service
    .from("topics")
    .select("name")
    .eq("id", firstPart.topic_id)
    .maybeSingle();

  const title = `${stem.source_ref}${topicRow?.name ? ` · ${topicRow.name}` : ""}`;

  const { data: session, error: sessErr } = await service
    .from("sessions")
    .insert({
      user_id: profile.id,
      title,
      paper,
      session_number: nextNum,
      is_diagnostic: isDiagnostic,
      stage: "attempt",
      current_stem_id: stem.id,
      current_part_id: firstPart.id,
      hint_level: 0,
      attempts_on_part: 0,
      prior_part_context: [],
      state_summary: `Paper ${paper}, Stem ${stem.source_ref}, starting part ${firstPart.part_label}.`,
    })
    .select("*")
    .single();

  if (sessErr) throw new Error(`Failed to create session: ${sessErr.message}`);

  const openingReply =
    `Let's start with **${stem.source_ref}**, part **${firstPart.part_label}** (${firstPart.marks} marks).\n\n` +
    `${firstPart.prompt_text}\n\n` +
    `Show your working for part ${firstPart.part_label} below.`;

  const { error: turnErr } = await service.from("turns").insert({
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
    max_marks: firstPart.marks,
    marks_breakdown: [],
    hint_level_given: 0,
    is_flagged: false,
  });

  if (turnErr) throw new Error(`Failed to insert opening turn: ${turnErr.message}`);
  return session as SessionRow;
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

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userRes, error: authErr } = await authClient.auth.getUser(jwt);
    if (authErr || !userRes?.user) {
      return jsonResponse({ error: "Invalid or expired session" }, 401);
    }
    const userId = userRes.user.id;

    const service = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: profile, error: profErr } = await service
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (profErr || !profile) {
      return jsonResponse({ error: "Profile not found for authenticated user" }, 403);
    }

    const typedProfile = profile as ProfileRow;

    // Parse body
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    const action = String(body.action ?? "");
    const nowMs = Date.now();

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

    // Active cooldown check
    const cooldownUntilMs = typedProfile.cooldown_until ? Date.parse(typedProfile.cooldown_until) : 0;
    if (cooldownUntilMs > nowMs) {
      const remainingSeconds = Math.ceil((cooldownUntilMs - nowMs) / 1000);
      return jsonResponse(
        {
          error: `Cooldown active. Try again in ${remainingSeconds} seconds.`,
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

      const { data: activeTopics, error: topicErr } = await service
        .from("topics")
        .select("id")
        .eq("paper", paper)
        .eq("active", true);

      if (topicErr) {
        return jsonResponse({ error: `Could not verify topics: ${topicErr.message}` }, 500);
      }

      const validTopicIds = new Set((activeTopics || []).map((t: { id: string }) => t.id));
      const masteryUpserts = [];
      for (const topicId of validTopicIds) {
        const rawVal = Number(ratingsObj[topicId]);
        const clamped = Number.isFinite(rawVal) ? Math.min(10, Math.max(0, Math.round(rawVal))) : 5;
        masteryUpserts.push({
          user_id: userId,
          topic_id: topicId,
          self_rating: clamped,
          score: clamped,
        });
      }

      if (masteryUpserts.length > 0) {
        const { error: mastErr } = await service
          .from("mastery")
          .upsert(masteryUpserts, { onConflict: "user_id,topic_id" });
        if (mastErr) {
          return jsonResponse({ error: `Could not save ratings: ${mastErr.message}` }, 500);
        }
      }

      const { data: updatedProfile, error: upProfErr } = await service
        .from("profiles")
        .update({ onboarding_completed: true })
        .eq("id", userId)
        .select("*")
        .single();

      if (upProfErr) {
        return jsonResponse({ error: `Could not update profile: ${upProfErr.message}` }, 500);
      }

      const session = await createNewSessionWithOpeningTurn(
        service,
        updatedProfile as ProfileRow,
        paper,
        true,
      );

      return jsonResponse({
        ok: true,
        mode: "mock",
        session_id: session.id,
        session,
        profile: updatedProfile,
      });
    }

    // ------------------------------------------------------------------------
    // Action 2: start_session (Subsequent sessions begin straight with a question)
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

      const session = await createNewSessionWithOpeningTurn(service, typedProfile, paper, false);
      return jsonResponse({
        ok: true,
        mode: "mock",
        session_id: session.id,
        session,
        profile: typedProfile,
      });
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

      // Per-user rate limit (15 turns per 10-minute window)
      const windowStartIso = new Date(nowMs - RATE_LIMIT_WINDOW_MS).toISOString();
      const { count: recentCount, error: rlErr } = await service
        .from("turns")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .neq("verdict", "system")
        .gte("created_at", windowStartIso);

      if (!rlErr && (recentCount ?? 0) >= RATE_LIMIT_MAX_TURNS) {
        return jsonResponse(
          {
            error: "Rate limit reached. Take a short pause before sending another submission.",
            code: "RATE_LIMITED",
          },
          429,
        );
      }

      // Verify session ownership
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
        return jsonResponse({
          error: "This session is complete. Click '+ New Session' for your next question.",
        }, 400);
      }
      if (!session.current_stem_id || !session.current_part_id) {
        return jsonResponse({ error: "Session has no active question part" }, 400);
      }

      // Compute next turn_index
      const { data: lastTurn } = await service
        .from("turns")
        .select("turn_index")
        .eq("session_id", session.id)
        .order("turn_index", { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextTurnIndex = (lastTurn?.turn_index ?? 0) + 1;

      // 1. Pre-LLM deterministic misuse check (zero LLM engagement)
      const obviousMisuse = detectObviousMisuse(rawMessage);
      if (obviousMisuse) {
        const penalty = computePenalty(
          obviousMisuse,
          typedProfile.strike_count,
          typedProfile.last_strike_at,
          nowMs,
        );

        const { data: updatedProfile } = await service
          .from("profiles")
          .update({
            strike_count: penalty.new_strike_count,
            last_strike_at: new Date(nowMs).toISOString(),
            cooldown_until: penalty.cooldown_until,
            is_locked: penalty.is_locked,
          })
          .eq("id", userId)
          .select("*")
          .single();

        const { data: flaggedTurn } = await service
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
          .single();

        return jsonResponse({
          ok: true,
          mode: "mock",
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
          mode: "mock",
          turn: nudgeTurn,
          session,
          profile: typedProfile,
        });
      }

      // 3. Load current stem, parts, secrets (service_role only), last 4 turns, and top 2 recurring errors
      const [stemRes, partsRes, secretRes, recentTurnsRes] = await Promise.all([
        service.from("question_stems").select("*").eq("id", session.current_stem_id).single(),
        service
          .from("question_parts")
          .select("id, stem_id, part_label, part_order, topic_id, prompt_text, difficulty, marks")
          .eq("stem_id", session.current_stem_id)
          .order("part_order", { ascending: true }),
        service
          .from("question_part_secrets")
          .select("part_id, mark_scheme, final_answer, worked_solution, forbidden_tokens")
          .eq("part_id", session.current_part_id)
          .single(),
        service
          .from("turns")
          .select("student_message, tutor_reply, verdict")
          .eq("session_id", session.id)
          .order("turn_index", { ascending: false })
          .limit(4),
      ]);

      if (stemRes.error || !stemRes.data || secretRes.error || !secretRes.data) {
        return jsonResponse({ error: "Question data unavailable for this session" }, 500);
      }

      const parts = (partsRes.data || []) as PartInfo[];
      const currentPartIdx = parts.findIndex((p) => p.id === session.current_part_id);
      if (currentPartIdx === -1) {
        return jsonResponse({ error: "Active question part missing" }, 500);
      }
      const currentPart = parts[currentPartIdx];
      const nextPart = parts[currentPartIdx + 1] ?? null;
      const secret = secretRes.data as PartSecret;
      const recentTurns = (recentTurnsRes.data || []).reverse();

      const { data: topErrRows } = await service
        .from("learner_error_stats")
        .select("error_type, occurrences")
        .eq("user_id", userId)
        .eq("topic_id", currentPart.topic_id)
        .gt("occurrences", 0)
        .order("occurrences", { ascending: false })
        .limit(2);

      const recurringErrors = (topErrRows || []).map(
        (r: { error_type: string; occurrences: number }) => `${r.error_type} (${r.occurrences}x)`,
      );

      // 4. Invoke DeepSeek (`deepseek-chat`) when DEEPSEEK_API_KEY is configured, else mock grader
      const deepseekApiKey = (Deno.env.get("DEEPSEEK_API_KEY") ?? "").trim();
      const activeMode: "deepseek" | "mock" = deepseekApiKey ? "deepseek" : "mock";

      const graderInput = {
        studentMessage: rawMessage,
        wrappedStudentAnswer: wrapStudentAnswer(rawMessage),
        currentStage: session.stage,
        currentHintLevel: session.hint_level,
        attemptsOnPart: session.attempts_on_part,
        stemPrompt: stemRes.data.prompt_text,
        part: currentPart,
        secret,
        priorPartContext: Array.isArray(session.prior_part_context) ? session.prior_part_context : [],
        recentTurns,
        stateSummary: session.state_summary || "",
      };

      let graded;
      let leakDetected = false;

      if (activeMode === "deepseek") {
        try {
          const dsRes = await runDeepSeekGrader({
            service,
            apiKey: deepseekApiKey,
            userId,
            sessionId: session.id,
            input: graderInput,
            hasNextPart: Boolean(nextPart),
            recurringErrors,
          });
          graded = dsRes;
          leakDetected = dsRes.leak_detected;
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
          !computeTransition({
            currentStage: session.stage,
            currentHintLevel: session.hint_level,
            attemptsOnPart: session.attempts_on_part,
            verdict: graded.verdict,
            hasNextPart: Boolean(nextPart),
          }).shouldRevealWorkedSolution
        ) {
          const scan = detectAnswerLeak(
            graded.feedback_text,
            secret.final_answer,
            secret.forbidden_tokens,
          );
          if (scan.leaked) {
            leakDetected = true;
            graded.feedback_text =
              `Focus on the key method step for part ${currentPart.part_label} and check each algebraic line carefully before simplifying.`;
          }
        }
      }

      // Handle LLM-classified misuse identically to pre-LLM misuse
      if (isMisuseVerdict(graded.verdict)) {
        const penalty = computePenalty(
          graded.verdict,
          typedProfile.strike_count,
          typedProfile.last_strike_at,
          nowMs,
        );
        const { data: updatedProfile } = await service
          .from("profiles")
          .update({
            strike_count: penalty.new_strike_count,
            last_strike_at: new Date(nowMs).toISOString(),
            cooldown_until: penalty.cooldown_until,
            is_locked: penalty.is_locked,
          })
          .eq("id", userId)
          .select("*")
          .single();

        const { data: flaggedTurn } = await service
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
            max_marks: currentPart.marks,
            marks_breakdown: [],
            hint_level_given: 0,
            is_flagged: true,
            flag_reason: graded.verdict,
            prompt_tokens: graded.prompt_tokens,
            completion_tokens: graded.completion_tokens,
            cost_micro_rmb: graded.cost_micro_rmb,
          })
          .select("*")
          .single();

        return jsonResponse({
          ok: true,
          mode: activeMode,
          turn: flaggedTurn,
          session,
          profile: updatedProfile ?? typedProfile,
          penalty,
        });
      }

      // 5. Compute deterministic state transition in code
      const transition = computeTransition({
        currentStage: session.stage,
        currentHintLevel: session.hint_level,
        attemptsOnPart: session.attempts_on_part,
        verdict: graded.verdict,
        hasNextPart: Boolean(nextPart),
      });

      const allowAnswerInBreakdown =
        graded.verdict === "correct" || transition.shouldRevealWorkedSolution;
      const safeMarksBreakdown = sanitizeMarksBreakdown(
        graded.marks_breakdown,
        secret.final_answer,
        secret.forbidden_tokens,
        allowAnswerInBreakdown,
      );

      let tutorReply = graded.feedback_text;
      const priorContext: PriorPartContextItem[] = Array.isArray(session.prior_part_context)
        ? [...session.prior_part_context]
        : [];

      const partOutcomeLabel = transition.shouldRevealWorkedSolution ? "taught" : graded.verdict;

      if (transition.shouldRevealWorkedSolution) {
        tutorReply += `\n\n**Worked Solution — Part ${currentPart.part_label}:**\n${secret.worked_solution}`;
      }

      if (transition.shouldAdvanceToNextPart && nextPart) {
        priorContext.push({
          part_label: currentPart.part_label,
          outcome: partOutcomeLabel,
          final_answer: secret.final_answer,
        });
        tutorReply +=
          `\n\n---\n**Moving to Part ${nextPart.part_label}** (${nextPart.marks} marks)` +
          ` — you may use part ${currentPart.part_label}'s result ($${secret.final_answer}$):\n\n` +
          `${nextPart.prompt_text}`;
      } else if (transition.shouldFinishStem) {
        priorContext.push({
          part_label: currentPart.part_label,
          outcome: partOutcomeLabel,
          final_answer: secret.final_answer,
        });
        tutorReply += `\n\n---\n**Question complete (${stemRes.data.source_ref}).** Choose **Next Question** below to continue, or **Finish Session** for your summary.`;
      }

      const nextPartId = transition.shouldAdvanceToNextPart && nextPart
        ? nextPart.id
        : session.current_part_id;

      const updatedSummary =
        `Paper ${session.paper}, Stem ${stemRes.data.source_ref}, Part ${
          nextPart && transition.shouldAdvanceToNextPart ? nextPart.part_label : currentPart.part_label
        }, Stage ${transition.stageAfter}. Prior parts: ${
          priorContext.map((p) => `${p.part_label}=${p.final_answer} (${p.outcome})`).join("; ") || "none"
        }.`;

      const sessionPatch: Record<string, unknown> = {
        stage: transition.stageAfter,
        current_part_id: nextPartId,
        hint_level: transition.nextHintLevel,
        attempts_on_part: transition.nextAttemptsOnPart,
        prior_part_context: priorContext,
        state_summary: updatedSummary,
      };

      const { data: updatedSession, error: upSessErr } = await service
        .from("sessions")
        .update(sessionPatch)
        .eq("id", session.id)
        .select("*")
        .single();

      if (upSessErr) {
        return jsonResponse({ error: `Failed to update session: ${upSessErr.message}` }, 500);
      }

      const { data: insertedTurn, error: insTurnErr } = await service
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
          awarded_marks: graded.awarded_marks,
          max_marks: currentPart.marks,
          marks_breakdown: safeMarksBreakdown,
          error_type: graded.error_type,
          hint_level_given: transition.hintLevelGiven,
          is_flagged: false,
          leak_detected: leakDetected,
          prompt_tokens: graded.prompt_tokens,
          completion_tokens: graded.completion_tokens,
          cost_micro_rmb: graded.cost_micro_rmb,
        })
        .select("*")
        .single();

      if (insTurnErr) {
        return jsonResponse({ error: `Failed to log turn: ${insTurnErr.message}` }, 500);
      }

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
        profile: { ...typedProfile, effective_strike_count: effectiveStrikes },
      });
    }

    // ------------------------------------------------------------------------
    // Action 4: next_question (Adaptive difficulty progression within a session)
    // ------------------------------------------------------------------------
    if (action === "next_question") {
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
      if (session.stage === "completed") {
        return jsonResponse({ error: "Session already finished. Start a new session instead." }, 400);
      }

      // Inspect stems already seen in this session + performance on the last stem
      const { data: sessTurns } = await service
        .from("turns")
        .select("turn_index, stem_id, stage_after, hint_level_given, verdict")
        .eq("session_id", session.id)
        .order("turn_index", { ascending: true });

      const seenStems = new Set<string>();
      let maxTurnIdx = 0;
      let hintsOnLastStem = 0;
      let taughtOnLastStem = false;
      for (const t of sessTurns || []) {
        if (t.stem_id) seenStems.add(t.stem_id);
        if (t.turn_index > maxTurnIdx) maxTurnIdx = t.turn_index;
        if (t.stem_id && t.stem_id === session.current_stem_id) {
          if ((t.hint_level_given ?? 0) > 0) hintsOnLastStem += 1;
          if (t.stage_after === "teach") taughtOnLastStem = true;
        }
      }

      let prevDifficulty = 3;
      if (session.current_part_id) {
        const { data: prevPart } = await service
          .from("question_parts")
          .select("difficulty")
          .eq("id", session.current_part_id)
          .maybeSingle();
        if (prevPart?.difficulty) prevDifficulty = Number(prevPart.difficulty);
      }

      const stemPerf: "unaided" | "hinted" | "taught" = taughtOnLastStem
        ? "taught"
        : hintsOnLastStem > 0
        ? "hinted"
        : "unaided";

      const targetDifficulty = computeTargetDifficulty(prevDifficulty, stemPerf);

      const { stem, firstPart } = await pickNextStemForStudent(
        service,
        userId,
        session.paper,
        { excludeStemIds: seenStems, targetDifficulty },
      );

      const { data: topicRow } = await service
        .from("topics")
        .select("name")
        .eq("id", firstPart.topic_id)
        .maybeSingle();

      const { data: updatedSession, error: upErr } = await service
        .from("sessions")
        .update({
          title: `${stem.source_ref}${topicRow?.name ? ` · ${topicRow.name}` : ""}`,
          stage: "attempt",
          current_stem_id: stem.id,
          current_part_id: firstPart.id,
          hint_level: 0,
          attempts_on_part: 0,
          prior_part_context: [],
          state_summary: `Paper ${session.paper}, Stem ${stem.source_ref} (difficulty ${firstPart.difficulty}/5, target ${targetDifficulty}/5), starting part ${firstPart.part_label}.`,
        })
        .eq("id", session.id)
        .select("*")
        .single();

      if (upErr) {
        return jsonResponse({ error: `Could not advance to next question: ${upErr.message}` }, 500);
      }

      const diffNote = stemPerf === "unaided"
        ? "Stepping up to a tougher question:"
        : stemPerf === "taught"
        ? "Let's consolidate with a fresh question:"
        : "Next question:";

      const openingReply =
        `${diffNote} **${stem.source_ref}**, part **${firstPart.part_label}** (${firstPart.marks} marks).\n\n` +
        `${firstPart.prompt_text}\n\n` +
        `Show your working for part ${firstPart.part_label} below.`;

      const { data: openTurn, error: openErr } = await service
        .from("turns")
        .insert({
          session_id: session.id,
          user_id: userId,
          turn_index: maxTurnIdx + 1,
          stem_id: stem.id,
          part_id: firstPart.id,
          stage_before: session.stage,
          stage_after: "attempt",
          student_message: "",
          tutor_reply: openingReply,
          verdict: "system",
          awarded_marks: 0,
          max_marks: firstPart.marks,
          marks_breakdown: [],
          hint_level_given: 0,
          is_flagged: false,
        })
        .select("*")
        .single();

      if (openErr) {
        return jsonResponse({ error: `Could not record next question turn: ${openErr.message}` }, 500);
      }

      return jsonResponse({
        ok: true,
        mode: activeMode,
        session: updatedSession,
        turn: openTurn,
        target_difficulty: targetDifficulty,
        stem_performance: stemPerf,
      });
    }

    // ------------------------------------------------------------------------
    // Action 5: end_session (Finalize session and record structured summary)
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
      const partBest = new Map<string, { earned: number; max: number; taught: boolean; hints: number }>();
      const errorCounts = new Map<string, number>();

      for (const t of allTurns || []) {
        if (t.stem_id) stemsSeen.add(t.stem_id);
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
