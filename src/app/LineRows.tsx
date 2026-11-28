import { useEffect, useMemo, useRef, useState } from 'react'
import type { LineItem } from '../../shared/types'
import { Hanger, PIN_TOP } from '../components/Hanger'
import { Rope } from '../components/Rope'
import { cardWidth, ropeY, ROPE_Y } from '../lib'

const PAD = 28
const GAP = 22
const CARD_OFFSET = 30
const META_SPACE = 40

/**
 * Öğeleri ip satırlarına dizer: her satır bir ip, öğeler mandallarla asılı.
 * maxRows verilirse yalnızca o kadar satır gösterilir (ana sayfadaki "son asılanlar" gibi).
 */
export function LineRows({
  items,
  height,
  maxRows,
  fresh,
  copiedId,
  onCopy,
  selection,
  onSelect,
}: {
  items: LineItem[]
  height: number
  maxRows?: number
  fresh: string[]
  copiedId: string | null
  onCopy(id: string): void
  selection?: Set<string>
  onSelect?(id: string, mode: 'toggle' | 'range'): void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const rows = useMemo(() => {
    if (!width) return []
    const out: { item: LineItem; x: number; w: number }[][] = []
    let row: { item: LineItem; x: number; w: number }[] = []
    let x = PAD
    for (const item of items) {
      const w = cardWidth(item, height)
      if (row.length && x + w > width - PAD) {
        out.push(row)
        if (maxRows && out.length >= maxRows) return out
        row = []
        x = PAD
      }
      row.push({ item, x, w })
      x += w + GAP
    }
    if (row.length && (!maxRows || out.length < maxRows)) out.push(row)
    return out
  }, [items, width, height, maxRows])

  const rowHeight = ROPE_Y - PIN_TOP + CARD_OFFSET + height + META_SPACE

  return (
    <div ref={ref} className="ln-rows">
      {rows.map((row, r) => (
        <div key={r} className="ln-row" style={{ height: rowHeight }}>
          <Rope width={width} />
          {row.map(({ item, x, w }) => (
            <div key={item.id} className="slot" style={{ left: x, top: ROPE_Y - PIN_TOP }}>
              <Hanger
                item={item}
                height={height}
                dy={Math.round((ropeY(x + w / 2, width) - ROPE_Y) * 10) / 10}
                origin="center"
                swing={null}
                fresh={fresh.includes(item.id)}
                delay={0}
                copied={copiedId === item.id}
                onCopy={onCopy}
                onSelect={onSelect}
                selected={selection?.has(item.id)}
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
