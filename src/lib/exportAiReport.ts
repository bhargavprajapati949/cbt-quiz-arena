import type { AttemptRecord, RawQuestion } from '@/types'
import { buildResultFileBaseName } from '@/lib/resultFilename'
import {
  buildQuestionReviews,
  computeScoringResult,
  computeTopicBreakdown,
  computeTotalTimeSpentSec,
  formatDurationSec,
  formatMark,
  getOutcomeCategory,
  resolveMarkingScheme,
  type MarkingScheme,
  type QuestionReview,
} from '@/lib/resultAnalytics'

export interface AiReportInput {
  config: {
    title?: string
    duration: number
    enableNegativeMarking: boolean
    marksPerQuestion?: number
    negativeMarks?: number
  }
  questions: RawQuestion[]
  attempts: Record<string | number, AttemptRecord>
  manualScores?: Record<string | number, number | undefined>
  timeRemainingSec?: number
  overtimeSec?: number
  wasPausedOrResumed?: boolean
  pauseCount?: number
  totalPausedSec?: number
}

const formatTimestamp = (date: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const formatOutcomeTag = (review: QuestionReview, marking: MarkingScheme): string => {
  const category = getOutcomeCategory(review)
  switch (category) {
    case 'correct':
      return `[CORRECT] (+${formatMark(marking.marksPerQuestion)})`
    case 'incorrect':
      return `[INCORRECT] (${marking.negativePenalty > 0 ? `-${formatMark(marking.negativePenalty)}` : '0'})`
    case 'unattempted':
      return '[UNATTEMPTED] (0)'
    case 'subjective':
      return `[SUBJECTIVE / MANUAL] (${formatMark(review.manualScore)} / ${formatMark(marking.marksPerQuestion)})`
  }
}

/**
 * Generates a structured Markdown performance summary tailored for AI analysis
 * and targeted follow-up quiz generation.
 */
export function buildAiFeedbackMarkdown(input: AiReportInput, now: Date = new Date()): string {
  const { config, questions, attempts, manualScores, timeRemainingSec, overtimeSec } = input
  const safeOvertimeSec = typeof overtimeSec === 'number' && overtimeSec > 0 ? overtimeSec : 0
  const marking = resolveMarkingScheme(config)
  const scoring = computeScoringResult(questions, attempts, config, manualScores)
  const reviews = buildQuestionReviews(questions, attempts, manualScores)
  const topicBreakdown = computeTopicBreakdown(reviews)

  const scorePct = scoring.scorePct.toFixed(1)
  const attemptedMcqs = scoring.correct + scoring.incorrect
  const mcqAccuracy = scoring.accuracyPct !== null
    ? `${scoring.accuracyPct.toFixed(1)}% (${scoring.correct}/${attemptedMcqs})`
    : 'N/A (no MCQs attempted)'

  const incorrectQs = reviews.filter((r) => getOutcomeCategory(r) === 'incorrect').map((r) => `Q${r.index + 1}`)
  const unattemptedQs = reviews.filter((r) => getOutcomeCategory(r) === 'unattempted').map((r) => `Q${r.index + 1}`)
  const markedQs = reviews.filter((r) => r.isMarkedForReview).map((r) => `Q${r.index + 1}`)

  const overtimeInstruction = safeOvertimeSec > 0
    ? ' Note that the student continued into **overtime** — review per-question times alongside mistakes to highlight pacing bottlenecks.'
    : ''

  const summaryLines = [
    '# Quiz Performance Summary',
    '',
    '> **AI Tutor Instructions:**',
    `> Review the student's quiz results below. Identify weak concepts, mistake patterns, and areas where the student skipped or marked questions for review.${overtimeInstruction} Briefly explain the correct reasoning for incorrect/unattempted questions, then offer to generate a targeted follow-up quiz in **CBT Quiz Arena JSON format** (\`title\`, \`duration\`, \`questions\` with \`id\`, \`question\`, \`options\`, \`answer\`).`,
    '',
    '## 1. Test Summary',
    `- **Test Name:** ${config.title || 'Quiz'}`,
    `- **Exported At:** ${formatTimestamp(now)}`,
  ]

  if (config.duration > 0) {
    summaryLines.push(`- **Duration Configured:** ${config.duration} min`)
    const usedSec = computeTotalTimeSpentSec(config.duration, timeRemainingSec, safeOvertimeSec)
    if (usedSec !== null) {
      const overtimeNote = safeOvertimeSec > 0 ? ` (incl. ${formatDurationSec(safeOvertimeSec)} overtime)` : ''
      summaryLines.push(`- **Time Spent:** ${formatDurationSec(usedSec)}${overtimeNote}`)
    }
  }

  if (safeOvertimeSec > 0) {
    summaryLines.push(`- **Overtime Used:** ${formatDurationSec(safeOvertimeSec)}`)
  }

  const safePauseCount =
    typeof input.pauseCount === 'number' && input.pauseCount > 0 ? input.pauseCount : 0
  const safeTotalPausedSec =
    typeof input.totalPausedSec === 'number' && input.totalPausedSec > 0 ? input.totalPausedSec : 0
  if (safePauseCount > 0) {
    const durationPart = safeTotalPausedSec > 0 ? ` (total ${formatDurationSec(safeTotalPausedSec)})` : ''
    summaryLines.push(`- **Timer Note:** Paused ${safePauseCount}×${durationPart} / resumed`)
  } else if (input.wasPausedOrResumed) {
    summaryLines.push('- **Timer Note:** Paused / resumed after tab close or interruption')
  }

  const markingSummary =
    marking.negativePenalty > 0
      ? `+${formatMark(marking.marksPerQuestion)} correct / -${formatMark(marking.negativePenalty)} incorrect / 0 unattempted`
      : `+${formatMark(marking.marksPerQuestion)} correct / No negative marking`

  summaryLines.push(
    `- **Marking Scheme:** ${markingSummary}`,
    `- **Final Score:** ${scoring.total.toFixed(2)} / ${scoring.maxMarks} (${scorePct}%)`,
    `- **MCQ Accuracy (Attempted):** ${mcqAccuracy}`,
    `- **Breakdown:** ${scoring.correct} Correct | ${scoring.incorrect} Incorrect | ${scoring.unattempted} Unattempted | ${scoring.subjective} Subjective/Manual`,
    `- **Attention Areas:** Incorrect: ${incorrectQs.length > 0 ? incorrectQs.join(', ') : 'None'} | Unattempted: ${unattemptedQs.length > 0 ? unattemptedQs.join(', ') : 'None'} | Marked for Review: ${markedQs.length > 0 ? markedQs.join(', ') : 'None'}`,
  )

  let nextSectionNum = 2
  if (topicBreakdown.length > 0) {
    summaryLines.push('', `## ${nextSectionNum}. Topic-wise Breakdown`)
    for (const item of topicBreakdown) {
      const accLabel = item.accuracyPct !== null
        ? `${item.accuracyPct.toFixed(1)}% MCQ accuracy`
        : 'No MCQs attempted'
      const parts = [
        `${item.correct} Correct`,
        `${item.incorrect} Incorrect`,
        `${item.unattempted} Unattempted`,
      ]
      if (item.subjective > 0) {
        parts.push(`${item.subjective} Subjective`)
      }
      summaryLines.push(`- **${item.topic}:** ${accLabel} (${parts.join(' | ')})`)
    }
    nextSectionNum++
  }

  summaryLines.push('', `## ${nextSectionNum}. Question-by-Question Review`)

  const questionBlocks = reviews.map((review) => {
    const tag = formatOutcomeTag(review, marking)
    const reviewFlag = review.isMarkedForReview ? ' · Marked for Review' : ''
    const lines: string[] = [
      '',
      `### Q${review.index + 1} — ${tag}${reviewFlag}`,
    ]

    if (review.topic?.trim()) {
      lines.push(`**Topic:** ${review.topic.trim()}`)
    }
    if (review.timeSpentSec >= 0.5) {
      lines.push(`**Time Spent:** ${formatDurationSec(review.timeSpentSec)}`)
    }

    lines.push(`**Question:** ${review.questionText.trim()}`)

    const optionEntries = Object.entries(review.options)
    if (optionEntries.length > 0) {
      lines.push('**Options:**')
      for (const [key, value] of optionEntries) {
        lines.push(`- ${key}: ${value.trim()}`)
      }
    }

    if ((review.isSubjective || review.isOther) && !review.isUnattempted) {
      const choiceLabel = review.isOther ? 'Other (Custom Text)' : 'Subjective'
      const responseText = review.textResponse?.trim() || 'No response provided.'
      lines.push(`**Student Answer (${choiceLabel}):** ${responseText}`)
      if (review.correctAnswerKey) {
        lines.push(`**Reference Answer Key:** ${review.correctAnswerKey}`)
      }
    } else if (review.isUnattempted || !review.selectedOptionKey) {
      lines.push('**Student Answer:** None (Unattempted)')
      if (review.correctAnswerKey) {
        const correctText = review.options[review.correctAnswerKey]
        lines.push(`**Correct Answer:** ${review.correctAnswerKey}${correctText ? ` (${correctText.trim()})` : ''}`)
      }
    } else {
      const selectedText = review.options[review.selectedOptionKey]
      const correctText = review.options[review.correctAnswerKey]
      lines.push(`**Student Answer:** ${review.selectedOptionKey}${selectedText ? ` (${selectedText.trim()})` : ''}`)
      lines.push(`**Correct Answer:** ${review.correctAnswerKey}${correctText ? ` (${correctText.trim()})` : ''}`)
    }

    if (review.explanation?.trim()) {
      lines.push(`**Explanation:** ${review.explanation.trim()}`)
    }

    return lines.join('\n')
  })

  return `${summaryLines.join('\n')}\n${questionBlocks.join('\n')}\n`
}

/**
 * Downloads the Markdown text summary as a `.md` file.
 */
export function downloadAiFeedbackMarkdown(input: AiReportInput): void {
  const now = new Date()
  const markdown = buildAiFeedbackMarkdown(input, now)
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  try {
    const link = document.createElement('a')
    link.href = url
    link.download = `${buildResultFileBaseName(input.config.title, now, 'ai_feedback')}.md`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Copies the AI-ready Markdown summary to the system clipboard.
 */
export async function copyAiFeedbackMarkdown(input: AiReportInput): Promise<void> {
  const markdown = buildAiFeedbackMarkdown(input)
  await navigator.clipboard.writeText(markdown)
}
