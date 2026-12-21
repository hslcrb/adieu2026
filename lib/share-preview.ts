import type { PageData } from './diary'
import { sameRoom } from './miniroom'

// Compare only the two visitor-facing cards. Private vault changes must
// never influence the public status or prompt someone to republish.
export function sharedPageMatches(published: PageData, preview: PageData) {
  return (
    sameRoom(published.room, preview.room) &&
    published.name === preview.name &&
    published.bio === preview.bio &&
    (published.avatar ?? '') === (preview.avatar ?? '') &&
    published.theme === preview.theme &&
    published.cover === preview.cover &&
    published.photos.length === preview.photos.length &&
    published.photos.every((photo, i) => photo === preview.photos[i]) &&
    published.answers.length === preview.answers.length &&
    published.answers.every((answer, i) => answer === preview.answers[i]) &&
    published.marks.length === preview.marks.length &&
    published.marks.every(({ icon, x, y, angle }, i) => {
      const mark = preview.marks[i]
      return icon === mark.icon && x === mark.x && y === mark.y && angle === mark.angle
    })
  )
}
