const maxPages = 8
const maxCharacters = 24 * 1024 * 1024

export class PagePreviewCache {
  private readonly pages = new Map<number, string>()
  private characters = 0

  get(index: number) {
    const url = this.pages.get(index)
    if (url !== undefined) {
      this.pages.delete(index)
      this.pages.set(index, url)
    }
    return url
  }

  set(index: number, url: string) {
    if (url.length > maxCharacters) return
    this.characters -= this.pages.get(index)?.length ?? 0
    this.pages.delete(index)
    this.pages.set(index, url)
    this.characters += url.length
    for (const [oldest, preview] of this.pages) {
      if (this.pages.size <= maxPages && this.characters <= maxCharacters) break
      this.pages.delete(oldest)
      this.characters -= preview.length
    }
  }
}
