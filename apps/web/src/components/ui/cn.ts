import { extendTailwindMerge } from 'tailwind-merge'

export type ClassValue = string | false | null | undefined

// Register the named sizes so text-code replaces text-body, not the ink colour.
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['label', 'small', 'body', 'heading', 'title', 'display', 'code'],
      radius: ['tile', 'card', 'pill'],
      shadow: ['card', 'lift'],
      ease: ['snap'],
      spacing: ['safe'],
    },
  },
})

export function cn(...classes: ReadonlyArray<ClassValue>): string {
  return merge(...classes)
}
