import { JOIN_CODE_REGEX } from '@openquiz/shared'
import { useState } from 'react'
import { Button, JoinCodeInput, ScreenHeader } from '../../components/ui'
import type { GameResult } from '../../server/openquiz'
import { PlayerFrame, secondaryLink } from './frame'
import { blockedReason, joinProblem, savedSeat } from './join'

interface JoinScreenProps {
  readonly initialCode?: string
  readonly lookup: (code: string) => Promise<GameResult>
  readonly enterGame: (code: string) => Promise<void>
}

export function JoinScreen({ initialCode, lookup, enterGame }: JoinScreenProps) {
  const [code, setCode] = useState(initialCode ?? '')
  const [error, setError] = useState<string>()
  const [checking, setChecking] = useState(false)

  async function submit() {
    if (checking) return
    if (!JOIN_CODE_REGEX.test(code)) {
      setError(joinProblem('invalid_request'))
      return
    }
    setError(undefined)
    setChecking(true)
    try {
      const result = await lookup(code)
      const problem = result.ok
        ? blockedReason(result.value.game, savedSeat(code))
        : joinProblem(result.code)
      if (problem === undefined) {
        await enterGame(code)
      } else {
        setError(problem)
      }
    } catch {
      setError('Could not check that code. Try again.')
    } finally {
      setChecking(false)
    }
  }

  return (
    <PlayerFrame>
      <form
        className="my-auto flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        noValidate
      >
        <ScreenHeader title="Join a game" />
        <JoinCodeInput
          value={code}
          onChange={(next) => {
            setCode(next)
            setError(undefined)
          }}
          error={error}
          disabled={checking}
        />
        <Button type="submit" size="lg" disabled={checking}>
          {checking ? 'Checking code…' : 'Continue'}
        </Button>
      </form>
      <a className={secondaryLink} href="/quizzes">
        Host a quiz
      </a>
    </PlayerFrame>
  )
}
