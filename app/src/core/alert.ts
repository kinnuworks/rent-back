// The lock-screen alert the widget's refresh posts when new spam or unlisted tokens show up in your own wallet.
type PantryLike = { mine: boolean; lamportsBack: number; newSpam?: string[] }

// Spam tokens often put a phishing link in their name; it must never reach the lock screen under our app's name.
const LINKY = /(https?:\/\/|www\.|\b[\w-]+\.(io|com|xyz|net|org|app|fun|co|gg|me|so|site|link|click|top)\b|t\.me)/i

function clean(name: string) {
  return LINKY.test(name) ? null : name.replace(/[^\p{L}\p{N} $._-]/gu, '').slice(0, 16).trim() || null
}

export function spamAlert(p: PantryLike): { title: string; body: string } | null {
  const n = p.newSpam?.length ?? 0
  if (!p.mine || n === 0) return null
  const named = p.newSpam!.map(clean).filter((x): x is string => !!x)
  const shown = named.slice(0, 3)
  const rest = n - shown.length
  const names = shown.length ? shown.join(', ') + (rest > 0 ? ` and ${rest} more` : '') : `${n} tokens`
  const sol = (p.lamportsBack / 1e9).toFixed(p.lamportsBack >= 1e8 ? 2 : 3)
  return {
    title: n === 1 ? 'A junk token just landed in your wallet' : `${n} junk tokens just landed in your wallet`,
    body: `${names}: spam or listed on no exchange. Tap to review ${n === 1 ? 'it' : 'them'}${p.lamportsBack > 0 ? `; ${sol} SOL is waiting` : ''}.`,
  }
}
