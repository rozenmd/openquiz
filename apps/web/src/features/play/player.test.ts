import type { PlayerView } from '@openquiz/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vite-plus/test'
import { playerGame, playerViews } from '../../../e2e/player-scenes'
import { createFakeRoomConnection } from '../../lib/room-connection-fake'
import { blockedReason, codeFromSearch, isNickname, joinProblem } from './join'
import { PlayerRoom } from './player-room'
import { justAhead } from './results'

function renderView(view?: PlayerView) {
  return renderToStaticMarkup(
    createElement(PlayerRoom, {
      game: playerGame,
      createConnection: (options) => createFakeRoomConnection({ ...options, initialView: view }),
    }),
  )
}

describe('joining a game', () => {
  it('reads QR codes without dropping leading zeroes or accepting partial codes', () => {
    expect(codeFromSearch('012345')).toBe('012345')
    expect(codeFromSearch(123_456)).toBe('123456')
    for (const invalid of [12_345, '1234567', 'a23456', ['012345'], null]) {
      expect(codeFromSearch(invalid)).toBeUndefined()
    }
  })
  it('only refuses new seats when a room is full or finished', () => {
    for (const reason of ['room_full', 'game_finished'] as const) {
      const room = { ...playerGame, canJoin: false, joinBlockedReason: reason }
      expect(blockedReason(room, null)).toBe(joinProblem(reason))
      expect(blockedReason(room, 'saved-token')).toBeUndefined()
    }
    for (const phase of ['lobby', 'question', 'reveal', 'leaderboard'] as const) {
      expect(blockedReason({ ...playerGame, phase }, null)).toBeUndefined()
    }
  })
  it('labels the nickname field and checks the same limits as the room', () => {
    const html = renderView()
    expect(html).toContain('Nickname</label>')
    expect(html.toLowerCase()).toContain('autocomplete="nickname"')
    expect(isNickname('x'.repeat(20))).toBe(true)
    expect(isNickname('x'.repeat(21))).toBe(false)
    expect(isNickname('a\tb')).toBe(false)
    expect(isNickname('')).toBe(false)
  })
})

describe('player views', () => {
  it('confirms the nickname without rendering the private seat token', () => {
    const html = renderView(playerViews.lobby)
    expect(html).toContain('You’re in, Nova')
    expect(html).toContain('Waiting for the host')
    expect(html).not.toContain(playerViews.lobby.playerToken)
  })
  it('presents the question and a named button for each choice, without a key', () => {
    const html = renderView(playerViews.question)
    expect(html).toContain('Question 2 of 5')
    expect(html).toContain('role="timer"')
    for (const choice of playerViews.question.question.choices) {
      expect(html).toContain(choice.text)
    }
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(4)
    expect(html).not.toContain('Correct answer')
  })
  it('shows the confirmed choice and waits instead of offering a second answer', () => {
    const html = renderView(playerViews.confirmed)
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
    expect(html).toContain('Answer locked in')
  })
  it.each([
    [playerViews.correct, 'Correct!'],
    [playerViews.wrong, 'Not quite'],
    [playerViews.noAnswer, 'No answer'],
  ] as const)(
    'distinguishes each reveal and displays awarded points, rank and score',
    (view, label) => {
      const html = renderView(view)
      expect(html).toContain(label)
      expect(html).toContain(`+${view.pointsAwarded}`)
      expect(html).toContain('Correct answer')
      expect(html).toContain('Your rank')
      expect(html).toContain('Your score')
    },
  )
  it('uses the room rank and score; only names the seat immediately ahead', () => {
    const html = renderView(playerViews.leaderboard)
    expect(html).toContain('>2</td>')
    expect(html).toContain('1,480')
    expect(html).toContain('Just ahead and you')
    expect(html).toContain('Cleo')
    const [top] = playerViews.leaderboard.leaderboard
    if (top === undefined) {
      throw new Error('missing test leader')
    }
    expect(justAhead([top, { ...top, playerId: 'tied' }], 3)).toBe(top)
    expect(justAhead([top], 4)).toBeUndefined()
    expect(justAhead([top], 1)).toBeUndefined()
  })
  it('ends on the player’s final standing and a route to a new game', () => {
    const html = renderView(playerViews.final)
    expect(html).toContain('Final results')
    expect(html).toContain('>2</td>')
    expect(html).toContain('1,480')
    expect(html).toContain('Join another game')
  })
})
