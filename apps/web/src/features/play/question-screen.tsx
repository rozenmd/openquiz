import type { PlayerQuestionView } from '@openquiz/shared'
import { useState } from 'react'
import { AnswerTiles, Countdown, ScreenHeader } from '../../components/ui'
import type { RoomConnectionSnapshot } from '../../lib/use-room-connection'

import './player.css'

interface QuestionProps {
  readonly view: PlayerQuestionView
  readonly room: RoomConnectionSnapshot
  readonly connected: boolean
}

interface Attempt {
  readonly choice: number
  readonly priorError: RoomConnectionSnapshot['error']
}

export function QuestionScreen({ view, room, connected }: QuestionProps) {
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [sendFailed, setSendFailed] = useState(false)
  const [ended, setEnded] = useState(false)
  // Calibrate the device clock on arrival (and again after a rejoin). The
  // server's absolute deadline, not a local decrementing count, owns the round.
  const [clockOffset] = useState(() => Date.now() - view.serverTime)
  const deadline = view.endsAt + clockOffset
  const error = room.error === attempt?.priorError ? null : room.error
  const closed =
    error?.code === 'question_closed' ||
    error?.code === 'wrong_phase' ||
    error?.code === 'wrong_question'
  const confirmed = view.answered || error?.code === 'answer_already_submitted'
  // Don't resurrect a rejected command if a later, unrelated view clears
  // the connection error. A new tap must create a new attempt.
  if (attempt !== null && error !== null && !closed && !confirmed) {
    setAttempt(null)
    setSendFailed(true)
  }
  const pending = !confirmed && attempt !== null && error === null
  const selected = view.chosenChoiceIndex ?? (pending ? attempt?.choice : null)
  const locked = !connected || ended || closed || confirmed || pending
  const failed = sendFailed || (error !== null && !closed && !confirmed)
  const status = confirmed
    ? 'Answer locked in'
    : pending
      ? 'Sending answer…'
      : closed
        ? 'Answers are closed'
        : failed
          ? 'Could not send your answer. Tap to try again.'
          : ''

  function choose(id: string) {
    if (locked || Date.now() >= deadline) {
      return
    }
    const choice = Number(id)
    setAttempt({ choice, priorError: room.error })
    setSendFailed(false)
    try {
      if (
        room.send({
          type: 'player.answer',
          questionIndex: view.question.index,
          choiceIndex: choice,
        })
      ) {
        return
      }
    } catch {
      // The browser can close the socket between the status check and send.
    }
    setAttempt(null)
    setSendFailed(true)
  }

  return (
    <section className="player-question flex flex-1 flex-col gap-3">
      <div className="player-prompt flex flex-col gap-3">
        <ScreenHeader
          title={view.question.text}
          eyebrow={`Question ${view.question.number} of ${view.questionCount}`}
        />
        {/* Countdown adds an end announcement. Keep its line free from the start. */}
        <div className="min-h-24">
          <Countdown
            endsAt={deadline}
            totalMs={view.question.timeLimitSeconds * 1000}
            onEnd={() => setEnded(true)}
          />
        </div>
      </div>
      <AnswerTiles
        choices={view.question.choices.map((c) => ({ id: String(c.index), label: c.text }))}
        layout="phone"
        className="flex-1 auto-rows-fr select-none"
        onSelect={choose}
        disabled={locked}
        selectedId={selected === null || selected === undefined ? null : String(selected)}
      />
      <p role="status" className="min-h-6 text-center text-body sm:text-small font-semibold">
        {status}
      </p>
    </section>
  )
}
