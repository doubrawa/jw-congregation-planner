import { AppShell } from './app/AppShell'
import type { AppState } from './app/context'
import { AppProvider } from './app/store'
import { ZettelFrage } from './login/ZettelFrage'

/**
 * `start` liefert den ersten Zustand. Die App selbst startet leer
 * (`initialState`); nur die Entwicklerseite gibt ihren Demo-Bestand mit.
 */
function App({ start }: { start?: () => AppState }) {
  return (
    <AppProvider start={start}>
      <AppShell />
      {/* Neben der Hülle: Die Frage übersteht den Wechsel des Kontos. */}
      <ZettelFrage />
    </AppProvider>
  )
}

export default App
