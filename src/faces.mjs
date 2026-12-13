// The ten faces. One file so the page and the lint cannot drift apart.
export const FACES = [
  ['action', 'What she taps', 'every control on every screen'],
  ['reaction', 'What must come back', 'the match, the badge, the other phone'],
  ['system', 'What runs alone', 'order on Discover, who is hidden'],
  ['saving', 'What survives', 'profile, photos, switches, session'],
  ['permission', 'Who may', 'sign-in, block, report, delete, premium gate'],
  ['time', 'What time changes', '7-day return, expiry, midnight reset'],
  ['money', 'What is charged', 'price, purchase, restore, refund'],
  ['words', 'What it says back', 'errors, notices, emails'],
  ['look', 'How it looks', 'layout, colours, safe area, portrait'],
  ['speed', 'How fast', 'open, scroll, send'],
]

export const FACE_NAMES = FACES.map(([face]) => face)
