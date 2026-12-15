import { FlexWidget, TextWidget } from 'react-native-android-widget'
import type { Pantry } from './pantry.ts'

const sol = (l: number) => (l / 1e9).toFixed(l >= 1e8 ? 2 : 3)
const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago` }

export function PantryWidget({ p, error }: { p: Pantry | null; error?: string }) {
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ height: 'match_parent', width: 'match_parent', backgroundColor: '#111827', borderRadius: 20, padding: 14, flexDirection: 'column', justifyContent: 'space-between' }}>
      <TextWidget text="Rent Back" style={{ fontSize: 13, color: '#9CA3AF' }} />
      {p ? (
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget text={`${sol(p.lamportsBack)} SOL back`} style={{ fontSize: 26, color: '#FFFFFF', fontWeight: 'bold' }} />
          <TextWidget text={`${p.toClose} to close · ${p.kept} kept${p.spam ? ` · ${p.spam} spam` : ''}`} style={{ fontSize: 13, color: '#D1D5DB' }} />
        </FlexWidget>
      ) : (
        <TextWidget text="Open Rent Back to check a wallet" style={{ fontSize: 15, color: '#FFFFFF' }} />
      )}
      <TextWidget text={error ? `Couldn't refresh: ${error.slice(0, 40)}` : p ? `${p.mine ? 'Your wallet' : 'Sample wallet'} · ${ago(p.at)} · data from CoinGecko` : 'Data from CoinGecko'} style={{ fontSize: 11, color: '#6B7280' }} />
    </FlexWidget>
  )
}
