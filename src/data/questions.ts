import type { Question } from './types'
import { M01 } from './m01'
import { M02 } from './m02'
import { M03 } from './m03'
import { M04 } from './m04'
import { M05 } from './m05'
import { M06 } from './m06'
import { M07 } from './m07'
import { M08 } from './m08'
import { M09 } from './m09'
import { M10 } from './m10'

export const QUESTIONS: Question[] = [
  ...M01, ...M02, ...M03, ...M04, ...M05,
  ...M06, ...M07, ...M08, ...M09, ...M10,
]

export function questionsOfModule(moduleId: number): Question[] {
  return QUESTIONS.filter((q) => q.module === moduleId)
}

export function questionById(id: string): Question | undefined {
  return QUESTIONS.find((q) => q.id === id)
}
