// The lock-screen alert the widget's refresh posts when new spam or unlisted tokens show up in your own wallet.
type PantryLike = { mine: boolean; lamportsBack: number; newSpam?: string[] }

export function spamAlert(p: PantryLike): { title: string; body: string } | null {
  const n = p.newSpam?.length ?? 0
  if (!p.mine || n === 0) return null
  const names = p.newSpam!.slice(0, 3).join(', ') + (n > 3 ? ` and ${n - 3} more` : '')
  const sol = (p.lamportsBack / 1e9).toFixed(p.lamportsBack >= 1e8 ? 2 : 3)
  return {
    title: n === 1 ? 'A spam token just landed in your wallet' : `${n} spam tokens just landed in your wallet`,
    body: `${names}. Tap to close them: ${sol} SOL is waiting.`,
  }
}
