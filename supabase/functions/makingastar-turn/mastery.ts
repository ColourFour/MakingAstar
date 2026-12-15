// Deterministic mastery & learner_error_stats update engine.
// Runs server-side via service_role on every graded turn.

import { type LearnerErrorType } from "./state_machine.ts";

export interface MasteryUpdateInput {
  userId: string;
  topicId: string;
  difficulty: number; // 1..5
  verdict: "correct" | "partial" | "incorrect" | "clarification";
  awardedMarks: number;
  maxMarks: number;
  attemptsBeforeTurn: number;
  hintLevelBeforeTurn: number;
  hintLevelGiven: number;
  revealedWorkedSolution: boolean;
  isTransferStem: boolean;
  usedTutorHelp?: boolean;
  errorType: LearnerErrorType | null;
  // Optional pre-fetched mastery row to avoid a duplicate SELECT round-trip
  // deno-lint-ignore no-explicit-any
  existingMastery?: any | null;
  hasPreloadedMastery?: boolean;
}

export interface MasteryUpdateResult {
  previousScore: number;
  newScore: number;
  unaidedCorrect: boolean;
  recordedErrorType: LearnerErrorType | null;
  unsupervisedScore: number | null;
  unsupervisedEvidenceCount: number;
}

function clampScore(val: number): number {
  return Math.round(Math.min(10, Math.max(0, val)) * 100) / 100;
}

function clampScore05(val: number): number {
  return Math.round(Math.min(5, Math.max(0, val)) * 100) / 100;
}

function todayShanghaiDate(): string {
  // Asia/Shanghai is UTC+8 year-round (no DST)
  const shanghaiMs = Date.now() + 8 * 60 * 60 * 1000;
  return new Date(shanghaiMs).toISOString().slice(0, 10);
}

export function computeMasteryDelta(input: {
  difficulty: number;
  verdict: "correct" | "partial" | "incorrect";
  unaided: boolean;
  revealedWorkedSolution: boolean;
  attemptsBeforeTurn: number;
}): number {
  const diffScale = 0.75 + (Math.min(5, Math.max(1, input.difficulty)) - 1) * 0.125; // 0.75 .. 1.25

  if (input.verdict === "correct") {
    if (input.unaided) {
      return 0.85 * diffScale; // +0.64 to +1.06
    }
    return 0.35 * diffScale; // +0.26 to +0.44 when solved with hints
  }

  if (input.revealedWorkedSolution) {
    return -0.60;
  }

  if (input.verdict === "partial") {
    // Reward valid initial method setup slightly once per part; don't let repeated partial attempts farm score
    return input.attemptsBeforeTurn === 0 ? 0.10 : -0.10;
  }

  // incorrect (before teach)
  return -0.25;
}

function computeUnsupervisedObservation05(input: {
  verdict: "correct" | "partial" | "incorrect";
  unaided: boolean;
  hintLevelBeforeTurn: number;
  awardedMarks: number;
  maxMarks: number;
}): number {
  if (input.verdict === "correct") {
    if (input.unaided) return 5.0;
    if (input.hintLevelBeforeTurn <= 1) return 4.0;
    return 3.0;
  }
  // Worked solution revealed (taught)
  const ratio = input.maxMarks > 0 ? Math.min(1, Math.max(0, input.awardedMarks / input.maxMarks)) : 0;
  return clampScore05(Math.max(1.0, Math.min(2.5, 1.0 + ratio * 1.5)));
}

export async function updateMasteryAndErrors(
  // deno-lint-ignore no-explicit-any
  service: any,
  input: MasteryUpdateInput,
): Promise<MasteryUpdateResult | null> {
  if (input.verdict === "clarification") {
    return null;
  }

  const shouldRecordError = Boolean(input.errorType && input.verdict !== "correct");

  const [masteryFetchRes, errFetchRes] = await Promise.all([
    input.hasPreloadedMastery
      ? Promise.resolve({ data: input.existingMastery ?? null })
      : service
          .from("mastery")
          .select("*")
          .eq("user_id", input.userId)
          .eq("topic_id", input.topicId)
          .maybeSingle(),
    shouldRecordError
      ? service
          .from("learner_error_stats")
          .select("occurrences")
          .eq("user_id", input.userId)
          .eq("topic_id", input.topicId)
          .eq("error_type", input.errorType)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const existing = masteryFetchRes?.data ?? null;
  const errRow = errFetchRes?.data ?? null;

  const prevScore = existing ? Number(existing.score) : 5.0;
  const unaided =
    input.verdict === "correct" &&
    input.attemptsBeforeTurn === 0 &&
    input.hintLevelBeforeTurn === 0 &&
    !input.usedTutorHelp;

  const delta = computeMasteryDelta({
    difficulty: input.difficulty,
    verdict: input.verdict,
    unaided,
    revealedWorkedSolution: input.revealedWorkedSolution,
    attemptsBeforeTurn: input.attemptsBeforeTurn,
  });

  const newScore = clampScore(prevScore + delta);
  const partResolved = input.verdict === "correct" || input.revealedWorkedSolution;
  const incTransferAttempt = input.isTransferStem && partResolved ? 1 : 0;
  const incTransferSuccess =
    input.isTransferStem && input.verdict === "correct" && input.hintLevelBeforeTurn <= 1 ? 1 : 0;

  // Tutor-writable unsupervised rolling 0-5 score (updated when a part resolves; NEVER touches supervised_*)
  const prevUnsupCnt = Number(existing?.unsupervised_evidence_count ?? 0);
  const prevUnsupScore = existing?.unsupervised_score != null ? Number(existing.unsupervised_score) : null;
  let nextUnsupCnt = prevUnsupCnt;
  let nextUnsupScore = prevUnsupScore;
  let nextUnsupDate: string | null = existing?.unsupervised_last_assessed ?? null;

  if (partResolved) {
    const obs05 = computeUnsupervisedObservation05({
      verdict: input.verdict,
      unaided,
      hintLevelBeforeTurn: input.hintLevelBeforeTurn,
      awardedMarks: input.awardedMarks,
      maxMarks: input.maxMarks,
    });
    const weight = prevUnsupScore !== null ? Math.min(10, Math.max(1, prevUnsupCnt)) : 0;
    nextUnsupScore = prevUnsupScore !== null
      ? clampScore05((prevUnsupScore * weight + obs05) / (weight + 1))
      : obs05;
    nextUnsupCnt = prevUnsupCnt + 1;
    nextUnsupDate = todayShanghaiDate();
  }

  // Strictly write ONLY tutor-writable columns (never overwrite teacher-owned supervised_*)
  const masteryWritePromise = existing
    ? service
        .from("mastery")
        .update({
          score: newScore,
          unaided_correct: (existing.unaided_correct ?? 0) + (unaided ? 1 : 0),
          total_attempts: (existing.total_attempts ?? 0) + 1,
          total_hints: (existing.total_hints ?? 0) + (input.hintLevelGiven > 0 ? 1 : 0),
          transfer_success: (existing.transfer_success ?? 0) + incTransferSuccess,
          transfer_attempts: (existing.transfer_attempts ?? 0) + incTransferAttempt,
          unsupervised_score: nextUnsupScore,
          unsupervised_evidence_count: nextUnsupCnt,
          unsupervised_last_assessed: nextUnsupDate,
        })
        .eq("user_id", input.userId)
        .eq("topic_id", input.topicId)
    : service.from("mastery").insert({
        user_id: input.userId,
        topic_id: input.topicId,
        score: newScore,
        self_rating: null,
        unaided_correct: unaided ? 1 : 0,
        total_attempts: 1,
        total_hints: input.hintLevelGiven > 0 ? 1 : 0,
        transfer_success: incTransferSuccess,
        transfer_attempts: incTransferAttempt,
        unsupervised_score: nextUnsupScore,
        unsupervised_evidence_count: nextUnsupCnt,
        unsupervised_last_assessed: nextUnsupDate,
      });

  const recordedError: LearnerErrorType | null = shouldRecordError ? input.errorType : null;
  const errWritePromise = shouldRecordError
    ? service.from("learner_error_stats").upsert(
        {
          user_id: input.userId,
          topic_id: input.topicId,
          error_type: input.errorType,
          occurrences: (errRow?.occurrences ?? 0) + 1,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: "user_id,topic_id,error_type" },
      )
    : Promise.resolve({ error: null });

  const [mastWriteRes, errWriteRes] = await Promise.all([masteryWritePromise, errWritePromise]);
  if (mastWriteRes?.error) {
    throw new Error(`Failed to save mastery: ${mastWriteRes.error.message}`);
  }
  if (errWriteRes?.error) {
    throw new Error(`Failed to update learner_error_stats: ${errWriteRes.error.message}`);
  }

  return {
    previousScore: prevScore,
    newScore,
    unaidedCorrect: unaided,
    recordedErrorType: recordedError,
    unsupervisedScore: nextUnsupScore,
    unsupervisedEvidenceCount: nextUnsupCnt,
  };
}

/**
 * Re-align a student's tutor-writable mastery (`score` 0-10 and `unsupervised_score` 0-5)
 * when the student edits their own mark scheme (making their score the master copy).
 * Strictly never touches teacher-owned `supervised_*` columns.
 */
export async function applyStudentMarkAdjustment(
  // deno-lint-ignore no-explicit-any
  service: any,
  input: {
    userId: string;
    topicId: string;
    previousMarks: number;
    newMarks: number;
    maxMarks: number;
    difficulty: number;
  },
): Promise<{ previousScore: number; newScore: number } | null> {
  const maxM = Math.max(1, input.maxMarks);
  const deltaRatio = (input.newMarks - input.previousMarks) / maxM;
  if (Math.abs(deltaRatio) < 0.001) return null;

  const { data: existing } = await service
    .from("mastery")
    .select("*")
    .eq("user_id", input.userId)
    .eq("topic_id", input.topicId)
    .maybeSingle();

  const prevScore = existing ? Number(existing.score) : 5.0;
  const diffScale = 0.75 + (Math.min(5, Math.max(1, input.difficulty)) - 1) * 0.125;
  const newScore = clampScore(prevScore + deltaRatio * 0.9 * diffScale);

  const obs05 = clampScore05(1.0 + (Math.min(maxM, Math.max(0, input.newMarks)) / maxM) * 4.0);
  const prevUnsupCnt = Number(existing?.unsupervised_evidence_count ?? 0);
  const prevUnsupScore = existing?.unsupervised_score != null ? Number(existing.unsupervised_score) : null;
  const weight = prevUnsupScore !== null ? Math.min(10, Math.max(1, prevUnsupCnt)) : 0;
  const nextUnsupScore = prevUnsupScore !== null
    ? clampScore05((prevUnsupScore * Math.max(0, weight - 1) + obs05) / Math.max(1, weight))
    : obs05;
  const nextUnsupDate = todayShanghaiDate();

  if (existing) {
    await service
      .from("mastery")
      .update({
        score: newScore,
        unsupervised_score: nextUnsupScore,
        unsupervised_last_assessed: nextUnsupDate,
      })
      .eq("user_id", input.userId)
      .eq("topic_id", input.topicId);
  } else {
    await service.from("mastery").insert({
      user_id: input.userId,
      topic_id: input.topicId,
      score: newScore,
      unsupervised_score: obs05,
      unsupervised_evidence_count: 1,
      unsupervised_last_assessed: nextUnsupDate,
    });
  }

  return { previousScore: prevScore, newScore };
}
