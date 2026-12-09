import { useEffect, useState } from 'react'
import { InstallUpdate, ReadyUpdate } from '../../../wailsjs/go/app/App'
import { EventsOn } from '../../../wailsjs/runtime/runtime'
import { useTranslation } from '../../hooks/useSettings'

export function UpdateToast() {
  const t = useTranslation()
  const [version, setVersion] = useState('')
  const [dismissed, setDismissed] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    const show = (ready: unknown) => {
      if (active && typeof ready === 'string' && ready) setVersion(ready)
    }
    const unsubscribe = EventsOn('updater:ready', show)
    // The download can complete before the webview subscribes.
    void ReadyUpdate().then(show).catch(console.error)
    return () => { active = false; unsubscribe() }
  }, [])

  async function install() {
    setInstalling(true)
    setFailed(false)
    try {
      await InstallUpdate()
    } catch (error) {
      console.error(error)
      setInstalling(false)
      setFailed(true)
    }
  }

  if (!version || dismissed) return null
  const tag = version.startsWith('v') ? version : `v${version}`
  return (
    <aside className="update-toast">
      <div role="status">{t(`Update ${tag} is ready to install.`, `Update ${tag} staat klaar voor installatie.`)}</div>
      {failed && <div className="update-toast-error" role="alert">
        {t('Could not start the installer.', 'Het installatieprogramma kon niet worden gestart.')}
      </div>}
      <div className="update-toast-actions">
        <button type="button" className="control open-button" disabled={installing} onClick={() => void install()}>
          {installing ? t('Starting…', 'Starten…') : t('Restart & Update', 'Herstarten en bijwerken')}
        </button>
        <button type="button" className="control" disabled={installing} onClick={() => setDismissed(true)}>
          {t('Later', 'Later')}
        </button>
      </div>
    </aside>
  )
}
