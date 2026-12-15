// The two lines the home-screen widget shows, kept pure so they can be tested off the phone.
export type WidgetCounts = { lamportsBack: number; toClose: number; kept: number; spam: number; spamLamports?: number }

export const solText = (l: number) => (l > 0 && l < 500_000 ? '<0.001' : (l / 1e9).toFixed(l >= 1e8 ? 2 : 3))

export function widgetLines(p: WidgetCounts) {
  if (p.lamportsBack > 0)
    return { headline: `${solText(p.lamportsBack)} SOL back`, detail: `${p.toClose} to close · ${p.kept} kept${p.spam ? ` · ${p.spam} spam` : ''}` }
  // Unlisted spam waits for the owner to tick it (LP and vault tokens look the same), so it adds nothing to the total yet.
  if (p.spam > 0)
    return { headline: `${p.spam} spam to review`, detail: `${solText(p.spamLamports ?? 0)} SOL inside · ${p.kept} kept` }
  return { headline: 'All clean', detail: `${p.kept} kept` }
}
