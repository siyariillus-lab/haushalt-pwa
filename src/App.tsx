import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FileText, Settings, ShoppingCart } from 'lucide-react'
import { ShoppingTab } from './tabs/ShoppingTab'
import { EntriesTab } from './tabs/EntriesTab'
import { SettingsSheet } from './components/SettingsSheet'
import { UIProvider } from './components/ui'
import { db } from './lib/db'
import { summarizeDeadlines } from './lib/dates'

type Tab = 'einkauf' | 'belege'

export default function App() {
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('tab') === 'belege' ? 'belege' : 'einkauf'))
  const [settingsOpen, setSettingsOpen] = useState(false)
  const openCount = useLiveQuery(() => db.shoppingItems.where('done').equals(0).count(), [])
  const entries = useLiveQuery(() => db.entries.toArray(), [])
  const warn = entries ? summarizeDeadlines(entries) : { soon: 0, overdue: 0 }

  const select = (t: Tab) => {
    setTab(t)
    localStorage.setItem('tab', t)
    document.getElementById('main')?.scrollTo({ top: 0 })
  }

  return (
    <UIProvider>
      <div className="flex h-dvh flex-col px-safe">
        <header className="pt-safe flex-none border-b border-line bg-bg">
          <div className="flex h-16 items-center justify-between pr-1 pl-4">
            <h1 className="text-xl font-bold tracking-tight">{tab === 'einkauf' ? 'Einkauf' : 'Quittungen & Abos'}</h1>
            <button
              aria-label="Einstellungen"
              onClick={() => setSettingsOpen(true)}
              className="grid size-14 place-items-center rounded-full text-muted active:bg-white/10 active:text-white"
            >
              <Settings className="size-7" />
            </button>
          </div>
        </header>

        <main id="main" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {tab === 'einkauf' ? <ShoppingTab /> : <EntriesTab />}
        </main>

        <nav className="pb-safe flex-none border-t border-line bg-surface" aria-label="Hauptnavigation">
          <div className="grid h-[68px] grid-cols-2">
            <TabButton active={tab === 'einkauf'} onClick={() => select('einkauf')} label="Einkauf" badge={openCount || 0}>
              <ShoppingCart className="size-7" />
            </TabButton>
            <TabButton
              active={tab === 'belege'}
              onClick={() => select('belege')}
              label="Quittungen & Abos"
              badge={warn.soon + warn.overdue}
              badgeTone={warn.overdue ? 'red' : 'amber'}
            >
              <FileText className="size-7" />
            </TabButton>
          </div>
        </nav>
      </div>
      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </UIProvider>
  )
}

function TabButton({
  active,
  onClick,
  label,
  badge,
  badgeTone = 'accent',
  children,
}: {
  active: boolean
  onClick: () => void
  label: string
  badge: number
  badgeTone?: 'accent' | 'red' | 'amber'
  children: React.ReactNode
}) {
  const tone = badgeTone === 'red' ? 'bg-red-500 text-white' : badgeTone === 'amber' ? 'bg-amber-400 text-bg' : 'bg-accent text-bg'
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`relative flex flex-col items-center justify-center gap-0.5 active:bg-white/5 ${active ? 'text-accent' : 'text-muted'}`}
    >
      <span className="relative">
        {children}
        {badge > 0 && (
          <span className={`absolute -top-1.5 -right-3 min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-bold ${tone}`}>
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </span>
      <span className="text-[13px] font-semibold">{label}</span>
      {active && <span className="absolute top-0 h-[3px] w-12 rounded-b-full bg-accent" />}
    </button>
  )
}
