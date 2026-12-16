import { kinds, toCSV } from './calendar'
import { questions, themes, type Diary } from './diary'
import { roomLabels } from './miniroom'
import { stickerSVG } from './stickers'
import type { InboxLetter } from './vault'

export type Format = 'zip' | 'pdf' | 'html' | 'md' | 'json'
const pad = (n: number) => String(n).padStart(2, '0')

function kst(ms: number) {
  return new Date(ms + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')
}

// Deliberately enumerate every exported field. Never serialize a Diary, share,
// cached envelope, owner, letter ID or keyring directly into a download.
export function makeArchive(d: Diary, letters: InboxLetter[] | null, now = Date.now()) {
  const calendar = (d.entries ?? []).map(({ kind, date, time, title, note }) => ({ kind, date, time, title, note }))
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))
  return {
    version: 1,
    createdAt: kst(now) + ' KST',
    diary: {
      name: d.name,
      bio: d.bio,
      ...(d.room ? { room: roomLabels(d.room) } : {}),
      cover: d.cover,
      paper: themes[d.theme] || themes[0],
      marks: d.marks.map(({ icon, x, y, angle }) => ({ icon, x, y, angle })),
      answers: d.answers.map((answer, i) => ({
        prompt: questions[i]?.title.replaceAll('\n', ' ') || '기록 ' + (i + 1), answer,
      })),
      photos: d.photos.map(p => {
        if (!/^data:image\/(?:jpeg|webp|png);base64,[a-zA-Z0-9+/]+=*$/.test(p))
          throw new Error('사진 형식을 확인해 주세요')
        return p
      }),
    },
    ...(calendar.length ? { calendar } : {}),
    inbox: letters?.map(({ from, body, createdAt, unreadable }) => ({
      from, body, createdAt: kst(createdAt < 1e12 ? createdAt * 1000 : createdAt) + ' KST',
      ...(unreadable ? { unreadable: true } : {}),
    })) ?? null,
  }
}
export type Archive = ReturnType<typeof makeArchive>

export function recordGroups(data: Archive) {
  return [
    {
      title: '나의 회고',
      rows: data.diary.answers.filter(a => a.answer.trim()).map(a => ({ heading: a.prompt, body: a.answer })),
      empty: '아직 적어 둔 답이 없어요',
    },
    ...(data.diary.bio || data.diary.room ? [{
      title: '나의 미니홈피',
      rows: [
        ...(data.diary.bio ? [{ heading: '대문에 남긴 한마디', body: data.diary.bio }] : []),
        ...(data.diary.room ? Object.entries(data.diary.room).map(([heading, body]) => ({ heading, body })) : []),
      ],
      empty: '',
    }] : []),
    {
      title: '내게 온 편지',
      rows: (data.inbox || []).map(m => ({
        heading: (m.from.trim() || '익명') + '  ·  ' + m.createdAt,
        body: m.body,
      })),
      empty: data.inbox === null ? '편지는 이 파일에서 제외했어요' : '받은 편지가 없어요',
    },
    ...(data.calendar?.length ? [{
      title: '예전 달력에 남긴 기록',
      rows: data.calendar.map(e => ({
        heading: [e.date, e.time, kinds[e.kind]].filter(Boolean).join('  ·  '),
        body: e.title + (e.note ? '\n' + e.note : ''),
      })),
      empty: '',
    }] : []),
  ]
}

export function stickerURL(icon: string) {
  const svg = stickerSVG(icon)
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

function html(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

type ArchiveFonts = { regular: string; bold: string; license: string }

export function archiveHTML(data: Archive, fonts?: ArchiveFonts, cover = '') {
  const { diary } = data
  const photo = diary.photos[0] || cover
  // A standalone copy must carry the copyright notice and OFL with the fonts.
  const face = (weight: number, payload: string) => /^[a-zA-Z0-9+/]+={0,2}$/.test(payload)
    ? `@font-face{font-family:Gowun;src:url("data:font/woff2;base64,${payload}") format("woff2");font-weight:${weight}}` : ''
  const fontRule = fonts?.license.includes('SIL OPEN FONT LICENSE')
    ? face(400, fonts.regular) + face(700, fonts.bold) : ''
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Adieu 2026  ·  나의 한 해</title>
<style>${fontRule}
*{box-sizing:border-box}body{margin:0;color:#372b21;background:#22443e;font:400 17px/1.78 Gowun,'Gowun Batang','AppleMyungjo',Batang,serif;letter-spacing:-.02em;overflow-wrap:anywhere}
main{width:min(100%,820px);margin:auto;background:linear-gradient(90deg,#93774919,transparent 5%,transparent 97%,#93774914),#fff9ec;box-shadow:0 20px 98px #12090455}
header,footer{text-align:center;padding:42px 24px;background:${diary.paper}}
header{background-image:radial-gradient(#65462d33 .85px,transparent .85px);background-size:19px 19px;border-bottom:4px double #9b7948}
h1,h2,h3,p{margin:0}h1{font-size:clamp(46px,9vw,88px);font-weight:830;line-height:1.2;letter-spacing:-.075em}
header h2{font-size:23px;margin:15px 0;letter-spacing:-.035em}
small,footer{font-size:14px;color:#684731;font-weight:610}
figure{width:min(98%,480px);aspect-ratio:1.55;position:relative;margin:28px auto;display:grid;place-items:center}
.instant{position:absolute;width:70%;height:94%;background:#fff;padding:2.5% 2.5% 7%;transform:rotate(-5deg);box-shadow:0 16px 28px #2a4a6025;display:grid;place-items:center}
.instant img{width:100%;height:100%;min-height:0;object-fit:cover}.mark{position:absolute;width:14%;height:20%;object-fit:contain}
section{padding:clamp(26px,7vw,62px)}section+section{border-top:4px double #b99b78}
section h2{font-size:clamp(26px,5vw,36px);color:#22443e;letter-spacing:-.05em;margin-bottom:16px;break-after:avoid}
article{padding:18px 0;break-inside:avoid}article+article{border-top:1px dashed #cab99e}
h3{font-size:16px;color:#903727;margin-bottom:8px;break-after:avoid}p,h3{white-space:pre-wrap}
.photos{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:16px}
.photos img{width:100%;max-height:58vh;object-fit:contain;align-self:center;break-inside:avoid}
@page{size:A4;margin:17mm}
@media print{body{font-size:11pt;background:#fff;print-color-adjust:exact}main{box-shadow:none}header{break-after:page}section{padding:7mm 0}.photos{display:block}.photos img{max-height:42vh;margin:4mm 0}footer{padding:8mm}}
</style></head><body>${fontRule && fonts ? '<pre hidden>' + html(fonts.license) + '</pre>' : ''}<main><header>
<small>한 해를 접어 오래 간직하기</small><h1>Adieu 2026</h1>
<figure><div class="instant">${photo ? `<img src="${photo}" alt="회고록 표지">` : '2026'}</div>
${diary.marks.map(m => `<img class="mark" alt="" src="${html(stickerURL(m.icon))}" style="left:${+m.x}%;top:${+m.y}%;transform:translate(-50%,-50%) rotate(${+m.angle}deg)">`).join('')}</figure>
<h2>${html(diary.name || '나')}의 한 해</h2><small>${data.createdAt}</small>
</header>
${recordGroups(data).map((group, index) => `
<section><h2>${group.title}</h2>
${group.rows.map(r => `<article><h3>${html(r.heading)}</h3><p>${html(r.body)}</p></article>`).join('') || `<p>${group.empty}</p>`}
</section>
${index === 0 && diary.photos.length ? `<section><h2>다시 보고 싶은 장면</h2><div class="photos">${diary.photos.map((p, i) => `<img src="${p}" alt="사진 ${i + 1}">`).join('')}</div></section>` : ''}
`).join('')}
<footer>Adieu 2026 · 나를 위한 기록 · 개인 보관용</footer>
</main></body></html>`
}

function md(text: string) {
  // Keep user-supplied Markdown, raw HTML and embedded remote images inert.
  return html(text).replace(/[\\`*_[\]{}()#+!|~>-]/g, '\\$&').replace(/\r?\n/g, '  \n')
}

function photoName(photo: string, i: number) {
  const ext = photo.slice('data:image/'.length, photo.indexOf(';'))
  return 'photos/' + pad(i + 1) + '.' + (ext === 'jpeg' ? 'jpg' : ext)
}

export function archiveMarkdown(data: Archive, folder = false) {
  const { diary } = data
  const parts = ['# Adieu 2026', '## ' + md(diary.name || '나') + '의 한 해', data.createdAt + ' · 개인 보관용']
  for (const [i, section] of recordGroups(data).entries()) {
    parts.push('## ' + section.title)
    if (!section.rows.length) parts.push(section.empty)
    for (const row of section.rows) parts.push('### ' + md(row.heading), md(row.body))
    if (i === 0 && diary.photos.length) {
      parts.push('## 다시 보고 싶은 장면')
      diary.photos.forEach((p, n) => parts.push(`![사진 ${n + 1}](${folder ? photoName(p, n) : p})`))
    }
  }
  if (diary.marks.length) {
    parts.push('## 회고록 스티커')
    diary.marks.forEach((m, i) => parts.push(
      `![스티커 ${i + 1}](${folder ? 'stickers/' + pad(i + 1) + '.svg' : stickerURL(m.icon)})  \n가로 ${+m.x}% · 세로 ${+m.y}% · 회전 ${+m.angle}°`,
    ))
  }
  return parts.join('\n\n') + '\n'
}

export async function archiveZIP(data: Archive, booklet: Blob, document: string) {
  const { strToU8, zipSync } = await import('fflate')
  const files: Record<string, Uint8Array> = {
    'Adieu-2026.html': strToU8(document),
    'Adieu-2026.pdf': new Uint8Array(await booklet.arrayBuffer()),
    'Adieu-2026.md': strToU8(archiveMarkdown(data, true)),
    'Adieu-2026.json': strToU8(JSON.stringify(data, null, 2)),
    'readme.txt': strToU8([
      'Adieu 2026 · 개인 보관용',
      '이 묶음은 암호화되어 있지 않습니다.',
      'HTML과 PDF는 그대로 열 수 있습니다. MD는 사진과 스티커 폴더를 함께 보관하세요.',
      '계정 키와 공유 키는 포함하지 않습니다.',
      data.inbox === null ? '이 파일에서는 받은 편지를 제외했습니다.' : '받은 편지 ' + data.inbox.length + '통을 담았습니다.',
    ].join('\n')),
  }
  if (data.calendar?.length) files['calendar.csv'] = strToU8(toCSV(data.calendar))
  data.diary.photos.forEach((p, i) => {
    const bytes = atob(p.slice(p.indexOf(',') + 1))
    files[photoName(p, i)] = Uint8Array.from(bytes, c => c.charCodeAt(0))
  })
  data.diary.marks.forEach((m, i) => {
    files['stickers/' + pad(i + 1) + '.svg'] = strToU8(stickerSVG(m.icon))
  })
  data.inbox?.forEach((letter, i) => {
    files['letters/' + pad(i + 1) + '.txt'] = strToU8([letter.createdAt, letter.from || '익명', '', letter.body].join('\n'))
  })
  return new Blob([new Uint8Array(zipSync(files, { level: 1 }))], { type: 'application/zip' })
}
