import { useState } from 'react'
import Terminal from './Terminal'

interface Tab {
  id: string
  name: string
}

let counter = 1
const newTab = (): Tab => ({ id: crypto.randomUUID(), name: `Session ${counter++}` })

export default function App() {
  const [tabs, setTabs] = useState<Tab[]>(() => [newTab()])
  const [activeId, setActiveId] = useState(tabs[0].id)

  const addTab = () => {
    const t = newTab()
    setTabs((prev) => [...prev, t])
    setActiveId(t.id)
  }

  const closeTab = (id: string) => {
    const next = tabs.filter((t) => t.id !== id)
    if (next.length === 0) {
      const t = newTab()
      setTabs([t])
      setActiveId(t.id)
      return
    }
    setTabs(next)
    if (id === activeId) setActiveId(next[next.length - 1].id)
  }

  return (
    <div className="app">
      <div className="tabbar">
        {tabs.map((t) => (
          <div
            key={t.id}
            className={`tab ${t.id === activeId ? 'active' : ''}`}
            onClick={() => setActiveId(t.id)}
          >
            <span>{t.name}</span>
            <button
              className="close"
              onClick={(e) => {
                e.stopPropagation()
                closeTab(t.id)
              }}
              aria-label={`Close ${t.name}`}
            >
              ×
            </button>
          </div>
        ))}
        <button className="add" onClick={addTab} aria-label="New tab">
          +
        </button>
      </div>
      <div className="panes">
        {tabs.map((t) => (
          <Terminal key={t.id} id={t.id} active={t.id === activeId} />
        ))}
      </div>
    </div>
  )
}
