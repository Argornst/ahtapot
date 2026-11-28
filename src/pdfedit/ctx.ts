import { createContext, useContext } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { FieldValue, TextStyle } from '../../shared/pdfedit'
import type { Obj, PageEntry, ShapeKind, Tool } from './model'
import type { FormField, PageInfo, TextLine } from './pdf'

export interface Snap {
  pages: PageEntry[]
  objs: Obj[]
  form: Record<string, FieldValue>
}

export interface Placing {
  src: string
  /** Puan */
  w: number
  h: number
  sig?: boolean
}

export interface ShapeStyle {
  stroke: string
  fill: string | null
  width: number
}

export interface EditorCtx {
  pdf: PDFDocumentProxy
  infos: PageInfo[]
  snap: Snap
  tool: Tool
  shape: ShapeKind
  selected: string | null
  editing: string | null
  placing: Placing | null
  /** CSS pikseli / puan */
  scale: number
  showFields: boolean
  textStyle: TextStyle
  pen: { color: string; width: number }
  shapeStyle: ShapeStyle
  marker: string
  white: string
  fields: Record<number, FormField[]>
  lines: Record<number, TextLine[]>
  needLines(src: number): void
  needFields(src: number): void
  select(id: string | null): void
  setEditing(id: string | null): void
  setTool(t: Tool): void
  add(o: Obj | Obj[], then?: 'select' | 'edit'): void
  /** Sürükleme gibi canlı değişikliklerin başı/sonu: arada geçmişe yazılmaz */
  begin(): void
  live(fn: (objs: Obj[]) => Obj[]): void
  end(): void
  update(id: string, fn: (o: Obj) => Obj | null): void
  startLineEdit(entry: PageEntry, line: TextLine, canvas: HTMLCanvasElement | null, k: number): void
  setField(name: string, v: FieldValue): void
  fieldCheckpoint(): void
  place(entry: PageEntry, x: number, y: number): void
}

export const Ctx = createContext<EditorCtx | null>(null)
export const useEd = () => useContext(Ctx)!
