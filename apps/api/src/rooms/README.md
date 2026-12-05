# Game room semantics

A six-digit code identifies one SQLite-backed game. Players can take a seat in any phase except
final, subject to the room cap. A late joiner starts with zero points: during a question they
can answer using whatever time remains on the original clock; during a reveal or leaderboard
they have no choice or points for the missed question. Known tokens can rejoin even a full
room or the retained final. Retrying a lost initial join with the same token is idempotent.
Disconnecting never frees a seat.

`host.start` opens question 1. `host.advance` closes an open question, moves a reveal to its
leaderboard, or moves that leaderboard to the next question (or final on the last one).
The host sends the phase and question index it rendered in `host.advance.expected`, so a stale
click cannot skip a phase after an alarm or a faster host tab. Older bare advances are still
accepted. `host.end` jumps directly to final, including any answers accepted in the interrupted round.

- Each seat gets one answer per question. The server accepts an answer **before** the stored
  absolute deadline, using its receipt time for `scoreAnswer`. A durable alarm closes the
  window, and a message arriving before a delayed alarm also enforces the deadline. Submitting
  a choice immediately updates the host and that player’s tabs, not every other phone. Phase
  changes reach everyone. Points are not published until the question has closed.
- The room also reveals when every **currently connected seat** has answered. Multiple tabs for
  one token count once. Offline players and anonymous sockets don't hold up this check; if no
  seats are online the timer still runs so someone can reconnect. Host counts include all seats
  and all accepted answers, including players who have since disconnected.
- Leaderboards include offline players, ordered by descending score, then by normalized nickname
  (SQLite binary order). Equal scores share a competition rank, e.g. `1, 1, 3`.
- Final is read-only and retained for 24 hours. An alarm then closes remaining sockets and
  erases the database. The code cannot be allocated to another game until cleanup completes.
- A rejected connection gets a typed `error` frame followed by application close code `4000`
  (`ROOM_TERMINAL_CLOSE_CODE`); its close reason repeats the error code. This distinguishes an
  unusable room or seat from a transient network failure. Recoverable command errors do not
  close a socket. Unknown room lookups do not create any tables.
