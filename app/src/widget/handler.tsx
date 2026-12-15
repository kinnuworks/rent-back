import type { WidgetTaskHandlerProps } from 'react-native-android-widget'
import { PantryWidget } from './PantryWidget.tsx'
import { loadPantry } from './pantry.ts'
import { refreshPantry } from './refresh.ts'
import { spamAlert } from '../core/alert.ts'
import { postAlert } from './notify.ts'

export async function widgetTaskHandler({ widgetAction, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return
  const prev = await loadPantry()
  renderWidget(<PantryWidget p={prev} />)
  if (!prev) return
  try {
    const next = await refreshPantry(prev)
    renderWidget(<PantryWidget p={next} />)
    const alert = spamAlert(next)
    if (alert) await postAlert(alert).catch(() => {})
  } catch (e) {
    renderWidget(<PantryWidget p={prev} error={String((e as Error)?.message ?? e)} />)
  }
}
