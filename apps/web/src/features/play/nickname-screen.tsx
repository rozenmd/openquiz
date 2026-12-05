import { NICKNAME_MAX_LENGTH, NICKNAME_MIN_LENGTH } from '@openquiz/shared'
import { useState } from 'react'
import { Button, ScreenHeader, TextField } from '../../components/ui'
import type { RoomConnectionSnapshot } from '../../lib/use-room-connection'
import { OtherCodeLink } from './frame'
import { isNickname, joinProblem } from './join'

interface NicknameProps {
  readonly quizTitle: string
  readonly room: RoomConnectionSnapshot
  readonly initialError?: string
  readonly onJoin: (nickname: string) => void
  readonly blocked: boolean
}

const nicknameHint = `${NICKNAME_MIN_LENGTH}–${NICKNAME_MAX_LENGTH} characters`

export function NicknameScreen({ quizTitle, room, initialError, onJoin, blocked }: NicknameProps) {
  const [nickname, setNickname] = useState('')
  const [localError, setLocalError] = useState(initialError)
  const [dismissed, setDismissed] = useState<RoomConnectionSnapshot['error']>(null)
  const [submitted, setSubmitted] = useState(false)
  const serverError = room.error !== dismissed ? room.error : null
  const pending = submitted && serverError === null
  const error =
    serverError === null
      ? localError
      : serverError.code === 'nickname_invalid'
        ? `Choose a nickname of ${nicknameHint}.`
        : joinProblem(serverError.code)

  function submit() {
    if (pending || blocked || room.status !== 'open') {
      return
    }
    const trimmed = nickname.trim()
    const empty = trimmed.length === 0
    if (!isNickname(trimmed)) {
      setDismissed(room.error)
      setLocalError(
        empty ? 'Enter a nickname.' : `Use ${nicknameHint}, without control characters.`,
      )
      return
    }
    setLocalError(undefined)
    setDismissed(room.error)
    setSubmitted(true)
    try {
      onJoin(trimmed)
    } catch {
      setSubmitted(false)
      setLocalError('Could not send your nickname. Try again.')
    }
  }

  return (
    <>
      <form
        className="m-auto flex w-full max-w-80 flex-col gap-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <ScreenHeader title={quizTitle} />
        <TextField
          label="Nickname"
          name="nickname"
          type="text"
          hint={nicknameHint}
          error={error}
          autoComplete="nickname"
          enterKeyHint="go"
          maxLength={NICKNAME_MAX_LENGTH}
          readOnly={pending || blocked}
          value={nickname}
          onChange={(event) => {
            setNickname(event.target.value)
            setLocalError(undefined)
            setSubmitted(false)
            setDismissed(room.error)
          }}
        />
        <Button
          type="submit"
          size="lg"
          pending={pending}
          disabled={blocked || room.status !== 'open'}
        >
          {pending ? 'Joining…' : 'Join game'}
        </Button>
      </form>
      {blocked || room.status === 'reconnecting' ? <OtherCodeLink /> : null}
    </>
  )
}
