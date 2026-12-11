import { Events } from '@wailsio/runtime'
import '../../bindings/events'

export {
  ApplyAssistantEdits, ApplyOverlays, ApplyText, AskAssistant, BeginGlyphSynthesis, CancelRender, ChoosePDF,
  ConnectOpenRouter, CopyText, DefaultPreferences, DeleteDraft, DeleteSignature, DeriveRegularFont, DisconnectOpenRouter,
  DownloadHybridFont, DownloadStudioFont, EmbeddedImages, ExportFinalPDF, ExtractFontGlyphs, ExtractPages, FontAudit,
  FontCharacters, FontLibrary, GoToHistory, InstallUpdate, ListDrafts, ListSignatures, LoadSettings, MergePDF,
  OpenDraft, OpenFontDemo, OpenPDF, OpenRouterModels, OpenRouterStatus, OpenSample, PageAction, PickTextColor,
  PreviewHybridFont, RemoveStudioFont, RenameDocument, RenderPage, RenderThumbnail, ReopenFontFamily,
  Samples, SaveDraft, SaveHybridFont, SaveSignature, SetOpenRouterModel, StopGlyphSynthesis, SynthesizeGlyphBatch,
  TextPage, UpdateSettings, UpdateStatus, UploadStudioFont,
} from '../../bindings/Folio_V2/internal/app/app'
export * as domain from '../../bindings/Folio_V2/internal/domain'
export type * as storage from '../../bindings/Folio_V2/internal/storage'
export { Events }

let renderToken = 0

export function nextRenderToken() {
  // Wails compares render tokens for each source page even when its React panel is remounted.
  renderToken = Math.max(renderToken + 1, Date.now() * 1000)
  return renderToken
}

export function watchFileDrops(onDrop: (paths: string[]) => void) {
  return Events.On('folio:files-dropped', event => onDrop(event.data))
}

export function errorMessage(error: unknown) {
  return typeof error === 'string' ? error : error instanceof Error ? error.message : 'Something went wrong.'
}
