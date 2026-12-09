import { ChevronDown } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useTranslation } from '../../hooks/useSettings'
import { fontStatusLabel, type StudioFonts } from '../panels/FontsPanel'
import { Button } from '../ui/button'
import { ForgeFamily } from './ForgeFamily'
import '../../styles/forge.css'

type Props = {
  studio: StudioFonts
  preview?: string
  busy: boolean
  report: (reason: unknown) => void
  open: () => void
  demo: () => void
  hidden: boolean
  back: () => void
}

export function FontsWorkspace({ studio, preview, busy, report, open, demo, hidden, back }: Props) {
  const t = useTranslation()
  const choice = studio.selection
  const selectedDoc = !choice?.installed && studio.entries.find(entry => entry.family === choice?.family)
  const selectedStudio = choice?.installed && studio.installed.includes(choice.family) ? choice.family : ''
  const entry = selectedDoc || (!selectedStudio ? studio.entries[0] : undefined)
  const stored = selectedStudio || (!entry ? studio.installed[0] : '')
  const family = entry?.family ?? stored ?? ''
  const id = `${preview ?? ''}/${stored ? 'studio' : 'document'}/${family}`
  return <main className="folio-forge" hidden={hidden} aria-label={t("Hybrid Font Forge", "Hybride lettertypebewerking")}>
    <header className="forge-header">
      <h2>{t("Hybrid Font Forge", "Hybride lettertypebewerking")}</h2>
      <div className="forge-actions">
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild><Button disabled={busy || studio.pending} size="compact">
            {t('Sources', 'Bronnen')}<ChevronDown />
          </Button></DropdownMenu.Trigger>
          <DropdownMenu.Portal><DropdownMenu.Content className="folio-menu" align="end" sideOffset={4}>
            <DropdownMenu.Item className="folio-menu-item" onSelect={open}>{t('Open local PDF', 'Lokale PDF openen')}</DropdownMenu.Item>
            <DropdownMenu.Item className="folio-menu-item" onSelect={demo}>{t('Open Font Forge example', 'Font Forge-voorbeeld openen')}</DropdownMenu.Item>
            <DropdownMenu.Item className="folio-menu-item" onSelect={() => void studio.upload()}>{t('Upload .TTF/.OTF', '.TTF/.OTF uploaden')}</DropdownMenu.Item>
          </DropdownMenu.Content></DropdownMenu.Portal>
        </DropdownMenu.Root>
        <button className="control" onClick={back}>{t("Back to Editor", "Terug naar editor")}</button>
      </div>
    </header>
    <div className="forge-body">
      <aside className="forge-nav" aria-label={t("Font families", "Lettertypefamilies")}>
        <h3>{t("Document fonts", "Documentlettertypen")}</h3>
        {studio.auditing && <p role="status">{t("Auditing document fonts…", "Documentlettertypen controleren…")}</p>}
        {!studio.auditing && !studio.entries.length && <p>{t("No document fonts detected.", "Geen documentlettertypen gevonden.")}</p>}
        {studio.entries.map(item => <button key={item.family} className="control forge-family" aria-pressed={item === entry}
          onClick={() => studio.select({ family: item.family, installed: false })}>
          <strong>{item.family}</strong><small>{fontStatusLabel(item.status, t)}{item.embedded && t(' · Embedded', ' · Ingesloten')}</small>
        </button>)}
        <h3>{t("Installed Studio fonts", "Geïnstalleerde Studio-lettertypen")}</h3>
        {studio.installed.map(name => <button key={name} className="control forge-family" aria-pressed={name === stored}
          onClick={() => studio.select({ family: name, installed: true })}>{name}</button>)}
      </aside>
      {family
        ? <ForgeFamily key={id} {...{ studio, family, preview, stored, report, hidden }} entry={entry} />
        : <section className="forge-content"><p>{t("Open a PDF or upload a font to inspect its glyphs.", "Open een PDF of upload een lettertype om de tekens te bekijken.")}</p></section>}
    </div>
  </main>
}
