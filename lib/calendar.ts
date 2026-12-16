// Old encrypted notebooks can still contain these rows. They are read only
// for the owner's export. No import, calendar UI or new entries are needed.
export const kinds = { event: '일정', book: '읽은 책', buy: '산 것' } as const
export type Entry = {
  id: string
  date: string
  kind: keyof typeof kinds
  title: string
  note: string
  time?: string
}

// Keep the spreadsheet's formula parser out of user-supplied fields, including
// leading whitespace and full-width operators. Other formats keep the source.
function quoteCell(text: string) {
  const literal = /^(?:'|\s*[=+\-@＝＋－＠\t\r\n])/.test(text) ? "'" + text : text
  return '"' + literal.replaceAll('"', '""') + '"'
}

export function toCSV(entries: readonly Omit<Entry, 'id'>[]) {
  return '\uFEFF날짜,종류,제목,메모,시간\r\n' + entries.map((entry) =>
    [entry.date, kinds[entry.kind], entry.title, entry.note, entry.time || '']
      .map(quoteCell).join(',')
  ).join('\r\n')
}
