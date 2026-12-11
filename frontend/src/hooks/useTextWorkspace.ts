import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ApplyText, PickTextColor, domain } from '../services/bridge'
import { textKey, type FindMarks } from '../components/canvas/FindReplaceBar'
import { reflowBlock, type TextAction } from '../components/canvas/TextBlockLayer'
import { withTextColor, type ColorTarget } from '../components/inspector/TextFormatPanel'
import type { ToolMode } from '../store/workspace'
import type { useDocument } from './useDocument'
import { useTextPages } from './useTextPages'
import { useNewTextDraft } from './useNewTextDraft'
import { useAssistantThread } from '../store/assistant'

export function useTextWorkspace(workspace: ReturnType<typeof useDocument>, mode: ToolMode, viewport: RefObject<HTMLElement | null>) {
  const { document, run, report, busy } = workspace
  const preview = document?.preview
  const text = useTextPages(document, report)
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
  const fonts = useMemo(() => [...new Map(text.original?.flat().map(({ style }) => [style.rawName || style.font, style])).values()], [text.original])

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

  const documentId = document?.id
  const previewId = preview?.id
  const apply = useCallback((action: TextAction, blocks: domain.TextBlock[]) => {
    setTextPreview(undefined)
    if (documentId && previewId) return run(() => ApplyText(documentId, previewId, action, blocks))
  }, [documentId, previewId, run])
  const commitNewText = useCallback((block: domain.TextBlock) => apply('add', [reflowBlock(block)]), [apply])
  const newText = useNewTextDraft(documentId, !!picker, commitNewText)
  const formatBlock = newText.block && textKey(newText.block) === selection ? newText.block : selected
  const changeNewText = (block: domain.TextBlock) => {
    setTextPreview(undefined)
    newText.change(block)
  }
  const style = (block: domain.TextBlock, action: 'style' | 'rotate' = 'style') => {
    const next = reflowBlock(block)
    if (newText.block && textKey(next) === textKey(newText.block)) changeNewText(next)
    else apply(action, [next])
  }
  const color = (target: ColorTarget, hex: string) => {
    if (!formatBlock) return
    setRecent(current => [hex, ...current.filter(value => value !== hex)].slice(0, 8))
    style(withTextColor(formatBlock, target, hex))
  }
  const pick = (index: number, x: number, y: number, commit: boolean) => {
    if (!picker || !preview || !formatBlock || busy || pickCommit.current) return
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
    ...text, selection, select, selected, formatBlock, find, setFind, setMarks, picker, sampled, recent,
    newText: { ...newText, change: changeNewText },
    textPreview, fonts, cancelPick, apply, style, color, pick, navigate,
    marks: { ...marks, assistant },
    pickColor: (target: ColorTarget) => { setSampled(''); setPicker(target) },
    previewStyle: (block: domain.TextBlock) => setTextPreview(reflowBlock(block)),
  }
}
