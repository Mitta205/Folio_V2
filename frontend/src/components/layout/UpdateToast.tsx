import { useEffect } from 'react'
import { toast } from 'sonner'
import { EventsOn, InstallUpdate, ReadyUpdate } from '../../services/bridge'
import { useTranslation } from '../../hooks/useSettings'

export function UpdateToast() {
  const t = useTranslation()
  useEffect(() => {
    let active = true
    let announced = ''
    const show = (version: unknown) => {
      if (!active || typeof version !== 'string' || !version || version === announced) return
      announced = version
      const tag = version.startsWith('v') ? version : 'v' + version
      const id = 'folio-update-' + version
      const install = async () => {
        toast.loading(t('Starting installer…', 'Installatieprogramma starten…'), { id })
        try { await InstallUpdate() }
        catch {
          announced = ''
          toast.error(t('Could not start the installer.', 'Het installatieprogramma kon niet worden gestart.'), {
            id, action: { label: t('Retry', 'Opnieuw'), onClick: () => void install() },
          })
        }
      }
      toast(t('Update ' + tag + ' is ready to install.', 'Update ' + tag + ' staat klaar voor installatie.'), {
        id, duration: Infinity, closeButton: false,
        action: { label: t('Restart & Update', 'Herstarten en bijwerken'), onClick: () => void install() },
        cancel: { label: t('Later', 'Later'), onClick: () => toast.dismiss(id) },
      })
    }
    const unsubscribe = EventsOn('updater:ready', show)
    void ReadyUpdate().then(show).catch(console.error)
    return () => { active = false; unsubscribe() }
  }, [t])
  return null
}
