import { useState } from 'react'
import type { domain } from '../../../wailsjs/go/models'

const filters = ['All', 'Missing', 'A–Z', 'a–z', '0–9', 'Signs'] as const
type Filter = typeof filters[number]

export function GlyphMatrix({ characters, family, style, face, regenerate, regenerating }: {
  characters: string
  family: domain.HybridFontFamily
  style: string
  face: FontFace | undefined
  regenerate?: (character: string) => void
  regenerating?: boolean
}) {
  const [filter, setFilter] = useState<Filter>('All')
  const direct = new Map((family.styles.find(variant => variant.style === style)?.glyphs ?? []).map(glyph => [glyph.character, glyph.source]))
  const all = new Set(family.styles.flatMap(variant => variant.glyphs.map(glyph => glyph.character)))
  const repertoire = [...new Set([...characters, ...all])].filter(character => {
    switch (filter) {
      case 'Missing': return !all.has(character)
      case 'A–Z': return /^[A-Z]$/.test(character)
      case 'a–z': return /^[a-z]$/.test(character)
      case '0–9': return /^[0-9]$/.test(character)
      case 'Signs': return !/^[\p{L}\p{N}]$/u.test(character)
      default: return true
    }
  })
  return <section className="forge-matrix" aria-label="Glyph matrix">
    <style>{`
      .forge-matrix { display: grid; gap: 12px; }
      .forge-matrix h3, .forge-matrix p { margin: 0; }
      .forge-matrix header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; }
      .forge-matrix p { color: var(--color-ink-secondary); }
      .forge-matrix ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
        list-style: none; gap: 5px; padding: 0; margin: 0; }
      .forge-matrix li { display: grid; justify-items: center; padding: 6px 2px; min-height: 67px;
        background: var(--color-surface-subtle); border: 1px solid var(--color-border-hairline); border-radius: 6px; }
      .forge-matrix li[data-missing="true"] { color: var(--color-ink-muted); border-style: dashed; }
      .forge-matrix .matrix-character { font-size: 25px; line-height: 1.3; }
      .forge-matrix small { color: var(--color-ink-secondary); font-family: var(--font-mono); }
    `}</style>
    <header><h3>Character matrix</h3><p>{all.size} available · {[...characters].filter(character => !all.has(character)).length} missing</p></header>
    <div className="forge-actions" aria-label="Filter characters">
      {filters.map(value => <button key={value} className="control" aria-pressed={filter === value} onClick={() => setFilter(value)}>{value}</button>)}
    </div>
    <ul>{repertoire.map(character => {
      const source = direct.get(character) ?? (all.has(character) ? 'Derived' : 'Missing')
      return <li key={character} data-missing={source === 'Missing'} aria-label={`${character} ${source}`}>
        <span className="matrix-character" style={source !== 'Missing' && face ? {
          fontFamily: face.family, fontWeight: face.weight, fontStyle: face.style,
        } : undefined}>{character}</span>
        <small>{source}</small>
        {regenerate && (!direct.has(character) || source === 'AI') &&
          <button className="control icon-button" type="button" disabled={regenerating}
            aria-label={`Regenerate ${character} with AI`} title="Regenerate with AI" onClick={() => regenerate(character)}>↻</button>}
      </li>
    })}</ul>
    {repertoire.length === 0 && <p>No characters match this filter.</p>}
  </section>
}
