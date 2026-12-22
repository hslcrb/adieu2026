import type { Entry } from './calendar'
import type { Share } from './vault'
import { validRoom, type Room } from './miniroom'

export const questions = [
  {
    label: '한 단어',
    title: '2026년, 나에겐 어떤 한 해였나요?',
    hint: '올해를 한 단어로 적어 봐요',
    options: ['첫걸음', '용기', '사랑', '반짝임', '성장', '쉼'],
  },
  {
    label: '장면',
    title: '딱 하루로 돌아갈 수 있다면\n언제로 가고 싶나요?',
    hint: '날짜를 몰라도 좋아요, 그날의 냄새나 날씨부터',
  },
  {
    label: '사람',
    title: '올해 내 편이 되어 준 사람에게\n어떤 말을 건네고 싶나요?',
    hint: '그때 내 곁에 있어 줘서 고마워',
  },
  {
    label: '마음',
    title: '올해 내 곁에 가장 오래\n머문 마음은 무엇인가요?',
    hint: '그 마음이 찾아왔던 순간을 떠올려 봐요',
    options: ['설렘', '그리움', '평온', '외로움', '기쁨', '열정'],
  },
  {
    label: '용기',
    title: '아무도 모르게 애쓴 나를\n한 번 안아 준다면?',
    hint: '남들은 모르는 나만의 작은 승리',
  },
  {
    label: '사랑',
    title: '올해 새로 사랑하게 된 건\n무엇인가요?',
    hint: '한 문장, 노래 한 곡, 사람이든 무엇이든',
  },
  {
    label: '안녕',
    title: '내년의 나에게 꼭 남기고 싶은\n한 문장이 있나요?',
    hint: '새해 첫날, 눈을 뜨면 이 말을 기억해 줘',
  },
]
export const themes = ['#fef5d5', '#ffdfd1', '#fffefa', '#d9f6e8', '#d9edff']
import { stickers, knownSticker } from './stickers'
export { stickers }
import { sanitizeImageFile } from './image-security'
export type Sticker = { icon: string; x: number; y: number; angle: number }
export type PageData = {
  room?: Room
  name: string
  bio: string
  avatar?: string
  theme: number
  cover: number
  photos: string[]
  marks: Sticker[]
  answers: string[]
}
export type DailyPostcard = {
  photo: string
  caption: string
  mood?: string
  stamp?: number
  updatedAt?: number
}
export type RollingRoomRef = {
  id: string
  key: string
  title: string
  theme?: number
  createdAt: number
}
export type Diary = PageData & {
  homeSelection?: Visibility
  entries: Entry[]
  include: boolean[]
  sharePhotos: boolean
  step: number
  result?: Share
  home?: Share
  postcards?: Record<string, DailyPostcard>
  rollingRooms?: RollingRoomRef[]
}
export type Editor = { diary: Diary; change: (p: Partial<Diary>) => void }
export const fresh: Diary = {
  name: '',
  bio: '',
  theme: 0,
  cover: 1,
  photos: [],
  marks: [
    { icon: 'star', x: 15, y: 22, angle: -16 },
    { icon: 'heart', x: 85, y: 71, angle: 12 },
  ],
  answers: questions.map(() => ''),
  entries: [],
  include: questions.map(() => false),
  sharePhotos: false,
  step: 0,
}

type Visibility = { include: boolean[]; sharePhotos: boolean; shareAvatar?: boolean }

// Older notebooks used one list for both links. Retain those selections for
// an existing home, but never opt a new home in from a previously shared result.
export function visibility(d: Diary, home: boolean): Visibility {
  if (home && d.homeSelection) return d.homeSelection
  if (home && !d.home) return { include: d.answers.map(() => false), sharePhotos: false, shareAvatar: false }
  return { include: d.include, sharePhotos: d.sharePhotos }
}

export function chooseVisibility(d: Diary, home: boolean, patch: Partial<Visibility>): Partial<Diary> {
  const existing = visibility(d, true)
  return home ? { homeSelection: { ...existing, ...patch } } : { ...patch, homeSelection: existing }
}

// An empty answer has no checkbox in the sharing screen. A future answer
// to that question must not inherit an invisible opt-in.
export function editAnswer(d: Diary, step: number, value: string): Partial<Diary> {
  const reset = !value.trim() || !d.answers[step].trim()
  const home = visibility(d, true)
  const uncheck = (items: boolean[]) => items.map((checked, i) => i !== step && checked)
  return {
    step,
    answers: d.answers.map((answer, i) => (i === step ? value : answer)),
    ...(reset && d.include[step] ? { include: uncheck(d.include) } : {}),
    ...(reset && home.include[step] ? { homeSelection: { ...home, include: uncheck(home.include) } } : {}),
  }
}

export function snapshot(d: Diary, home = false, avatar?: string): PageData {
  const { include, sharePhotos, shareAvatar } = visibility(d, home)
  const sharedAvatar = home && shareAvatar && avatar ? avatar : undefined
  return {
    ...(home && d.room ? { room: d.room } : {}),
    ...(sharedAvatar ? { avatar: sharedAvatar } : {}),
    name: d.name,
    bio: home ? d.bio : '',
    theme: d.theme,
    cover: d.cover,
    photos: sharePhotos ? d.photos : [],
    marks: d.marks,
    answers: d.answers.map((a, i) => (include[i] ? a : '')),
  }
}

// Decrypted public data is untrusted. Accept plain text, local artwork and bounded photo data only.
export function checkedPage(d: PageData): PageData {
  const str = (x: unknown, n: number) => typeof x === 'string' && x.length <= n
  const safePhoto = (p: unknown, max: number) =>
    str(p, max) && /^data:image\/(jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(p as string)
  if (
    !d ||
    (d.room !== undefined && !validRoom(d.room)) ||
    (d.avatar !== undefined && !safePhoto(d.avatar, 150000)) ||
    !str(d.name, 32) ||
    !str(d.bio, 240) ||
    !Number.isInteger(d.theme) ||
    !themes[d.theme] ||
    !Number.isInteger(d.cover) ||
    d.cover < 0 ||
    d.cover > 15 ||
    !Array.isArray(d.answers) ||
    d.answers.length !== questions.length ||
    !d.answers.every((a) => str(a, 1000)) ||
    !Array.isArray(d.photos) ||
    d.photos.length > 4 ||
    !d.photos.every((p) => safePhoto(p, 220000)) ||
    !Array.isArray(d.marks) ||
    d.marks.length > 18 ||
    !d.marks.every(
      (m) =>
        m &&
        knownSticker(m.icon) &&
        [m.x, m.y, m.angle].every(Number.isFinite) &&
        m.x >= 0 &&
        m.x <= 100 &&
        m.y >= 0 &&
        m.y <= 100 &&
        Math.abs(m.angle) <= 360,
    )
  )
    throw new Error('이 페이지를 읽을 수 없어요')
  return d
}
export function ending(word: string) {
  const code = word.trim().charCodeAt(word.trim().length - 1)
  return code >= 44032 && code <= 55203 && (code - 44032) % 28 === 0 ? '였다' : '이었다'
}

export async function shrink(file: File) {
  const { dataUrl } = await sanitizeImageFile(file, {
    maxInputBytes: 18 * 1024 ** 2,
    maxOutputChars: 215000,
    sides: [1024, 840, 640, 450, 320],
    square: false,
    webpQuality: 0.82,
    jpegQuality: 0.78,
  })
  return dataUrl
}

// Compact daily postcard thumbnail (~14-24KB) so dozens of 2026 daily photos
// fit comfortably inside the 1.4MB encrypted vault without losing warmth.
export async function shrinkPostcard(file: File) {
  const { dataUrl } = await sanitizeImageFile(file, {
    maxInputBytes: 18 * 1024 ** 2,
    maxOutputChars: 34000,
    sides: [540, 420, 340, 260],
    square: false,
    webpQuality: 0.78,
    jpegQuality: 0.74,
  })
  return dataUrl
}

