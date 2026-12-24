/** A stable number from an id, to pick a colour or a cover that never changes. */
export function hashOf(id: string): number {
  return [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);
}
