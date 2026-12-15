// Step 3 Mock LLM worker.
// Keeps the exact GraderInput -> GraderOutput contract that Step 4's DeepSeek worker will implement.

import {
  type LearnerErrorType,
  type MarkAward,
  type MisuseVerdict,
  type SessionStage,
} from "./state_machine.ts";

export interface MarkSchemePoint {
  code: string;
  criterion: string;
}

export interface PartSecret {
  part_id: string;
  mark_scheme: MarkSchemePoint[];
  final_answer: string;
  worked_solution: string;
  forbidden_tokens: string[];
  mark_scheme_image_url?: string | null;
}

export interface PartInfo {
  id: string;
  stem_id: string;
  part_label: string;
  part_order: number;
  topic_id: string;
  prompt_text: string;
  difficulty: number;
  marks: number;
}

export interface PriorPartContextItem {
  part_label: string;
  outcome: string;
  final_answer: string;
}

export interface RecentTurnItem {
  student_message: string;
  tutor_reply: string;
  verdict: string;
}

export interface StemPartWithSecret {
  part_id: string;
  part_label: string;
  marks: number;
  topic_id: string;
  difficulty: number;
  prompt_text: string;
  mark_scheme: MarkSchemePoint[];
  final_answer: string;
  worked_solution: string;
  forbidden_tokens: string[];
  mark_scheme_image_url?: string | null;
}

export interface GraderInput {
  studentMessage: string;
  wrappedStudentAnswer: string;
  currentStage: SessionStage;
  currentHintLevel: number;
  attemptsOnPart: number;
  stemPrompt: string;
  part: PartInfo;
  secret: PartSecret;
  allPartsWithSecrets?: StemPartWithSecret[];
  totalStemMarks?: number;
  priorPartContext: PriorPartContextItem[];
  recentTurns: RecentTurnItem[];
  stateSummary: string;
}

export interface GraderOutput {
  verdict: "correct" | "partial" | "incorrect" | "clarification" | "out_of_curriculum" | "diagram_question" | MisuseVerdict;
  awarded_marks: number;
  marks_breakdown: MarkAward[];
  error_type: LearnerErrorType | null;
  feedback_text: string;
  prompt_tokens: number;
  completion_tokens: number;
  cost_micro_rmb: number;
}

export function wrapStudentAnswer(raw: string): string {
  const sanitized = raw.replaceAll("</student_answer>", "[/student_answer]");
  return `<student_answer>\n${sanitized}\n</student_answer>`;
}

function normalizeMathToken(text: string): string {
  return text
    .toLowerCase()
    .replaceAll("$", "")
    .replaceAll("\\left", "")
    .replaceAll("\\right", "")
    .replaceAll("\\frac", "")
    .replace(/\s+/g, "");
}

function isLikelyClarification(message: string): boolean {
  const lower = message.trim().toLowerCase();
  if (!lower.includes("?") && !lower.startsWith("what ") && !lower.startsWith("do we ") && !lower.startsWith("should ")) {
    return false;
  }
  return /\b(radian|degree|exact|significant|3\s*sf|decimal|form|mean|notation|ratio|ascending|powers|simplify|positive|range|domain)\b/i.test(
    lower,
  );
}

/**
 * Deterministic mock grader for Step 3 verification:
 * - Recognizes legitimate clarifying math questions (no strike, no hint spent)
 * - Recognizes `[mock:correct]` or normalized final answer match
 * - Recognizes `[mock:partial]` or partial mark-scheme keywords
 * - Otherwise grades `incorrect` and produces a safe hint-level-appropriate response
 */
export function runMockGrader(input: GraderInput): GraderOutput {
  const raw = input.studentMessage.trim();
  const lower = raw.toLowerCase();
  const normInput = normalizeMathToken(raw);
  const normFinal = normalizeMathToken(input.secret.final_answer);
  const markScheme = Array.isArray(input.secret.mark_scheme) ? input.secret.mark_scheme : [];

  // 1. Legitimate clarifying question
  if (isLikelyClarification(raw) && !lower.includes("[mock:")) {
    return {
      verdict: "clarification",
      awarded_marks: 0,
      marks_breakdown: [],
      error_type: null,
      feedback_text:
        `Good check on part ${input.part.part_label}. Unless the question specifies otherwise, work with exact values and follow the exact form requested in the question stem (and use radians for calculus/circular measure). Go ahead and show your first step whenever you're ready.`,
      prompt_tokens: 0,
      completion_tokens: 0,
      cost_micro_rmb: 0,
    };
  }

  // 2. Correct match (explicit test marker or normalized final answer)
  const isCorrect =
    lower.includes("[mock:correct]") ||
    (normFinal.length >= 3 && normInput.includes(normFinal));

  if (isCorrect) {
    const breakdown: MarkAward[] = markScheme.map((pt) => ({
      code: pt.code,
      earned: true,
      reason: pt.criterion,
    }));
    return {
      verdict: "correct",
      awarded_marks: input.part.marks,
      marks_breakdown: breakdown,
      error_type: null,
      feedback_text: `Correct — full marks (${input.part.marks}/${input.part.marks}) on part ${input.part.part_label}.`,
      prompt_tokens: 0,
      completion_tokens: 0,
      cost_micro_rmb: 0,
    };
  }

  // 3. Partial credit (explicit test marker or valid setup markers)
  const isPartial =
    lower.includes("[mock:partial]") ||
    /\b(4p\^3q|6p\^2q\^2|4pq\^3|a\s*\+\s*b\/|partial\s+fraction|binomial)\b/i.test(raw);

  if (isPartial) {
    const breakdown: MarkAward[] = markScheme.map((pt, idx) => ({
      code: pt.code,
      earned: idx === 0,
      reason: idx === 0 ? "Method mark credited for valid setup." : "Still needed to complete this part.",
    }));
    const targetHint = input.currentHintLevel < 2 ? 2 : 3;
    const hintText = targetHint === 2
      ? `Good start — you earned the first method mark on part ${input.part.part_label}. **Hint 2 (Method):** Focus on the next structural step: ${markScheme[1]?.criterion ?? "simplify your equation and isolate the required target"} without dropping any conditions from the stem.`
      : `You have valid method progress on part ${input.part.part_label}. **Hint 3 (Worked step):** Write out the simplified equation carefully and solve it step by step — check signs, powers, and required form before your final line.`;
    return {
      verdict: "partial",
      awarded_marks: Math.min(1, input.part.marks),
      marks_breakdown: breakdown,
      error_type: "algebra_slip",
      feedback_text: hintText,
      prompt_tokens: 0,
      completion_tokens: 0,
      cost_micro_rmb: 0,
    };
  }

  // 4. Incorrect -> Hint ladder 1 -> 2 -> 3 -> Teach
  const breakdown: MarkAward[] = markScheme.map((pt) => ({
    code: pt.code,
    earned: false,
    reason: pt.criterion,
  }));

  const nextHint = input.currentHintLevel + 1;
  let feedbackText = "";
  if (nextHint === 1) {
    feedbackText =
      `Not quite yet on part ${input.part.part_label}. **Hint 1 (Nudge):** Re-read the key condition in the stem and write down the exact formula or expansion term you need first.`;
  } else if (nextHint === 2) {
    feedbackText =
      `Still not matching the mark scheme on part ${input.part.part_label}. **Hint 2 (Method):** Start with the first mark-scheme step: ${markScheme[0]?.criterion ?? "set up the defining equation cleanly"}. Try writing that line out.`;
  } else if (nextHint === 3) {
    feedbackText =
      `One more guided try on part ${input.part.part_label}. **Hint 3 (Worked step):** Combine the first two steps — ${markScheme.slice(0, 2).map((m) => m.criterion).join(" Then ")} — and simplify carefully to reach the required form.`;
  } else {
    feedbackText =
      `Let's lock in part ${input.part.part_label} before moving on.`;
  }

  return {
    verdict: "incorrect",
    awarded_marks: 0,
    marks_breakdown: breakdown,
    error_type: "method_choice",
    feedback_text: feedbackText,
    prompt_tokens: 0,
    completion_tokens: 0,
    cost_micro_rmb: 0,
  };
}
