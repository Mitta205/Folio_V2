import { OnFileDrop, OnFileDropOff } from '../../wailsjs/runtime/runtime'
export {
  CancelRender, ChoosePDF, DefaultSettings, OpenPDF, OpenSample, RenderPage, Samples,
} from '../../wailsjs/go/app/App'

export function watchFileDrops(onDrop: (paths: string[]) => void) {
  OnFileDrop((_x, _y, paths) => onDrop(paths), false)
  return OnFileDropOff
}

export function errorMessage(error: unknown) {
  return typeof error === 'string' ? error : error instanceof Error ? error.message : 'Something went wrong.'
}
