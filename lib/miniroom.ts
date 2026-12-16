export const furnishings = {
  backdrop: ['첫눈 내린 밤', '노을 지는 저녁', '벚꽃 핀 아침'],
  look: ['빨간 목도리', '초록 멜빵', '곰돌이 모자', '파란 베레모'],
  pet: ['치즈 고양이', '바둑이', '눈토끼'],
  mood: ['잔잔해', '들떠 있어', '그리워', '행복해', '쉬고 싶어', '고마워'],
  song: ['소복소복', '열두 시 오 분 전', '봄의 우체통'],
} as const

export type Room = { -readonly [K in keyof typeof furnishings]: number }
export const roomKeys = Object.keys(furnishings) as (keyof Room)[]
export const defaultRoom: Room = { backdrop: 0, look: 0, pet: 0, mood: 0, song: 0 }

export function validRoom(room: Room): boolean {
  return (
    room !== null &&
    typeof room === 'object' &&
    !Array.isArray(room) &&
    Object.keys(room).length === roomKeys.length &&
    roomKeys.every(
      (key) =>
        Object.hasOwn(room, key) &&
        Number.isInteger(room[key]) &&
        room[key] >= 0 &&
        room[key] < furnishings[key].length,
    )
  )
}

export function sameRoom(a: Room = defaultRoom, b: Room = defaultRoom) {
  return roomKeys.every((key) => a[key] === b[key])
}

export function roomLabels(room = defaultRoom) {
  return {
    풍경: furnishings.backdrop[room.backdrop],
    미니미: furnishings.look[room.look],
    친구: furnishings.pet[room.pet],
    기분: furnishings.mood[room.mood],
    음악: furnishings.song[room.song],
  }
}
