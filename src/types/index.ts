import type { LocaleCode } from '@/i18n/types'

// 1. Raw JSON Input Schema
export interface RawQuestion {
  id: number | string;
  question: string;
  options: Record<string, string>; // e.g., { "A": "Option 1", "B": "Option 2" }
  answer: string; // The correct key (e.g., "A") or empty for subjective
  explanation?: string; // Optional post-test explanation
  topic?: string; // Optional topic/subject tag for analytics
}

export interface QuizConfig {
  title?: string; // Optional short test name or subject
  duration: number; // in minutes
  marksPerQuestion?: number; // Optional quiz-level positive marks per correct answer (default 1)
  negativeMarks?: number; // Optional quiz-level deduction magnitude per incorrect MCQ (default 0.25)
  questions: RawQuestion[];
}

export type FontScale = 'sm' | 'md' | 'lg';

// 2. Internal State Enums
export const QuestionStatus = {
  NOT_VISITED: 'white',
  NOT_ANSWERED: 'red',
  ANSWERED: 'green',
  MARKED_FOR_REVIEW: 'purple',
  ANSWERED_AND_MARKED: 'purple-green'
} as const;
export type QuestionStatus = typeof QuestionStatus[keyof typeof QuestionStatus];

// 3. User Attempt Record
export interface AttemptRecord {
  questionId: number | string;
  selectedOption: string | null; // Null if nothing selected. "OTHER" for custom.
  textResponse: string | null; // Used if options are empty or "OTHER" is selected
  status: QuestionStatus;
  manualScore?: number; // Defined once manually graded post-test
  timeSpentSec?: number; // Cumulative seconds spent viewing this question
}

// 4. Shared Session Configuration
export interface SessionConfig {
  title?: string;
  duration: number;
  enableNegativeMarking: boolean;
  marksPerQuestion?: number;
  negativeMarks?: number;
  allowOtherOption?: boolean;
  enableKeyboardShortcuts?: boolean;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  strictExamClock?: boolean;
}

// 5. Pinia State Model
export interface SessionState {
  currentAttemptId: string | null;
  isActive: boolean;
  isCompleted: boolean;
  hasSeenInstructions: boolean;
  wasPausedOrResumed?: boolean;
  isPaused?: boolean;
  pausedAt?: number;
  pauseCount?: number;
  totalPausedSec?: number;
  endsAt?: number;
  config: SessionConfig;
  questions: RawQuestion[];
  attempts: Record<string | number, AttemptRecord>;
  currentIndex: number;
  timeRemainingSec: number;
  overtimeSec?: number;
  overtimeAccepted?: boolean;
}

// 6. Standalone Interactive HTML Export Payload
export interface ExportedResultPayload {
  version: 1;
  exportedAt: string;
  locale?: LocaleCode;
  isDarkMode: boolean;
  timeRemainingSec?: number;
  overtimeSec?: number;
  wasPausedOrResumed?: boolean;
  pauseCount?: number;
  totalPausedSec?: number;
  config: SessionConfig;
  questions: RawQuestion[];
  attempts: Record<string | number, AttemptRecord>;
}

// 7. Local Quiz History Entry & Saved In-Progress Drafts
export interface HistorySummary {
  total: number;
  maxMarks: number;
  scorePct: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  subjective: number;
  pendingGrading: number;
  accuracyPct: number | null;
}

export interface HistoryEntryMeta {
  id: string;
  completedAt: string; // ISO string
  isFavorite: boolean;
  wasPausedOrResumed?: boolean;
  pauseCount?: number;
  totalPausedSec?: number;
  config: SessionConfig;
  questionCount: number;
  timeRemainingSec: number;
  overtimeSec?: number;
  summary: HistorySummary;
}

export interface HistoryEntryPayload {
  id: string;
  questions: RawQuestion[];
  attempts: Record<string | number, AttemptRecord>;
}

export interface HistoryEntry extends HistoryEntryMeta {
  questions: RawQuestion[];
  attempts: Record<string | number, AttemptRecord>;
}

export interface InProgressDraftMeta {
  id: string;
  savedAt: string; // ISO string
  hasSeenInstructions: boolean;
  wasPausedOrResumed?: boolean;
  pauseCount?: number;
  totalPausedSec?: number;
  config: SessionConfig;
  questionCount: number;
  currentIndex: number;
  timeRemainingSec: number;
  overtimeSec?: number;
  overtimeAccepted?: boolean;
  endsAt?: number; // Defined only when strictExamClock is true
  answeredCount: number;
}

export interface InProgressDraftPayload {
  id: string;
  questions: RawQuestion[];
  attempts: Record<string | number, AttemptRecord>;
}

export interface InProgressDraft extends InProgressDraftMeta {
  questions: RawQuestion[];
  attempts: Record<string | number, AttemptRecord>;
}
