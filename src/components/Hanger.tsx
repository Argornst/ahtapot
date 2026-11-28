import { memo, useEffect, useRef, useState, type CSSProperties } from 'react'
import type { LineItem } from '../../shared/types'
import { cardWidth, hashOf, kindLabel, linkParts, pinColorOf, tiltOf, timeAgo } from '../lib'
import { Clothespin } from './Clothespin'

export const PIN_TOP = 14 // ipin mandala değdiği nokta (mandalın tepesinden)
const CARD_OFFSET = 30 // kartın mandalın tepesine göre başladığı yer

interface Props {
  item: LineItem
  height: number
  dy: number
  swing: 0 | 1 | null
  fresh: boolean
  delay: number
  copied: boolean
  origin: 'left' | 'center' | 'right'
  onCopy(id: string): void
  /** Ctrl ile tıklama: seçime ekle/çıkar · Shift ile tıklama: aralık seç */
  onSelect?(id: string, mode: 'toggle' | 'range'): void
  selected?: boolean
  focused?: boolean
  /** Klavyeyle seçmek için 1–9 rozeti */
  badge?: number
}

const GOLD_PIN = { a: '#ffe08a', b: '#dd9e1d' }

const HOLD_MS = 550

function HangerImpl({ item, height, dy, swing, fresh, delay, copied, origin, onCopy, onSelect, selected, focused, badge }: Props) {
  const api = window.mandal
  const w = cardWidth(item, height)
  const pin = item.pinned ? GOLD_PIN : pinColorOf(item.id)
  const [hover, setHover] = useState(false)
  const [pressing, setPressing] = useState(false)
  const holdTimer = useRef<number | null>(null)
  const held = useRef(false)
  const start = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => () => clearHold(), [])

  function clearHold() {
    if (holdTimer.current) window.clearTimeout(holdTimer.current)
    holdTimer.current = null
    setPressing(false)
  }

  const style = {
    '--dy': `${dy}px`,
    '--tilt': `${tiltOf(item.id)}deg`,
    '--delay': `${delay}ms`,
    width: w,
    transformOrigin: `${origin === 'left' ? '20%' : origin === 'right' ? '80%' : '50%'} ${PIN_TOP}px`,
  } as CSSProperties

  const swingClass = fresh ? 'fresh' : swing === null ? '' : swing ? 'swing-a' : 'swing-b'
  const draggableText = (item.kind === 'text' || item.kind === 'link') && !item.truncated

  return (
    <div
      data-hit
      className={`hanger ${swingClass} ${pressing ? 'pressing' : ''} ${selected ? 'selected' : ''} ${focused ? 'focused' : ''}`}
      data-item={item.id}
      style={style}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => {
        setHover(false)
        clearHold()
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        held.current = false
        start.current = { x: e.clientX, y: e.clientY }
        setPressing(true)
        holdTimer.current = window.setTimeout(() => {
          held.current = true
          setPressing(false)
          api.edit(item.id)
        }, HOLD_MS)
      }}
      onPointerMove={(e) => {
        if (!start.current || !holdTimer.current) return
        if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 6) clearHold()
      }}
      onPointerUp={() => clearHold()}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('[data-close]')) return
        if (held.current) {
          held.current = false
          return
        }
        if (onSelect && (e.ctrlKey || e.metaKey)) return onSelect(item.id, 'toggle')
        if (onSelect && e.shiftKey) return onSelect(item.id, 'range')
        onCopy(item.id)
      }}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('[data-close]')) return
        api.open(item.id)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        api.contextMenu(item.id)
      }}
      draggable
      onDragStart={(e) => {
        clearHold()
        if (draggableText && item.text) {
          e.dataTransfer.effectAllowed = 'copy'
          e.dataTransfer.setData('text/plain', item.text)
          if (item.kind === 'link') e.dataTransfer.setData('text/uri-list', linkHref(item.text))
          return
        }
        e.preventDefault()
        api.startDrag(item.id)
      }}
    >
      <div className="pin" style={{ left: '50%' }}>
        <Clothespin a={pin.a} b={pin.b} id={item.id} />
      </div>

      <div className="card-wrap" style={{ marginTop: CARD_OFFSET, height }}>
        {item.kind === 'image' && <ImageCard item={item} />}
        {item.kind === 'video' && <VideoCard item={item} hover={hover} />}
        {item.kind === 'text' && <TextCard item={item} height={height} />}
        {item.kind === 'link' && <LinkCard item={item} height={height} />}

        {selected && (
          <span className="sel-badge" aria-hidden>
            <svg width="11" height="11" viewBox="0 0 12 12">
              <path d="M2.5 6.3L5 8.6l4.6-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        )}
        {badge !== undefined && !selected && <span className="num-badge">{badge}</span>}
        {item.pinned && (
          <span className="pin-badge" title="Sabitlendi: sınır ve otomatik temizlik bu öğeyi silmez">
            <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden>
              <path d="M4.2 1.5h3.6l-.5 3.2 1.9 1.8H2.8l1.9-1.8zM6 6.5V11" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
          </span>
        )}
        <button
          data-close
          className="close-btn"
          title="İpten al"
          onClick={(e) => {
            e.stopPropagation()
            api.remove(item.id)
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
            <path d="M2 2 L8 8 M8 2 L2 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className={`meta ${copied ? 'copied' : ''}`}>
        {copied ? 'Kopyalandı' : `${kindLabel(item)} · ${timeAgo(item.createdAt)}${item.collection ? ` · ${item.collection}` : ''}`}
      </div>
    </div>
  )
}

export const Hanger = memo(HangerImpl)

function linkHref(text: string) {
  const t = text.trim()
  return /^https?:\/\//i.test(t) ? t : `https://${t}`
}

function ImageCard({ item }: { item: LineItem }) {
  return (
    <div className="card frame">
      {item.thumbUrl ? (
        <img src={item.thumbUrl} alt="" draggable={false} className="h-full w-full rounded-[5px] object-cover" />
      ) : (
        <div className="h-full w-full rounded-[5px] bg-slate-200" />
      )}
    </div>
  )
}

function VideoCard({ item, hover }: { item: LineItem; hover: boolean }) {
  return (
    <div className="card frame">
      <div className="relative h-full w-full overflow-hidden rounded-[5px] bg-slate-900">
        {hover && item.fileUrl ? (
          <video src={item.fileUrl} muted autoPlay loop playsInline className="h-full w-full object-cover" />
        ) : item.thumbUrl ? (
          <img src={item.thumbUrl} alt="" draggable={false} className="h-full w-full object-cover" />
        ) : item.fileUrl ? (
          <video src={item.fileUrl} muted preload="metadata" className="h-full w-full object-cover" />
        ) : null}
        {!hover && (
          <div className="absolute inset-0 grid place-items-center">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-black/55 ring-1 ring-white/40">
              <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden>
                <path d="M1 1 L11 7 L1 13 Z" fill="white" />
              </svg>
            </div>
          </div>
        )}
        <div className="absolute bottom-1.5 left-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white">
          KAYIT
        </div>
      </div>
    </div>
  )
}

function TextCard({ item, height }: { item: LineItem; height: number }) {
  const text = item.text ?? ''
  const lines = text.replace(/\r/g, '').split('\n')
  const titleIdx = lines.findIndex((l) => l.trim())
  const title = (lines[titleIdx] ?? '').trim()
  const body = lines
    .slice(titleIdx + 1)
    .join('\n')
    .trim()
  const small = height < 120
  const big = height > 170
  return (
    <div className="card note">
      <div className="note-tape" />
      <div className={`note-title ${small ? 'text-[11px]' : big ? 'text-[14px]' : 'text-[12.5px]'}`}>{title}</div>
      {body && (
        <div
          className={`note-body ${small ? 'text-[9.5px]' : big ? 'text-[11.5px]' : 'text-[10.5px]'}`}
          style={{ WebkitLineClamp: small ? 3 : big ? 8 : height < 140 ? 4 : 5 }}
        >
          {body}
        </div>
      )}
      <div className="note-foot">{text.length.toLocaleString('tr-TR')} karakter</div>
    </div>
  )
}

function LinkCard({ item, height }: { item: LineItem; height: number }) {
  const { host, rest } = linkParts(item.text ?? '')
  const hue = hashOf(host) % 360
  const small = height < 120
  return (
    <div className="card link">
      <div className="link-head" style={{ background: `linear-gradient(135deg, hsl(${hue} 70% 62%), hsl(${(hue + 40) % 360} 70% 52%))` }}>
        <div className={`link-letter ${small ? 'h-7 w-7 text-[13px]' : 'h-9 w-9 text-[16px]'}`}>{host.charAt(0).toUpperCase()}</div>
        <svg className="absolute right-2 top-2 opacity-80" width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <path d="M5 2 H12 V9 M12 2 L4.5 9.5 M9.5 12 H2 V4.5" stroke="white" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div className="link-body">
        <div className={`truncate font-semibold text-slate-900 ${small ? 'text-[11px]' : 'text-[12.5px]'}`}>{host}</div>
        <div className={`link-path ${small ? 'text-[9.5px]' : 'text-[10.5px]'}`}>{rest}</div>
      </div>
    </div>
  )
}
