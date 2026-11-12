/**
 * Observable wrapper over the Host's group document.
 *
 * The browser half reads all of its group facts through this store, which keeps the
 * `revision` the Host guards writes with. Reads are shaped for React's
 * `useSyncExternalStore` (stable snapshot identity, `subscribe` returns its own
 * unsubscribe), so components never re-render on an unchanged document.
 *
 * A stale write is not lost silently: the Host rejects it and hands back the current
 * document, which this store adopts, so the next attempt is composed against fresh
 * state instead of retrying the same stale edit forever.
 */
import { sessionGroups, type GroupsState, type GroupsFailure } from './state.ts'

/** What a reader sees: the document plus whether it is still the initial empty one. */
export interface GroupsSnapshot {
  readonly state: GroupsState
  readonly phase: 'loading' | 'ready' | 'error'
}

const EMPTY: GroupsState = { revision: 0, groups: [], assignments: {} }

type Listener = () => void

/** The group document as a subscribable store. */
export class SessionGroupsStore {
  private state: GroupsState = EMPTY
  private phase: GroupsSnapshot['phase'] = 'loading'
  private snapshot: GroupsSnapshot = { state: EMPTY, phase: 'loading' }
  private readonly listeners = new Set<Listener>()

  /** React `useSyncExternalStore` subscriber. */
  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** React `useSyncExternalStore` snapshot; identical until the document changes. */
  getSnapshot = (): GroupsSnapshot => this.snapshot

  /** Re-read the document from the Host. */
  async refresh(): Promise<void> {
    try {
      this.publish(await sessionGroups.load(), 'ready')
    } catch (error) {
      this.publish((error as GroupsFailure).state ?? this.state, 'error')
    }
  }

  /** Create one group; @returns whether the Host accepted the write. */
  create(workspaceId: string, name: string): Promise<boolean> {
    return this.write(() => sessionGroups.create(workspaceId, name, this.state.revision))
  }

  /** Rename one group; @returns whether the Host accepted the write. */
  rename(groupId: string, name: string): Promise<boolean> {
    return this.write(() => sessionGroups.rename(groupId, name, this.state.revision))
  }

  /** Delete one group, returning its sessions to Ungrouped. */
  remove(groupId: string): Promise<boolean> {
    return this.write(() => sessionGroups.remove(groupId, this.state.revision))
  }

  /** Reorder one workspace's groups. */
  reorder(workspaceId: string, groupIds: readonly string[]): Promise<boolean> {
    return this.write(() => sessionGroups.reorder(workspaceId, groupIds, this.state.revision))
  }

  /** File sessions into a group, or back to Ungrouped with `null`. */
  assign(sessionIds: readonly string[], groupId: string | null): Promise<boolean> {
    return this.write(() => sessionGroups.assign(sessionIds, groupId, this.state.revision))
  }

  /** Drop groups and assignments whose workspace or session the Host no longer has. */
  prune(workspaceIds: readonly string[], sessionIds: readonly string[]): Promise<boolean> {
    return this.write(() => sessionGroups.prune(workspaceIds, sessionIds, this.state.revision))
  }

  /** Run one write, adopting whatever document the Host reports either way. */
  private async write(call: () => Promise<GroupsState>): Promise<boolean> {
    try {
      this.publish(await call(), 'ready')
      return true
    } catch (error) {
      const failure = error as GroupsFailure
      this.publish(failure.state ?? this.state, 'error')
      return false
    }
  }

  /** Swap in a new document and notify readers. */
  private publish(state: GroupsState, phase: GroupsSnapshot['phase']): void {
    const changed =
      state.revision !== this.state.revision ||
      state.groups !== this.state.groups ||
      state.assignments !== this.state.assignments ||
      phase !== this.phase
    this.state = state
    this.phase = phase
    if (!changed) return
    this.snapshot = { state, phase }
    for (const listener of [...this.listeners]) listener()
  }
}

/** Shared store; the group layer's components read this one. */
export const sessionGroupsStore = new SessionGroupsStore()
