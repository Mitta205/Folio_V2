import { useState } from 'react'
import { ArrowUpRight, ChevronDown, Circle, Eraser, Hand, Highlighter, Image, Minus, MousePointer2, Pen, PenLine, Pencil, RectangleHorizontal, Signature, Square, StickyNote, Strikethrough, Triangle, Type, TypeOutline, Underline, type LucideIcon } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useTranslation } from '../../hooks/useSettings'
import { type ToolMode } from '../../store/workspace'
import { IconButton } from '../ui/button'
import { MenuLabel, type MenuAction } from '../ui/menu'
import type { EditTool } from '../canvas/TextBlockLayer'
import type { OverlayTool } from '../inspector/OverlayFormatPanel'

type Tool = { id: string; label: string; icon: LucideIcon; run: () => void; active: boolean }
type Props = {
  mode: ToolMode
  tool: EditTool
  overlay: OverlayTool
  disabled: boolean
  chooseEdit: (tool: EditTool) => void
  chooseOverlay: (tool: OverlayTool, mode: 'annotate' | 'insert') => void
}

export function useToolGroups({ mode, tool, overlay, chooseEdit, chooseOverlay }: Props) {
  const t = useTranslation()
  const edit = (id: EditTool, en: string, nl: string, icon: LucideIcon): Tool => ({
    id: 'tool.edit.' + id, label: t(en, nl), icon, active: mode === 'edit' && tool === id, run: () => chooseEdit(id),
  })
  const mark = (id: OverlayTool, en: string, nl: string, icon: LucideIcon, target: 'annotate' | 'insert' = 'annotate'): Tool => ({
    id: 'tool.overlay.' + id, label: t(en, nl), icon, active: mode === target && overlay === id, run: () => chooseOverlay(id, target),
  })
  return {
    edit: [
      edit('select', 'Select text', 'Tekst selecteren', MousePointer2),
      edit('pan', 'Pan', 'Verschuiven', Hand),
      edit('edit', 'Edit text', 'Tekst bewerken', Type),
      edit('add', 'Add text', 'Tekst toevoegen', TypeOutline),
    ],
    note: mark('note', 'Sticky note', 'Plaknotitie', StickyNote),
    direct: [
      mark('eraser', 'Eraser', 'Gum', Eraser),
      mark('image', 'Image', 'Afbeelding', Image, 'insert'),
      mark('signature', 'Signature', 'Handtekening', Signature, 'insert'),
    ],
    groups: [
      { id: 'mark', label: t('Markup tools', 'Markeergereedschap'), tools: [
        mark('highlight', 'Highlight', 'Markeren', Highlighter),
        mark('underline', 'Underline', 'Onderstrepen', Underline),
        mark('strike', 'Strikethrough', 'Doorhalen', Strikethrough),
      ] },
      { id: 'draw', label: t('Drawing tools', 'Tekengereedschap'), tools: [
        mark('pen', 'Pen', 'Pen', Pen), mark('marker', 'Marker', 'Stift', Highlighter),
        mark('pencil', 'Pencil', 'Potlood', Pencil),
        mark('freehand', 'Freehand', 'Vrij tekenen', PenLine, 'insert'),
      ] },
      { id: 'insert', label: t('Insert tools', 'Invoeggereedschap'), tools: [
        mark('rectangle', 'Rectangle', 'Rechthoek', Square, 'insert'),
        mark('rounded', 'Rounded rectangle', 'Afgeronde rechthoek', RectangleHorizontal, 'insert'),
        mark('ellipse', 'Ellipse', 'Ellips', Circle, 'insert'),
        mark('triangle', 'Triangle', 'Driehoek', Triangle, 'insert'),
        mark('line', 'Line', 'Lijn', Minus, 'insert'),
        mark('arrow', 'Arrow', 'Pijl', ArrowUpRight, 'insert'),
      ] },
    ],
    selectObject: mark('select', 'Select annotation or object', 'Annotatie of object selecteren', MousePointer2),
  }
}

type Tools = ReturnType<typeof useToolGroups>

export function toolCommands(tools: Tools, disabled: boolean): MenuAction[] {
  return [...tools.edit, tools.note, tools.selectObject, ...tools.direct, ...tools.groups.flatMap(group => group.tools)]
    .map(({ id, label, active, run }) => ({ id, label, checked: active, run, disabled }))
}

export function ToolRail({ tools, disabled }: { tools: Tools; disabled: boolean }) {
  const t = useTranslation()
  const [recent, setRecent] = useState<Record<string, string>>({})
  const groupButton = (group: Tools['groups'][number]) => {
      const current = group.tools.find(tool => tool.active) ?? group.tools.find(tool => tool.id === recent[group.id]) ?? group.tools[0]
      return <div className="folio-tool-split" key={group.id}>
        <ToolButton tool={current} disabled={disabled} />
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild><button type="button" className="folio-tool-more" aria-label={group.label} disabled={disabled}><ChevronDown size={10} /></button></DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="folio-menu" side="right" align="start" sideOffset={6}>
              {group.tools.map(tool => <DropdownMenu.Item key={tool.id} className="folio-menu-item"
                onSelect={() => { setRecent(value => ({ ...value, [group.id]: tool.id })); tool.run() }}>
                <MenuLabel action={tool} icon={<tool.icon size={14} />} />
              </DropdownMenu.Item>)}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
  }
  return <nav className="folio-toolrail" aria-label={t('PDF tools', 'PDF-gereedschap')}>
    {groupButton({ id: 'selection', label: t('Selection tools', 'Selectiegereedschap'), tools: [tools.edit[0], tools.selectObject] })}
    {tools.edit.slice(1).map(tool => <ToolButton key={tool.id} tool={tool} disabled={disabled} />)}
    <div className="folio-tool-divider" />
    <ToolButton tool={tools.note} disabled={disabled} />
    {tools.groups.map(groupButton)}
    {tools.direct.map(tool => <ToolButton key={tool.id} tool={tool} disabled={disabled} />)}
  </nav>
}

function ToolButton({ tool, disabled }: { tool: Tool; disabled: boolean }) {
  return <IconButton label={tool.label} aria-pressed={tool.active} disabled={disabled} onClick={tool.run}><tool.icon /></IconButton>
}
