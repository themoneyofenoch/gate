// say — one line per rule, and a red line says what should be true.
//
//   say(ok, 'block ends the pair for both', '403 blocked and chat gone', status + ' ' + gone)
//   ✅ block ends the pair for both
//   ❌ block ends the pair for both — expected 403 blocked and chat gone, got 201 chat still there
//
// The queue copies the red line word for word, so a Bot knows what to make
// true without reading the check.
export function say(ok, name, expected, got) {
  if (ok) {
    console.log('✅ ' + name)
    return
  }
  console.log(
    '❌ ' + name + ' — expected ' + (expected || 'it to work') + ', got ' + (got || 'nothing said'),
  )
}
