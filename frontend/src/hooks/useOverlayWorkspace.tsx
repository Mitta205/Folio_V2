import { useEffect, useMemo, useRef, useState } from 'react'
import { ApplyOverlays, ExportFinalPDF, ListSignatures } from '../services/bridge'
import { domain } from '../services/bridge'
import { OverlayLayer, translateOverlay } from '../components/canvas/OverlayLayer'
import type { AssetPlacement, OverlayAction } from '../components/canvas/OverlayLayer'
import { defaultOverlayStyle, strokeKind } from '../components/inspector/OverlayFormatPanel'
import type { OverlayStyle, OverlayTool } from '../components/inspector/OverlayFormatPanel'
import { readPlacementImage } from '../components/modals/SignatureModal'
import { numberNotes } from '../components/panels/NotesPanel'
import type { RunDocument } from './useDocument'
import { useWorkspace } from '../store/workspace'
import { isEmbeddedImage, useEmbeddedImages } from './useEmbeddedImages'

export function useOverlayWorkspace(document: domain.DocumentView | null, run: RunDocument,
  report: (reason: unknown) => void, busy: boolean, reviewer: string) {
  const tool = useWorkspace(state => state.overlayTool)
  const setTool = useWorkspace(state => state.setOverlayTool)
  const [selectedID, select] = useState('')
  const [preview, setPreview] = useState<domain.Overlay>()
  const [styles, setStyles] = useState<Partial<Record<OverlayTool, OverlayStyle>>>({})
  const [radius, setRadius] = useState(14)
  const [placement, setPlacement] = useState<AssetPlacement>()
  const [modal, setModal] = useState(false)
  const [signatures, setSignatures] = useState<domain.Signature[]>([])
  const [notice, setNotice] = useState('')
  const imageInput = useRef<HTMLInputElement>(null)
  const fileRequest = useRef(0)
  const id = document?.id, previewID = document?.preview.id
  const images = useEmbeddedImages(document, report)
  const overlays = useMemo(() => (document?.overlays ?? []).filter(item => !isEmbeddedImage(item)), [document?.overlays])
  const { byPage, notes, noteNumbers } = useMemo(() => {
    const byPage = new Map([...images.visible].map(([id, items]) => [id, [...items]]))
    for (const overlay of overlays) {
      const entries = byPage.get(overlay.pageId)
      if (entries) entries.push(overlay)
      else byPage.set(overlay.pageId, [overlay])
    }
    const notes = numberNotes(overlays, document?.pageIds ?? [])
    return { byPage, notes, noteNumbers: new Map(notes.map(({ overlay, number }) => [overlay.id, number])) }
  }, [document?.pageIds, overlays, images.visible])
  const selected = [...byPage.values()].flat().find(overlay => overlay.id === selectedID)
  const style = styles[tool] ?? defaultOverlayStyle(tool)

  const cancelPlacement = () => {
    ++fileRequest.current
    setPlacement(undefined)
    if (imageInput.current) imageInput.current.value = ''
  }
  const reset = () => {
    cancelPlacement()
    setTool('select')
    select('')
    setPreview(undefined)
    setModal(false)
  }
  useEffect(() => { reset() }, [id, previewID])
  useEffect(() => {
    let active = true
    void ListSignatures().then(list => { if (active) setSignatures(list) })
      .catch((reason: unknown) => { if (active) report(reason) })
    return () => { active = false }
  }, [report])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3500)
    return () => window.clearTimeout(timer)
  }, [notice])

  const apply = (action: OverlayAction, updates: domain.Overlay[] = [], removed: string[] = []) => {
    setPreview(undefined)
    if (id && previewID) return run(() => ApplyOverlays(id, previewID, action, updates, removed))
  }
  const remove = () => {
    if (!selected || busy) return false
    apply('delete', [], [selected.id])
    select('')
    return true
  }
  const move = (x: number, y: number) => {
    if (!selected || busy || strokeKind(selected.kind)) return false
    apply('move', [translateOverlay(selected, x, y)])
    return true
  }
  const changeStyle = (patch: Partial<domain.Overlay>) => {
    if (selected) {
      apply(selected.kind === 'note' ? 'note' : 'style', [domain.Overlay.createFrom({ ...selected, ...patch })])
    } else {
      setStyles(current => ({ ...current, [tool]: { ...style, ...patch } }))
    }
  }
  const changeTool = (next: OverlayTool) => {
    reset()
    if (next === 'signature') setModal(true)
    else if (next === 'image') imageInput.current?.click()
    else setTool(next)
  }
  const loadImage = async (file: File) => {
    const request = ++fileRequest.current
    try {
      const { url, ratio } = await readPlacementImage(file)
      if (request === fileRequest.current) {
        setPlacement({ kind: 'image', url, ratio })
        setTool('image')
      }
    } catch (reason) { if (request === fileRequest.current) report(reason) }
  }
  const exportPDF = () => {
    if (id) void run(async () => {
      if (await ExportFinalPDF(id)) setNotice('PDF exported.')
      return null
    })
  }

  return {
    tool, style, radius, setRadius, selected, select, setPreview, changeTool, changeStyle, remove, move, modal, notice,
    closeModal: () => setModal(false),
    signatures,
    removeSignature: (id: string) => setSignatures(list => list.filter(signature => signature.id !== id)),
    placeSignature: (signature: domain.Signature) => {
      setModal(false)
      setSignatures(list => list.some(saved => saved.id === signature.id) ? list : [...list, signature])
      setPlacement({ kind: 'signature', url: signature.image, ratio: signature.aspectRatio })
      setTool('signature')
    },
    reset, placement, notes, exportPDF, byPage, imageEdits: images.edits,
    cancel: () => { cancelPlacement(); setTool('select') },
    imagePicker: <input ref={imageInput} type="file" accept=".png,.jpg,.jpeg,.webp" hidden aria-label="Insert image"
      onChange={event => {
        const file = event.target.files?.[0]
        if (file) void loadImage(file)
        event.target.value = ''
      }} />,
    render: (index: number, zoom: number, active: boolean) => {
      const page = document?.preview.pages[index], pageID = document?.pageIds[index]
      if (!page || !pageID) return null
      return <OverlayLayer pageID={pageID} page={page} zoom={zoom} overlays={byPage.get(pageID) ?? []}
        tool={active ? tool : undefined} style={style} selected={selectedID} preview={preview} noteNumbers={noteNumbers}
        author={reviewer} placement={placement} radius={radius} busy={busy} select={select} apply={apply}
        selectInserted={id => { cancelPlacement(); setTool('select'); select(id) }} />
    },
  }
}
