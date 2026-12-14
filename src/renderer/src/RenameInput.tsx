import { useRef, useState } from 'react'

/** Inline text input: Enter or blur commits, Escape cancels. Commits exactly once. */
export default function RenameInput({
  initial,
  onDone,
  className = 'rename'
}: {
  initial: string
  onDone: (value: string) => void
  className?: string
}) {
  const [value, setValue] = useState(initial)
  const done = useRef(false)
  const finish = (v: string) => {
    if (done.current) return
    done.current = true
    onDone(v)
  }
  return (
    <input
      className={className}
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => finish(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(value)
        if (e.key === 'Escape') finish(initial)
      }}
    />
  )
}
