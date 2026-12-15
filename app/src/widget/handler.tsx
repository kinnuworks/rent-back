import type { WidgetTaskHandlerProps } from 'react-native-android-widget'
import { PantryWidget } from './PantryWidget.tsx'
import { loadPantry, savePantry, summarize } from './pantry.ts'
import { gradeWallet } from '../core/run.ts'
import { spamAlert } from '../core/alert.ts'
import { postAlert } from './notify.ts'

export async function widgetTaskHandler({ widgetAction, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return
  const prev = await loadPantry()
  renderWidget(<PantryWidget p={prev} />)
  if (!prev) return
  try {
    const r = await gradeWallet(prev.wallet)
    const next = summarize(prev.wallet, prev.mine, r.grades, prev)
    await savePantry(next)
    renderWidget(<PantryWidget p={next} />)
    const alert = spamAlert(next)
    if (alert) await postAlert(alert).catch(() => {})
  } catch (e) {
    renderWidget(<PantryWidget p={prev} error={String((e as Error)?.message ?? e)} />)
  }
}
