export const inkWidth = 512
export const inkHeight = 256
// Keep the largest ink note and its text within the existing Worker request limit.
export const inkPointLimit = 500
export const inkOnlyBody = '직접 쓴 손글씨 쪽지예요.'

export type InkPoint = [number, number]
export type RollingInk = InkPoint[][]

export function validRollingInk(value: unknown): value is RollingInk {
  if (!Array.isArray(value) || !value.length || value.length > inkPointLimit) return false
  let points = 0
  return value.every((stroke) => {
    if (!Array.isArray(stroke) || !stroke.length) return false
    points += stroke.length
    return points <= inkPointLimit && stroke.every((point) =>
      Array.isArray(point) && point.length === 2 &&
      Number.isInteger(point[0]) && point[0] >= 0 && point[0] <= inkWidth &&
      Number.isInteger(point[1]) && point[1] >= 0 && point[1] <= inkHeight,
    )
  })
}
