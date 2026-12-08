import { useCallback, useEffect, useRef, useState } from 'react'
import type { domain } from '../wailsjs/go/models'
import { DocumentStage } from './components/canvas/DocumentStage'
import { StudioToolbar } from './components/layout/StudioToolbar'
import { TopHeaderBar } from './components/layout/TopHeaderBar'
import { useSettings } from './hooks/useSettings'
import { useViewportZoom } from './hooks/useViewportZoom'
import { ChoosePDF, DefaultSettings, OpenPDF, OpenSample, Samples, errorMessage, watchFileDrops } from './services/bridge'
import './styles/tokens.css'

export default function App() {
  const [doc, setDoc] = useState<domain.StudioDocument | null>(null)
  const [samples, setSamples] = useState<domain.SampleDescriptor[]>([])
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const loading = useRef(false)
  const booted = useRef(false)
  const { settings, setSettings } = useSettings()
  const { viewport, zoom, step, reset, fitWidth } = useViewportZoom()

  const load = useCallback(async (action: () => Promise<domain.StudioDocument | null>) => {
    if (loading.current) return
    loading.current = true
    setBusy(true)
    setError('')
    try {
      const loaded = await action()
      if (loaded) {
        setPage(1)
        setDoc(loaded)
      }
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      loading.current = false
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (booted.current) return
    booted.current = true
    void load(async () => {
      const [examples, defaults] = await Promise.all([Samples(), DefaultSettings()])
      setSamples(examples)
      setSettings(defaults)
      return examples.length ? OpenSample(examples[0].id) : null
    })
  }, [load, setSettings])

  useEffect(() => {
    const stop = watchFileDrops((paths) => {
      setDragging(false)
      if (paths.length > 1) {
        setError('Drop one PDF at a time.')
      } else if (paths.length === 1) {
        void load(() => OpenPDF(paths[0]))
      }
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
  }, [load])

  const open = () => void load(async () => {
    const path = await ChoosePDF()
    return path ? OpenPDF(path) : null
  })

  return (
    <div className="studio-shell">
      <TopHeaderBar title={doc?.title} settings={settings} onSettingsChange={setSettings} />
      <StudioToolbar busy={busy} page={page} pageCount={doc?.pages.length ?? 0}
        zoom={zoom} samples={samples} onOpen={open} onSample={(id) => void load(() => OpenSample(id))}
        onStep={step} onReset={reset} onFit={() => fitWidth(doc?.pages[page - 1]?.widthPt ?? 0)} />
      <DocumentStage doc={doc} viewport={viewport} zoom={zoom} busy={busy} onPageChange={setPage} />

      {doc && busy && <div className="opening-status" role="status">Opening PDF…</div>}
      {error && (
        <div className="error-toast" role="alert">
          <div><strong>Could not open PDF</strong><span>{error}</span></div>
          <button className="control icon-button" aria-label="Dismiss error" onClick={() => setError('')}>×</button>
        </div>
      )}
      {dragging && <div className="drop-overlay" aria-hidden="true"><div>Drop a PDF to open</div></div>}
    </div>
  )
}
