import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  ChoosePDF, DeleteDraft, ExtractPages, GoToHistory, ListDrafts, MergePDF, OpenDraft, OpenPDF,
  PageAction, RenameDocument, SaveDraft,
} from '../services/bridge'
import { domain } from '../services/bridge'
import type { storage } from '../services/bridge'
import { errorMessage, watchFileDrops } from '../services/bridge'
import { useTranslation } from './useSettings'

export type PageOperation = 'blank' | 'delete' | 'duplicate' | 'reorder' | 'rotate-left' | 'rotate-right'
export type RunDocument = (
  action: () => Promise<domain.DocumentView | null>, switching?: boolean,
) => Promise<void>

export function useDocument(autosaveMS: number) {
  const t = useTranslation()
  const [document, setDocument] = useState<domain.DocumentView | null>(null)
  const [drafts, setDrafts] = useState<storage.DraftInfo[]>([])
  const [busy, setBusy] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [notice, setNotice] = useState('')
  const [failedSave, setFailedSave] = useState('')
  const locked = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const draftRequest = useRef(0)

  const report = useCallback((reason: unknown) => {
    const message = errorMessage(reason)
    toast.error(message, { id: `folio-operation-${message}` })
  }, [])
  const refreshDrafts = useCallback(async () => {
    const request = ++draftRequest.current
    try {
      const recent = await ListDrafts()
      if (request === draftRequest.current) setDrafts(recent)
      return recent
    } catch (reason) {
      report(reason)
      return []
    }
  }, [report])

  const run: RunDocument = useCallback(async (action, replace = false) => {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    if (replace) {
      window.clearTimeout(timer.current)
      setSwitching(true)
    }
    try {
      const result = await action()
      if (result) {
        setDocument(result)
        setFailedSave('')
      }
      if (replace) await refreshDrafts()
    } catch (reason) {
      report(reason)
    } finally {
      locked.current = false
      setBusy(false)
      setSwitching(false)
    }
  }, [refreshDrafts, report])

  const autosave = useCallback(async (snapshot: domain.DocumentView) => {
    try {
      await SaveDraft(snapshot.id)
      setDocument((current) => current === snapshot ? domain.DocumentView.createFrom({ ...current, dirty: false }) : current)
      setFailedSave('')
      await refreshDrafts()
    } catch (reason) {
      setFailedSave(snapshot.id)
      report(reason)
    }
  }, [refreshDrafts, report])

  useEffect(() => {
    if (!document?.dirty || switching) return
    timer.current = window.setTimeout(() => void autosave(document), autosaveMS)
    return () => window.clearTimeout(timer.current)
  }, [autosave, autosaveMS, document, switching])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 3500)
    return () => window.clearTimeout(timeout)
  }, [notice])

  useEffect(() => {
    const stop = watchFileDrops((paths) => {
      setDragging(false)
      if (paths.length > 1) report(t('Drop one PDF at a time.', 'Sleep één PDF tegelijk hierheen.'))
      else if (paths.length === 1) void run(() => OpenPDF(paths[0]), true)
    })
    const enter = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      setDragging(true)
    }
    const leave = (event: DragEvent) => {
      if (event.relatedTarget === null) setDragging(false)
    }
    const drop = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
      setDragging(false)
    }
    window.addEventListener('dragover', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      stop()
      window.removeEventListener('dragover', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [report, run, t])

  const open = () => void run(async () => {
    const path = await ChoosePDF()
    return path ? OpenPDF(path) : null
  }, true)

  const active = (action: (id: string) => Promise<domain.DocumentView | null>) => {
    if (document) void run(() => action(document.id))
  }
  const goTo = (index: number) => {
    if (document && index >= 0 && index < document.history.entries.length && index !== document.history.index) {
      active((id) => GoToHistory(id, index))
    }
  }
  const extract = (ids: string[]) => active(async (id) => {
    if (await ExtractPages(id, ids)) setNotice(t('Selected pages saved.', 'Geselecteerde pagina’s opgeslagen.'))
    return null
  })

  return {
    document, drafts, busy, dragging, notice, run, report, open, goTo, extract, refreshDrafts,
    undo: () => goTo((document?.history.index ?? 0) - 1),
    redo: () => goTo((document?.history.index ?? 0) + 1),
    openDraft: (id: string) => void run(() => OpenDraft(id), true),
    deleteDraft: (id: string) => void run(async () => {
      await DeleteDraft(id)
      await refreshDrafts()
      return null
    }),
    editPages: (operation: PageOperation, ids: string[] = []) => active((id) => PageAction(id, operation, ids)),
    merge: () => active(MergePDF),
    rename: (title: string) => active((id) => RenameDocument(id, title)),
    save: () => {
      if (!document || busy) return
      window.clearTimeout(timer.current)
      setFailedSave('')
      void autosave(document)
    },
    saveStatus: document?.dirty
      ? failedSave === document.id ? t('Save failed', 'Opslaan mislukt') : t('Saving…', 'Opslaan…')
      : drafts.some((draft) => draft.id === document?.id) ? t('Saved', 'Opgeslagen') : undefined,
  }
}
