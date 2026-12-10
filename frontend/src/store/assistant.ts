import { create } from 'zustand'
import type { domain } from '../services/bridge'

export type AssistantMode = 'auto' | 'ask' | 'edit'
export type AssistantTurn = {
  id: string
  instruction: string
  context: string
  pageId?: string
  pending: boolean
  result?: domain.AssistantResult
  error?: string
}

const emptyTurns: AssistantTurn[] = []
type State = {
  byDocument: Record<string, AssistantTurn[]>
  begin: (document: string, turn: AssistantTurn) => void
  update: (document: string, turn: string, patch: Partial<AssistantTurn>) => void
}

const useSession = create<State>(set => ({
  byDocument: {},
  begin: (document, turn) => set(state => ({
    byDocument: { ...state.byDocument, [document]: [...(state.byDocument[document] ?? []), turn] },
  })),
  update: (document, turn, patch) => set(state => ({
    byDocument: { ...state.byDocument,
      [document]: (state.byDocument[document] ?? []).map(item => item.id === turn ? { ...item, ...patch } : item) },
  })),
}))

export function useAssistantThread(document?: string) {
  return useSession(state => state.byDocument[document ?? ''] ?? emptyTurns)
}

export function useAssistantTurns(document: string) {
  const turns = useAssistantThread(document)
  return {
    turns, pending: turns.some(turn => turn.pending),
    begin: (turn: AssistantTurn) => useSession.getState().begin(document, turn),
    update: (id: string, patch: Partial<AssistantTurn>) => useSession.getState().update(document, id, patch),
  }
}
