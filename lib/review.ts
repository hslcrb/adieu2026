import { questions } from './diary'

export const shortAnswerLimit = 18
export const longAnswerLimit = 500

// The seven slots are shared with existing encrypted books and public cards.
// A reading is a view of the answers, never a new copy persisted in the vault.
export function yearReading(answers: readonly string[]) {
  const pages = questions.flatMap(({ label }, step) => {
    const answer = answers[step]?.trim()
    return answer ? [{ step, label, answer }] : []
  })
  return {
    pages,
    missing: questions.findIndex((_, step) => !answers[step]?.trim()),
  }
}

export function reviewStep(raw: string | null, saved: number) {
  const requested = questions.findIndex((_, i) => String(i + 1) === raw)
  if (requested >= 0) return requested
  return Number.isInteger(saved) && saved >= 0 && saved < questions.length ? saved : 0
}

// Keep the free-form part of a mood entry byte for byte. If there isn't
// room for a prefix, let the writer decide which characters to remove.
export function chooseMood(answer: string, word: string) {
  const [first, ...rest] = answer.split('\n')
  const body = questions[3].options?.includes(first) ? rest.join('\n') : answer
  if (first === word) return body
  const value = body ? word + '\n' + body : word
  return value.length <= longAnswerLimit ? value : null
}
