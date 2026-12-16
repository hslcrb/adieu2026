export const keyRows = ['ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ', 'ㅋㅌㅊㅍㅠㅜㅡ']

const latin = 'qwertyuiopasdfghjklzxcvbnm'
const keyboard = keyRows.join('')
// The last physical key of each Korean compound vowel or final consonant,
// in Unicode syllable order, on a two-set keyboard.
const vowels = 'ㅏㅐㅑㅐㅓㅔㅕㅔㅗㅏㅐㅣㅛㅜㅓㅔㅣㅠㅡㅣㅣ'
const finals = ' ㄱㄱㅅㄴㅈㅎㄷㄹㄱㅁㅂㅅㅌㅍㅎㅁㅂㅅㅅㅅㅇㅈㅊㅋㅌㅍㅎ'

export function typewriterKey(letter: string) {
  if (letter === 'Enter' || letter === 'Backspace') return letter
  if (letter === ' ') return 'Space'
  const code = letter.charCodeAt(0) - 0xac00
  if (code >= 0 && code < 11172) return code % 28 ? finals[code % 28] : vowels[Math.floor(code / 28) % 21]
  const index = latin.indexOf(letter.toLowerCase())
  if (index >= 0) return keyboard[index]
  return keyboard.includes(letter) ? letter : ''
}
