# 📝 CBT Quiz Arena

A **free, privacy-first, offline-ready Computer Based Test (CBT) simulator** that runs 100% in your browser — no backend, no accounts, no tracking. Create quizzes with any AI assistant, take timed mock exams modeled after GSSSB/GPSSB portals, review results interactively, and export AI-ready feedback summaries.

---

## 🌐 Live Demo

**👉 [Launch CBT Quiz Arena](https://bhargavprajapati949.github.io/cbt-quiz-arena/)**

Install it directly from Chrome, Edge, or Safari to practice offline anytime.

---

## ✨ Features

### 🏠 Home Screen & Onboarding
- **3 Flexible Quiz Import Methods:**
  - **Upload File** — Drag-and-drop or browse for a `.json` quiz file.
  - **From Link** — Paste any public JSON URL (e.g., from JSONBin, npoint, or GitHub) and copy a shareable direct `#/?test=...` link. GitHub file links are automatically converted to raw URLs.
  - **Paste JSON** — Paste AI-generated quiz JSON directly with live syntax + per-question schema validation.
- **One-Click Demo Quiz & Sample Download** — Try the included 15-question demo quiz immediately or download `demo-quiz.json` as a format reference.
- **Test Configuration & Collapsible Advanced Settings:**
  - Optional **Test Name** (shown on Test, Result, PDF, HTML, and `.md` exports), **Duration**, quiz-level **Marks per Question** (default `1`), and **Negative Marking** (default `-0.25`, customizable positive deduction up to `marksPerQuestion`).
  - **Advanced Settings** (collapsed by default): Toggle custom `"Other"` option (`ON`), optional **Keyboard Shortcuts** (`OFF` to match real CBT exams), **Shuffle Questions** (`OFF`), and **Shuffle Options** (`OFF`).
- **Universal AI Output Format Prompt** — Copy one unrestricted format prompt to append after any AI request (any topic, language, count, or difficulty), with quick links to ChatGPT, Gemini, and Claude.

### 📋 CBT Test Interface (GSSSB / GPSSB Functional Parity)
- **Auto-Shown Test Instructions Modal** — Displays dynamic duration, 5-state palette symbol table, answering/review rules, and negative marking before the timer starts. Re-openable anytime from the header.
- **Official Action Bar Alignment:**
  - Left: **Mark for Review & Next** (saves answer as *Answered & Marked — evaluated* if selected, otherwise flags unanswered) and **Clear Response**.
  - Right: **Previous** and **Save & Next** (**Save & Preview Submit** on the final question).
- **Strict Palette Navigation** — Jumping via palette or `Previous` without saving discards unsaved selections, matching real portal rules.
- **Rich Content Support:**
  - Multiple Choice (2, 4, or N options), Subjective (`options: {}`), and optional `"Other"` custom response.
  - **Markdown**, **KaTeX math** (`$...$` and `$$...$$`), **Gujarati & full UTF-8**, and **inline `<svg>` diagrams** (Venn diagrams, geometry, mirror/paper folding) with a crisp light canvas in Dark Mode and automatic 2×2 option grids.
- **Reading Comfort & Reliability:**
  - **Multi-Language UI (`English`, `ગુજરાતી`, `हिन्दी`)** — Switch languages anytime from the header (or inside Test Instructions) while keeping official CBT action buttons in English and quiz content verbatim. Persists across reloads and offline HTML exports.
  - **Font Size toggle (`A-` / `A` / `A+`)** and **Dark Mode** persisted locally.
  - **Wall-clock countdown timer** (`endsAt` timestamp) that never drifts when tabs sleep or switch.
  - **Silent per-question time tracking** (`timeSpentSec`) stored for Result/AI review.
  - **Crash Recovery** — Resumes in-progress tests automatically via `localStorage`.

### 📊 Result Review & AI Feedback Loop
- **Score Summary & Multi-Select Outcome Filters** — Correct, Incorrect, Unattempted, and Subjective filters (with `Pending Grading` counter updating live as you Quick Grade subjective answers).
- **Grouped `Export Result` Menu:**
  - **Download PDF** — Print-optimized result report (`<name>_test_result_YYYY-MM-DD_HH-MM.pdf`).
  - **Download HTML** — Self-contained **interactive offline HTML file** built with `vite-plugin-singlefile` (works offline via `file://`, preserving filters, Quick Grade, KaTeX, SVGs, and dark mode).
  - **Download text summary (`.md`)** — Structured Markdown report with AI tutor instructions, accuracy, time spent, and marked-for-review signals for generating your next targeted quiz.
  - **Copy for AI** — Copies the Markdown summary straight to your clipboard.
- **Exit Confirmation** — Prevents accidentally clearing your completed result session.

---

## 📄 Quiz JSON Schema

```json
{
  "title": "Geometry Basics",
  "duration": 30,
  "questions": [
    {
      "id": 1,
      "topic": "Right Triangles",
      "question": "Find the value of $x$ in the triangle below:\n\n<svg viewBox='0 0 180 110' width='180' height='110'><polygon points='35,85 145,85 35,20' fill='none' stroke='#1e293b' stroke-width='2'/><text x='75' y='102' font-size='12' fill='#1e293b'>4 cm</text><text x='4' y='56' font-size='12' fill='#1e293b'>3 cm</text><text x='95' y='48' font-size='12' fill='#2563eb'>x</text></svg>",
      "options": {
        "A": "5 cm",
        "B": "6 cm",
        "C": "7 cm",
        "D": "12 cm"
      },
      "answer": "A",
      "explanation": "By Pythagoras theorem, $x = \\sqrt{3^2 + 4^2} = 5$ cm."
    }
  ]
}
```

| Field | Required | Description |
|-------|----------|-------------|
| `title` | No | Short test name or subject (used in headers and export filenames) |
| `duration` | Yes | Duration in **minutes** |
| `marksPerQuestion` | No | Quiz-level positive marks per correct answer (`> 0`, default `1`, max `100`) |
| `negativeMarks` | No | Quiz-level positive deduction magnitude per incorrect MCQ (`> 0` and `<= marksPerQuestion`, default `0.25`; omit for no negative marking) |
| `questions[].id` | Yes | Unique identifier (number or string) |
| `questions[].topic` | No | Optional topic tag for breakdowns and AI feedback |
| `questions[].question` | Yes | Question text (Markdown, KaTeX, Gujarati/UTF-8, inline `<svg>`) |
| `questions[].options` | Yes | Option map (`{ "A": "..." }`) or `{}` for subjective questions |
| `questions[].answer` | Yes | Matching option key (e.g. `"A"`) or `""` for subjective |
| `questions[].explanation` | No | Optional explanation of the correct answer |

---

## 🚀 Local Development

```bash
npm install
npm run dev       # Builds standalone result template + starts Vite dev server
npm run type-check
npm run lint
npm run build     # Builds standalone HTML template, type-checks, and builds dist/ + PWA
```

---

## 🔒 Privacy

Everything runs **100% client-side in your browser**. Quiz files, answers, timers, and results are never uploaded to any server. Completed history and saved drafts are stored locally in IndexedDB (splitting lightweight summaries from full quiz payloads so large SVG-heavy tests stay fast).
