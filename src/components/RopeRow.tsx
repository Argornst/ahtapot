import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { LineItem } from '../../shared/types'
import { ropeY, ROPE_Y } from '../lib'
import { Hanger, PIN_TOP } from './Hanger'
import { Rope } from './Rope'

type Origin = 'left' | 'center' | 'right'

interface Props {
  items: LineItem[]
  itemH: number
  swing: 0 | 1 | null
  fresh: string[]
  copied: string | null
  selection: Set<string>
  cursor: string | null
  showBadges: boolean
  label?: string
  empty?: React.ReactNode
  onCopy(id: string): void
  onSelect(id: string, mode: 'toggle' | 'range'): void
}

/** Bir ip: yatay kaydırılabilir, öğeler ipin sarkmasına göre asılı. */
export function RopeRow({ items, itemH, swing, fresh, copied, selection, cursor, showBadges, label, empty, onCopy, onSelect }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const raf = useRef(0)
  const [width, setWidth] = useState(window.innerWidth)
  const [layout, setLayout] = useState<{ dy: Record<string, number>; origin: Record<string, Origin> }>({ dy: {}, origin: {} })

  const recompute = useCallback(() => {
    const sc = scroller.current
    if (!sc) return
    const W = sc.clientWidth || window.innerWidth
    const dy: Record<string, number> = {}
    const origin: Record<string, Origin> = {}
    sc.querySelectorAll<HTMLElement>('[data-id]').forEach((el) => {
      const cx = el.offsetLeft - sc.scrollLeft + el.offsetWidth / 2
      const id = el.dataset.id!
      dy[id] = Math.round((ropeY(cx, W) - ROPE_Y) * 10) / 10
      origin[id] = cx < 150 ? 'left' : cx > W - 150 ? 'right' : 'center'
    })
    setLayout({ dy, origin })
  }, [])

  useLayoutEffect(recompute, [items, width, itemH, recompute])

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Klavyeyle seçilen öğe görünür kalsın
  useEffect(() => {
    if (!cursor) return
    const el = scroller.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(cursor)}"]`)
    el?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
  }, [cursor])

  return (
    <div className="rope-row" style={{ height: ROPE_Y + 30 + itemH + 52 }}>
      <Rope width={width} />
      {label && <div className="rope-label">{label}</div>}
      <div
        ref={scroller}
        className="scroller"
        onScroll={() => {
          cancelAnimationFrame(raf.current)
          raf.current = requestAnimationFrame(recompute)
        }}
        onWheel={(e) => {
          const sc = scroller.current
          if (sc && Math.abs(e.deltaY) > Math.abs(e.deltaX)) sc.scrollLeft += e.deltaY
        }}
      >
        <div className="track" style={{ paddingTop: ROPE_Y - PIN_TOP }}>
          {items.map((it, i) => (
            <div key={it.id} data-id={it.id} className="slot">
              <Hanger
                item={it}
                height={itemH}
                dy={layout.dy[it.id] ?? 0}
                origin={layout.origin[it.id] ?? 'center'}
                swing={swing}
                fresh={fresh.includes(it.id)}
                delay={Math.min(i * 30, 480)}
                copied={copied === it.id}
                onCopy={onCopy}
                onSelect={onSelect}
                selected={selection.has(it.id)}
                focused={cursor === it.id}
                badge={showBadges && i < 9 ? i + 1 : undefined}
              />
            </div>
          ))}
          {!items.length && empty}
          <div className="tail" />
        </div>
      </div>
    </div>
  )
}
