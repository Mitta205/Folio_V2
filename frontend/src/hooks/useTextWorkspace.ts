import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ApplyText, PickTextColor, domain } from '../services/bridge'
import { textKey, type FindMarks } from '../components/canvas/FindReplaceBar'
import { reflowBlock, type TextAction } from '../components/canvas/TextBlockLayer'
import { withTextColor, type ColorTarget } from '../components/inspector/TextFormatPanel'
import type { ToolMode } from '../store/workspace'
import type { useDocument } from './useDocument'
import { useTextPages } from './useTextPages'
import { useAssistantThread } from '../store/assistant'

export function useTextWorkspace(workspace: ReturnType<typeof useDocument>, mode: ToolMode, viewport: RefObject<HTMLElement | null>) {
  const { document, run, report, busy } = workspace
  const preview = document?.preview
  const text = useTextPages(document, report, busy)
  const [selection, select] = useState('')
  const [find, setFind] = useState(0)
  const [marks, setMarks] = useState<FindMarks>({ keys: new Set() })
  const assistantTurns = useAssistantThread(document?.id)
  const assistant = useMemo(() => new Set(assistantTurns.flatMap(turn =>
    turn.result?.edits.map(edit => edit.blockId) ?? [])), [assistantTurns])
  const [picker, setPicker] = useState<ColorTarget>()
  const [sampled, setSampled] = useState('')
  const [recent, setRecent] = useState<string[]>([])
  const [textPreview, setTextPreview] = useState<domain.TextBlock>()
  const pickRequest = useRef(0)
  const pickCommit = useRef(false)
  const selected = text.pages.flat().find(block => textKey(block) === selection)
  const fonts = useMemo(() => [...new Set(text.original?.flat().map(block => block.style.font))], [text.original])

  const cancelPick = () => {
    ++pickRequest.current
    pickCommit.current = false
    setPicker(undefined)
    setSampled('')
  }
  useEffect(() => {
    setTextPreview(undefined)
    cancelPick()
  }, [mode, preview?.id, selection])
  useEffect(() => {
    select('')
    setFind(0)
  }, [document?.id])

  const apply = (action: TextAction, blocks: domain.TextBlock[]) => {
    setTextPreview(undefined)
    if (document && preview) void run(() => ApplyText(document.id, preview.id, action, blocks))
  }
  const style = (block: domain.TextBlock, action: 'style' | 'rotate' = 'style') => apply(action, [reflowBlock(block)])
  const color = (target: ColorTarget, hex: string) => {
    if (!selected) return
    setRecent(current => [hex, ...current.filter(value => value !== hex)].slice(0, 8))
    style(withTextColor(selected, target, hex))
  }
  const pick = (index: number, x: number, y: number, commit: boolean) => {
    if (!picker || !preview || !selected || busy || pickCommit.current) return
    pickCommit.current = commit
    const request = ++pickRequest.current
    void PickTextColor(preview.id, index, x, y).then(hex => {
      if (request !== pickRequest.current) return
      if (commit) { cancelPick(); color(picker, hex) }
      else setSampled(hex)
    }).catch((reason: unknown) => {
      if (request === pickRequest.current) { pickCommit.current = false; report(reason) }
    })
  }
  const navigate = useCallback((key: string, focus = false) => {
    const target = viewport.current?.querySelector<HTMLElement>(`[data-text-key="${CSS.escape(key)}"]`)
    target?.scrollIntoView({ block: 'center', inline: 'nearest' })
    if (focus) target?.focus({ preventScroll: true })
  }, [viewport])

  return {
    ...text, selection, select, selected, find, setFind, setMarks, picker, sampled, recent,
    textPreview, fonts, cancelPick, apply, style, color, pick, navigate,
    marks: { ...marks, assistant },
    pickColor: (target: ColorTarget) => { setSampled(''); setPicker(target) },
    previewStyle: (block: domain.TextBlock) => setTextPreview(reflowBlock(block)),
  }
}
