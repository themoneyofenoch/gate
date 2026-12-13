// The four marks. Ammaniel's words, 2026-12-13.
export const MARKS = {
  broken: '🔴🔴🔴🔴🔴🔴🔴', // a rule, button or system that does not do what it says
  ran: '📣📣📣📣📣📣📣📣', // the gate just ran
  real: '✅ ✅ ✅ ✅', // proved, and the proof has been seen to fail once
  untried: '🟡', // no live check yet — never call this real
}

export function markFor(verdict) {
  return verdict === 'REAL' ? MARKS.real : verdict === 'FAKE' ? MARKS.broken : MARKS.untried
}
