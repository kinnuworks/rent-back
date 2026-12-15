import { FlexWidget, ImageWidget, TextWidget } from 'react-native-android-widget'
import type { Pantry } from './pantry.ts'

const sol = (l: number) => (l / 1e9).toFixed(l >= 1e8 ? 2 : 3)
const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago` }

// Same look as the app: a white Fold-style card, navy ink, Figtree.
const INK = '#20294c'
const INK2 = '#676b89'

export function PantryWidget({ p, error }: { p: Pantry | null; error?: string }) {
  return (
    <FlexWidget clickAction="OPEN_APP" style={{ height: 'match_parent', width: 'match_parent', backgroundColor: '#FFFFFF', borderRadius: 24, padding: 16, flexDirection: 'column', justifyContent: 'space-between' }}>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
        <ImageWidget image={require('../../assets/mark.png')} imageWidth={18} imageHeight={18} radius={5} style={{ marginRight: 6 }} />
        <TextWidget text="Rent Back" style={{ fontSize: 14, color: INK2, fontFamily: 'Figtree-SemiBold' }} />
      </FlexWidget>
      {p ? (
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget text={`${sol(p.lamportsBack)} SOL back`} style={{ fontSize: 30, color: INK, fontFamily: 'Figtree-Bold', letterSpacing: -0.6 }} />
          <TextWidget text={`${p.toClose} to close · ${p.kept} kept${p.spam ? ` · ${p.spam} spam` : ''}`} style={{ fontSize: 14, color: INK, fontFamily: 'Figtree-Medium' }} />
        </FlexWidget>
      ) : (
        <TextWidget text="Open Rent Back to check a wallet" style={{ fontSize: 16, color: INK, fontFamily: 'Figtree-SemiBold' }} />
      )}
      <TextWidget text={error ? `Couldn't refresh: ${error.slice(0, 40)}` : p ? `${p.mine ? 'Your wallet' : 'Sample wallet'} · ${ago(p.at)} · data from CoinGecko` : 'Data from CoinGecko'} style={{ fontSize: 12, color: INK2, fontFamily: 'Figtree-Regular' }} />
    </FlexWidget>
  )
}
