// Deterministic mastery & learner_error_stats update engine.
// Runs server-side via service_role on every graded turn.

import { type LearnerErrorType } from "./state_machine.ts";

export interface MasteryUpdateInput {
  userId: string;
  topicId: string;
  difficulty: number; // 1..5
  verdict: "correct" | "partial" | "incorrect" | "clarification";
  attemptsBeforeTurn: number;
  hintLevelBeforeTurn: number;
  hintLevelGiven: number;
  revealedWorkedSolution: boolean;
  isTransferStem: boolean;
  errorType: LearnerErrorType | null;
}

export interface MasteryUpdateResult {
  previousScore: number;
  newScore: number;
  unaidedCorrect: boolean;
  recordedErrorType: LearnerErrorType | null;
}

function clampScore(val: number): number {
  return Math.round(Math.min(10, Math.max(0, val)) * 100) / 100;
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

export async function updateMasteryAndErrors(
  // deno-lint-ignore no-explicit-any
  service: any,
  input: MasteryUpdateInput,
): Promise<MasteryUpdateResult | null> {
  if (input.verdict === "clarification") {
    return null;
  }

  const { data: existing } = await service
    .from("mastery")
    .select("*")
    .eq("user_id", input.userId)
    .eq("topic_id", input.topicId)
    .maybeSingle();

  const prevScore = existing ? Number(existing.score) : 5.0;
  const unaided =
    input.verdict === "correct" &&
    input.attemptsBeforeTurn === 0 &&
    input.hintLevelBeforeTurn === 0;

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

  const nextRow = {
    user_id: input.userId,
    topic_id: input.topicId,
    score: newScore,
    self_rating: existing?.self_rating ?? null,
    unaided_correct: (existing?.unaided_correct ?? 0) + (unaided ? 1 : 0),
    total_attempts: (existing?.total_attempts ?? 0) + 1,
    total_hints: (existing?.total_hints ?? 0) + (input.hintLevelGiven > 0 ? 1 : 0),
    transfer_success: (existing?.transfer_success ?? 0) + incTransferSuccess,
    transfer_attempts: (existing?.transfer_attempts ?? 0) + incTransferAttempt,
  };

  const { error: mastErr } = await service
    .from("mastery")
    .upsert(nextRow, { onConflict: "user_id,topic_id" });

  if (mastErr) {
    throw new Error(`Failed to update mastery: ${mastErr.message}`);
  }

  let recordedError: LearnerErrorType | null = null;
  if (input.errorType && input.verdict !== "correct") {
    recordedError = input.errorType;
    const { data: errRow } = await service
      .from("learner_error_stats")
      .select("occurrences")
      .eq("user_id", input.userId)
      .eq("topic_id", input.topicId)
      .eq("error_type", input.errorType)
      .maybeSingle();

    const nextOcc = (errRow?.occurrences ?? 0) + 1;
    const { error: errUp } = await service
      .from("learner_error_stats")
      .upsert(
        {
          user_id: input.userId,
          topic_id: input.topicId,
          error_type: input.errorType,
          occurrences: nextOcc,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: "user_id,topic_id,error_type" },
      );

    if (errUp) {
      throw new Error(`Failed to update learner_error_stats: ${errUp.message}`);
    }
  }

  return {
    previousScore: prevScore,
    newScore,
    unaidedCorrect: unaided,
    recordedErrorType: recordedError,
  };
}
