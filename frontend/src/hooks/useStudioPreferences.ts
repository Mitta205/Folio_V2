import { useEffect, useRef, useState } from 'react'
import { DefaultPreferences, LoadSettings, OpenDraft, OpenSample, Samples, UpdateSettings, domain } from '../services/bridge'
import { useSettings } from './useSettings'
import type { useDocument } from './useDocument'

export function useStudioPreferences(workspace: ReturnType<typeof useDocument>, preferences: domain.StudioPreferences | null,
  setPreferences: (value: domain.StudioPreferences) => void) {
  const [examples, setExamples] = useState<domain.SampleDescriptor[]>([])
  const booted = useRef(false)
  const { run, refreshDrafts, report, busy } = workspace
  const { setSettings } = useSettings(preferences?.language ?? 'en')
  useEffect(() => {
    if (booted.current) return
    booted.current = true
    void run(async () => {
      const [samples, settings, drafts] = await Promise.all([
        Samples().catch((reason: unknown) => { report(reason); return [] }),
        LoadSettings().catch((reason: unknown) => { report(reason); return DefaultPreferences() }),
        refreshDrafts(),
      ])
      setExamples(samples)
      setPreferences(settings)
      setSettings(settings.appearance)
      for (const draft of drafts) {
        try { return await OpenDraft(draft.id) }
        catch (reason) { report(reason) }
      }
      return samples.length ? OpenSample(samples[0].id) : null
    }, true)
  }, [run, refreshDrafts, report, setSettings, setPreferences])

  const commit = async (settings: domain.StudioPreferences) => {
    setSettings(settings.appearance)
    try {
      const result = await UpdateSettings(settings)
      setPreferences(settings)
      return result
    } catch (reason) {
      if (preferences) setSettings(preferences.appearance)
      throw reason
    }
  }
  return {
    preferences, examples,
    change: (settings: domain.StudioPreferences) => { if (!busy) void run(() => commit(settings)) },
    reset: () => { if (!busy) void run(async () => commit(await DefaultPreferences())) },
    openSample: (id: string) => void run(() => OpenSample(id), true),
  }
}
