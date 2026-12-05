import type { HostView } from '@openquiz/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vite-plus/test'
import { createFakeRoomConnection } from '../../lib/room-connection-fake'
import { HostRoom, Unavailable } from './host-room'
import { hostView, joinCode } from './testing/views'

const origin = 'https://quiz.example:8443'
function render(view?: HostView) {
  const connection = createFakeRoomConnection({ joinCode, role: 'host' })
  connection.connect()
  if (view !== undefined) {
    connection.serverView(view)
  }
  return renderToStaticMarkup(createElement(HostRoom, { joinCode, connection, origin }))
}

describe('host room', () => {
  it('waits for an authoritative view even after the socket opens', () => {
    expect(render()).toContain('Connecting…')
    expect(render()).not.toContain('>Start<')
  })

  it('shows the grouped code, local join link, and roster; cannot start empty', () => {
    const view = hostView('lobby')
    const html = render(view)
    expect(html).toContain('>046</span><span>821<')
    expect(html).toContain('0 4 6 8 2 1')
    expect(html).toContain(`${origin}/?code=046821`)
    expect(html).toContain('quiz.example:8443')
    for (const player of view.players) {
      expect(html).toContain(player.nickname)
    }
    expect(html).not.toMatch(/ disabled=""[^>]*>Start</)
    expect(render({ ...view, players: [] })).toMatch(/ disabled=""[^>]*>Start</)
  })

  it('renders the question and all choices without an answer key', () => {
    const view = hostView('question', 2)
    const html = render(view)
    expect(html).toContain('Question 2 of 2')
    expect(html).toContain(view.question.text)
    for (const choice of view.question.choices) {
      expect(html).toContain(choice.text)
    }
    expect(html).toContain('role="timer"')
    expect(html).toContain('3 of 6 answered')
    expect(html).not.toContain('Correct answer')
  })

  it('marks the correct tile and includes votes even for unchosen answers', () => {
    const html = render(hostView('reveal'))
    const tiles = html.match(/<li\b[^>]*>[\s\S]*?<\/li>/g) ?? []
    const correct = tiles.find((tile) => tile.includes('Correct answer'))
    expect(correct).toContain('Saturn')
    expect(correct).toMatch(/>3<span[^>]*> answers/)
    expect(tiles.find((tile) => tile.includes('Neptune'))).toMatch(/>0<span[^>]*> answers/)
    expect(html).toContain('>Next<')
    expect(html).not.toContain('role="timer"')
  })

  it('uses server ranks, including ties, and offers the right advancement', () => {
    const html = render(hostView('leaderboard'))
    expect(html.match(/<td[^>]*>2<\/td>/g)).toHaveLength(2)
    expect(html).not.toContain('>Rank 3<')
    expect(html).toContain('>Next question<')
    expect(render(hostView('leaderboard', 2))).toContain('>Show final results<')
  })

  it('includes every final score and a way back without further commands', () => {
    const view = hostView('final')
    const html = render(view)
    for (const entry of view.leaderboard) {
      expect(html).toContain(entry.nickname)
    }
    expect(html).toContain('Final standings')
    expect(html).toContain('href="/quizzes"')
    expect(html).not.toContain('<button')
  })

  it.each([
    ['game_not_found', 'Room not found'],
    ['forbidden', 'You’re not the host of this game'],
    ['game_finished', 'Game ended'],
  ] as const)('distinguishes %s and preserves the server explanation', (code, title) => {
    const html = renderToStaticMarkup(
      createElement(Unavailable, { code, message: 'From the room.' }),
    )
    expect(html).toContain(title)
    expect(html).toContain('From the room.')
  })
})
