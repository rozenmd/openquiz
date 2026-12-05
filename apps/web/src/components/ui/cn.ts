export type ClassValue = string | false | null | undefined

/** Joins class names, dropping empty values. */
export function cn(...classes: ReadonlyArray<ClassValue>): string {
  return classes.filter(Boolean).join(' ')
}
