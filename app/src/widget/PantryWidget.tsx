import { FlexWidget, ImageWidget, TextWidget } from 'react-native-android-widget'
import type { Pantry } from './pantry.ts'

const sol = (l: number) => (l / 1e9).toFixed(l >= 1e8 ? 2 : 3)
const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago` }

// Same look as the app: a Big Mail panel on black, white ink, Archivo Expanded for the number.
const INK = '#FFFFFF'
const INK2 = '#A1A1A6'
const ORANGE = '#FF9F0A'

export function PantryWidget({ p, error }: { p: Pantry | null; error?: string }) {
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ height: 'match_parent', width: 'match_parent', backgroundColor: '#1C1C1E', borderRadius: 24, padding: 16, flexDirection: 'column', justifyContent: 'space-between' }}>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
        <ImageWidget image={require('../../assets/mark.png')} imageWidth={18} imageHeight={18} radius={5} style={{ marginRight: 6 }} />
        <TextWidget text="Rent Back" style={{ fontSize: 14, color: ORANGE, fontFamily: 'ArchivoExpanded-ExtraBold' }} />
      </FlexWidget>
      {p ? (
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget text={`${sol(p.lamportsBack)} SOL back`} style={{ fontSize: 26, color: INK, fontFamily: 'ArchivoExpanded-ExtraBold' }} />
          <TextWidget text={`${p.toClose} to close · ${p.kept} kept${p.spam ? ` · ${p.spam} spam` : ''}`} style={{ fontSize: 14, color: INK, fontFamily: 'sans-serif-medium', marginTop: 2 }} />
        </FlexWidget>
      ) : (
        <TextWidget text="Open Rent Back to check a wallet" style={{ fontSize: 16, color: INK, fontFamily: 'sans-serif-medium' }} />
      )}
      <TextWidget text={error ? `Couldn't refresh: ${error.slice(0, 40)}` : p ? `${p.mine ? 'Your wallet' : 'Sample wallet'} · ${ago(p.at)} · data from CoinGecko` : 'Data from CoinGecko'} style={{ fontSize: 12, color: INK2, fontFamily: 'sans-serif' }} />
    </FlexWidget>
  )
}
