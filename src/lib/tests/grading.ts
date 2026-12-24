import type { OptionKey } from "@/lib/validations/tests";

export interface GradeableQuestion {
  id: string;
  correct_answer: OptionKey;
  marks: number;
  negative_marks: number;
}

export interface GradeableAnswer {
  question_id: string;
  selected_answer: OptionKey | null;
}

export interface GradedAttemptSummary {
  obtainedMarks: number;
  totalMarks: number;
  percentage: number;
  resultStatus: "pass" | "fail";
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
}

export function getServerNowMs(): number {
  return Date.now();
}

export function gradeMcqAttempt(params: {
  questions: GradeableQuestion[];
  answers: GradeableAnswer[];
  passingMarks: number;
  negativeMarkingEnabled: boolean;
  defaultNegativeMarks: number;
}): GradedAttemptSummary {
  const answerMap = new Map(
    params.answers.map((a) => [a.question_id, a.selected_answer])
  );

  let obtainedMarks = 0;
  let totalMarks = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  for (const q of params.questions) {
    totalMarks += q.marks;
    const selected = answerMap.get(q.id) ?? null;

    if (!selected) {
      unansweredCount += 1;
      continue;
    }

    if (selected === q.correct_answer) {
      correctCount += 1;
      obtainedMarks += q.marks;
    } else {
      wrongCount += 1;
      if (params.negativeMarkingEnabled) {
        const penalty =
          q.negative_marks > 0 ? q.negative_marks : params.defaultNegativeMarks;
        obtainedMarks -= penalty;
      }
    }
  }

  const percentage =
    totalMarks > 0
      ? Number(((Math.max(obtainedMarks, 0) / totalMarks) * 100).toFixed(2))
      : 0;

  const resultStatus = obtainedMarks >= params.passingMarks ? "pass" : "fail";

  return {
    obtainedMarks: Number(obtainedMarks.toFixed(2)),
    totalMarks: Number(totalMarks.toFixed(2)),
    percentage,
    resultStatus,
    correctCount,
    wrongCount,
    unansweredCount,
  };
}
