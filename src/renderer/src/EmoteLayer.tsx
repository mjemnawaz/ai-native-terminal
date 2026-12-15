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
}

const GLYPH = { waiting: '❓', done: '✅' } as const

/**
 * A small burst of floating emotes, like reactions sent to a streamer. The source workspace's
 * emoji brackets the glyph so you can see where the alert came from.
 */
export function makeEmotes(
  kind: 'waiting' | 'done',
  workspaceEmoji: string,
  color?: string
): Emote[] {
  return [workspaceEmoji, GLYPH[kind], workspaceEmoji].map((emoji, i) => ({
    id: crypto.randomUUID(),
    emoji,
    color,
    left: 70 + Math.random() * 18,
    drift: Math.round((Math.random() - 0.5) * 70),
    delay: i * 140
  }))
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
      {emotes.map((e) => (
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
      ))}
    </div>
  )
}
