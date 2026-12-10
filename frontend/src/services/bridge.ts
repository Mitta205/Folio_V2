import { OnFileDrop, OnFileDropOff } from '../../wailsjs/runtime/runtime'
export {
  ApplyAssistantEdits, ApplyOverlays, ApplyText, AskAssistant, BeginGlyphSynthesis, CancelRender, ChoosePDF,
  ConnectOpenRouter, DefaultPreferences, DeleteDraft, DeleteSignature, DeriveRegularFont, DisconnectOpenRouter,
  DownloadHybridFont, DownloadStudioFont, ExportFinalPDF, ExtractFontGlyphs, ExtractPages, FontAudit,
  FontCharacters, FontLibrary, GoToHistory, InstallUpdate, ListDrafts, ListSignatures, LoadSettings, MergePDF,
  OpenDraft, OpenFontDemo, OpenPDF, OpenRouterModels, OpenRouterStatus, OpenSample, PageAction, PickTextColor,
  PreviewHybridFont, ReadyUpdate, RemoveStudioFont, RenameDocument, RenderPage, RenderThumbnail, ReopenFontFamily,
  Samples, SaveDraft, SaveHybridFont, SaveSignature, SetOpenRouterModel, StopGlyphSynthesis, SynthesizeGlyphBatch,
  TextPage, UpdateSettings, UpdateStatus, UploadStudioFont,
} from '../../wailsjs/go/app/App'
export { domain, storage } from '../../wailsjs/go/models'
export { ClipboardSetText, EventsOn } from '../../wailsjs/runtime/runtime'

let renderToken = 0

export function nextRenderToken() {
  // Wails compares render tokens for each source page even when its React panel is remounted.
  renderToken = Math.max(renderToken + 1, Date.now() * 1000)
  return renderToken
}

export function watchFileDrops(onDrop: (paths: string[]) => void) {
  OnFileDrop((_x, _y, paths) => onDrop(paths), false)
  return OnFileDropOff
}

export function errorMessage(error: unknown) {
  return typeof error === 'string' ? error : error instanceof Error ? error.message : 'Something went wrong.'
}
