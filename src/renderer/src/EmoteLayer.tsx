import { useLayoutEffect, useRef } from 'react'

export interface Emote {
  id: string
  emoji: string
  /** Horizontal start position, in % of the pane width. */
  left: number
  /** Sideways drift while floating up, in px. */
  drift: number
  /** Stagger, in ms. */
  delay: number
  /** Optional tab colour (hex) the alert carries, drawn as a glow behind the emote. */
  color?: string
  /** This emote flies into the dock icon of that terminal instead of fading out. */
  flyTo?: string
}

const GLYPH = { waiting: '❓', done: '✅' } as const

/**
 * A small burst of floating emotes, like reactions sent to a streamer. The source workspace's
 * emoji brackets the glyph so you can see where the alert came from.
 */
export function makeEmotes(
  kind: 'waiting' | 'done',
  workspaceEmoji: string,
  color?: string,
  /** Terminal whose dock icon the first emote should land in (omit for none). */
  flyTo?: string
): Emote[] {
  return [workspaceEmoji, GLYPH[kind], workspaceEmoji].map((emoji, i) => ({
    id: crypto.randomUUID(),
    emoji,
    color,
    flyTo: i === 0 ? flyTo : undefined,
    left: 70 + Math.random() * 18,
    drift: Math.round((Math.random() - 0.5) * 70),
    delay: i * 140
  }))
}

const FLIGHT_MS = 1500

/** One emote that rises, then curves into its terminal's dock icon and hands over to it. */
function FlyingEmote({ e, onDone }: { e: Emote; onDone: (id: string) => void }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const from = el.getBoundingClientRect()
    const target = document.querySelector<HTMLElement>(`[data-dock-sid="${e.flyTo}"]`)
    const t = target?.getBoundingClientRect()
    const dx = t ? t.left + t.width / 2 - (from.left + from.width / 2) : e.drift
    const dy = t ? t.top + t.height / 2 - (from.top + from.height / 2) : -170
    const end = t ? { opacity: 1, scale: 0.45 } : { opacity: 0, scale: 1 }
    const anim = el.animate(
      [
        { opacity: 0, transform: 'translate(0, 0) scale(0.5)', offset: 0 },
        {
          opacity: 1,
          transform: 'translate(0, -16px) scale(1.15)',
          offset: 0.14,
          easing: 'ease-out'
        },
        {
          opacity: 1,
          transform: `translate(${e.drift}px, -80px) scale(1.1)`,
          offset: 0.42,
          easing: 'ease-in-out'
        },
        {
          opacity: end.opacity,
          transform: `translate(${dx}px, ${dy}px) scale(${end.scale})`,
          offset: 1
        }
      ],
      { duration: FLIGHT_MS, delay: e.delay, fill: 'both' }
    )
    anim.onfinish = () => onDone(e.id)
    return () => anim.cancel()
  }, [])
  return (
    <span
      ref={ref}
      className={`emote flying ${e.color ? 'colored' : ''}`}
      style={
        {
          left: `${e.left}%`,
          ...(e.color ? { '--emote-color': e.color } : {})
        } as React.CSSProperties
      }
    >
      {e.emoji}
    </span>
  )
}

export default function EmoteLayer({
  emotes,
  onDone
}: {
  emotes: Emote[]
  onDone: (id: string) => void
}) {
  return (
    <div className="emote-layer" aria-hidden="true">
      {emotes.map((e) =>
        e.flyTo ? (
          <FlyingEmote key={e.id} e={e} onDone={onDone} />
        ) : (
          <span
            key={e.id}
            className={`emote ${e.color ? 'colored' : ''}`}
            style={
              {
                left: `${e.left}%`,
                animationDelay: `${e.delay}ms`,
                '--drift': `${e.drift}px`,
                ...(e.color ? { '--emote-color': e.color } : {})
              } as React.CSSProperties
            }
            onAnimationEnd={() => onDone(e.id)}
          >
            {e.emoji}
          </span>
        )
      )}
    </div>
  )
}
