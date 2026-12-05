/** @returns "AR" for "Asha Rao", "A" for "Asha" */
export function initials(name: string | null): string {
  const words = (name ?? '').trim().split(/\s+/).filter((w) => w !== '')
  if (words.length === 0) return '?'
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase()
}
