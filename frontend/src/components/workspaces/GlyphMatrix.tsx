import { useTranslation } from '../../hooks/useSettings'
import { useState } from 'react'
import type { domain } from '../../services/bridge'

const filters = [['All', 'Alles'], ['Missing', 'Ontbrekend'], ['A–Z', 'A–Z'], ['a–z', 'a–z'], ['0–9', '0–9'], ['Signs', 'Symbolen']] as const
type Filter = typeof filters[number][0]
const sourceNames: Record<string, string> = { Standard: 'Standaard', Derived: 'Afgeleid', Missing: 'Ontbrekend' }
export const isSynthesizableGlyph = (character: string) => /^[A-Za-z]$/.test(character)

export function GlyphMatrix({ characters, family, style, face, regenerate, regenerating }: {
  characters: string
  family: domain.HybridFontFamily
  style: string
  face: FontFace | undefined
  regenerate?: (character: string) => void
  regenerating?: boolean
}) {
  const t = useTranslation()
  const [filter, setFilter] = useState<Filter>('All')
  const direct = new Map((family.styles.find(variant => variant.style === style)?.glyphs ?? []).map(glyph => [glyph.character, glyph.source]))
  const all = new Map(family.styles.flatMap(variant => (variant.glyphs ?? []).map(glyph => [glyph.character, glyph.source] as const)))
  const repertoire = [...new Set([...characters, ...all.keys()])].filter(character => {
    switch (filter) {
      case 'Missing': return !all.has(character)
      case 'A–Z': return /^[A-Z]$/.test(character)
      case 'a–z': return /^[a-z]$/.test(character)
      case '0–9': return /^[0-9]$/.test(character)
      case 'Signs': return !/^[A-Za-z0-9]$/.test(character)
      default: return true
    }
  })
  const missing = [...characters].filter(character => !all.has(character)).length
  return <section className="forge-matrix" aria-label={t("Glyph matrix", "Tekenmatrix")}>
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
    <header><h3>{t("Character matrix", "Tekenmatrix")}</h3><p>{t(`${all.size} available · ${missing} missing`, `${all.size} beschikbaar · ${missing} ontbreken`)}</p></header>
    <div className="forge-actions" aria-label={t("Filter characters", "Tekens filteren")}>
      {filters.map(([en, nl]) => <button key={en} className="control" aria-pressed={filter === en} onClick={() => setFilter(en)}>{t(en, nl)}</button>)}
    </div>
    <ul>{repertoire.map(character => {
      const source = direct.get(character) ?? (all.get(character) === 'Standard' ? 'Standard' : all.has(character) ? 'Derived' : 'Missing')
      const label = t(source, sourceNames[source] ?? source)
      return <li key={character} data-missing={source === 'Missing'} aria-label={`${character} ${label}`}>
        <span className="matrix-character" style={source !== 'Missing' && face ? {
          fontFamily: face.family, fontWeight: face.weight, fontStyle: face.style,
        } : undefined}>{character}</span>
        <small>{label}</small>
        {regenerate && isSynthesizableGlyph(character) && (!direct.has(character) || source === 'AI') &&
          <button className="control icon-button" type="button" disabled={regenerating}
            aria-label={t(`Regenerate ${character} with AI`, `${character} opnieuw genereren met AI`)}
            title={t("Regenerate with AI", "Opnieuw genereren met AI")} onClick={() => regenerate(character)}>↻</button>}
      </li>
    })}</ul>
    {repertoire.length === 0 && <p>{t("No characters match this filter.", "Geen tekens voor dit filter.")}</p>}
  </section>
}
