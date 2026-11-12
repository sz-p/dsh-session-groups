# Status

Engineering state of the session-groups plugin at the time of writing. The
architecture, build model and hard-won rules live in `ENGINEERING.md`; this file is
the work log: what is done, what is not, and how to verify either.

## Running configuration

| | |
|---|---|
| Activation | takeover mode: `cordis.patch.yml` inserts this bundle and the shipped `ui-workspace` row is disabled in the profile (`include:ui-workspace` off) |
| Client | `exports["./client"]` → `lib/client.js` (the build of the vendored browser + this plugin's group layer) |
| Fallback | `backup/` holds the previous artifacts; pointing `exports["./client"]` at `./client.js` and re-enabling `ui-workspace` restores the early hand-written client |
| Host | `index.js`: group sidecar (`<DSH_HOME>/dsh-session-groups/groups.v1.json`) + `/dsh-session-groups/api` routes |
| Verified on | Harness `0.2.2-rc.1` (Desktop), vendored from tag `dsh-v0.2.2-rc.1` |

## Done and verified

| Item | Evidence |
|---|---|
| Build pipeline (overlays, CSS Modules, loader closure artifact, 5 externals) | `node tools/build.mjs` → `lib/client.js`, `check passed` |
| Self-check: manifest, **both** client artifacts, inject-vs-disabled-row guard, overlay-vs-vendor guard, vendor checksums | `tools/check.mjs`, 7 checks green |
| Unit tests for the group derivation | `tests/bucket.spec.ts`, 10/10 |
| Data layer (browser ↔ Host sidecar, revision-guarded writes) | live: `groups state: phase=ready revision=23 groups=2 assignments=0` |
| Observable store + React subscription | live: `groups store:` reports on every write; tree repaints |
| Group derivation (ungrouped / custom / archived buckets, watermark helpers) | unit tests + live derivation inside the browser |
| Group row (shipped markup and classes, folder icon, chevron, count) | live, no render crash |
| Renderer integration: buckets replace the flat list for organised workspaces | live, diagnostics clean |
| Group popover: create, rename, move up/down, delete (with confirmation) | shipped in `lib/client.js`; pending your visual check |
| View options: archive filter threaded from `rowState`; bucket order preserves the browser's ordering | built and shipped |

## Not done

1. **Drag a session into a group.** `store.assign(sessionIds, groupId)` is ready and
   tested against the Host; what is missing is the gesture: the bucket session rows
   currently pass a no-op drag object, and the group row has no drop zone. Read
   `Rows.tsx`'s `SessionNodeItem` drag start to learn the `dataTransfer` payload, then
   add `onDragOver`/`onDrop` on the group row and call `assign`.
2. **Archive treatment inside the archive bucket** is grey-only; the shipped rows do
   the same, so this may need nothing.
3. **Per-bucket watermark.** Bucket sessions are rendered in full; the shipped flat
   list applies `SESSION_WATERMARK_BASE`. `bucket.ts` already exports
   `watermarkRows`/`requiredWatermark` for this.
4. **Nested-row drag reordering.** Bucket rows are intentionally non-draggable, so a
   nested drag cannot be mistaken for a flat-account reorder.
5. **Docs**: `README.md` still documents only the early hand-written client.

## Acceptance test

1. Reload the Web UI. The default workspace shows `未分组` (holding its sessions) plus
   any custom groups, each as a shipped-style folder row with a count and `⋯`.
2. `未分组` → `⋯` → 新建分组 → type a name → Enter. The group appears immediately
   (page-local write, no reload).
3. A custom group → `⋯` → 重命名 / 上移 / 下移 / 删除分组 (delete asks first).
4. Watch `<DSH_HOME>/dsh-session-groups/.client-error`: every write appends a
   `groups store: revision=… groups=…` line, and any render failure would appear as a
   `render:` entry.

## Verification loop for any further change

```powershell
node tools/build.mjs          # artifact
node tools/check.mjs          # invariants
node node_modules/vitest/vitest.mjs run
# restart the plugin row, wait ~15 s, then read the append-only diagnostics:
#   <DSH_HOME>/dsh-session-groups/.client-error
```

Pass criteria: `check` green, tests green, and no new `render:` line. For a slot-level
change also query the Slots provider: `sidebar.workspaces` must show this bundle's
registration as `active: true`.
