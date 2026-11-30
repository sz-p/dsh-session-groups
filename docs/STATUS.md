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
| Self-check: manifest, **both** client artifacts, inject-vs-disabled-row guard, overlay-vs-vendor guard, vendor checksums | `tools/check.mjs`, 7 checks green (CRLF-normalized hashing) |
| Unit tests for group derivation | `tests/bucket.spec.ts`, 21/21 |
| Host API contract (sidecar, naming, revision guard, trust, persistence) | `tests/host.spec.ts`, 14/14 |
| Browser data layer (route caller, store, conflict adoption) | `tests/store.spec.ts`, 11/11 |
| Group popover contract (actions per bucket kind, name draft) | `tests/menu.spec.ts`, 5/5 |
| Parity backlog for the takeover build | `tests/parity.spec.ts`, 19 `todo`; ordered in `docs/TEST-PLAN.md` |
| Upstream baseline verified (repo, package, tag, commit) | `docs/UPSTREAM.md`; tag `dsh-v0.2.2-rc.1` = `66491b05…` |
| Project session history read and digested | `docs/SESSIONS.md` (14 sessions) |
| Data layer (browser ↔ Host sidecar, revision-guarded writes) | live: `groups state: phase=ready revision=23 groups=2 assignments=0` |
| Observable store + React subscription | live: `groups store:` reports on every write; tree repaints |
| Group derivation (ungrouped / custom / archived buckets, watermark helpers) | unit tests + live derivation inside the browser |
| Group row (shipped markup and classes, folder icon, chevron, count) | live, no render crash |
| Renderer integration: buckets replace the flat list for organised workspaces | live, diagnostics clean |
| Group popover: create, rename, move up/down, delete (with confirmation) | shipped in `lib/client.js`; pending your visual check |
| View options: archive filter threaded from `rowState`; bucket order preserves the browser's ordering | built and shipped |

## Not done

The takeover renderer still differs from the reference implementation. The backlog is
ordered in `docs/TEST-PLAN.md` and mirrored as `todo` cases in `tests/parity.spec.ts`:

1. **Fixed buckets are not always rendered.** `groupChildren` returns `undefined` when
   a workspace has no custom group, so such a workspace still shows the flat shipped
   list instead of the fixed 未分组 bucket.
2. **Group contribution gaps.** The bucket's `containsCurrent` is hard-coded `false`,
   a collapsed bucket counts only mounted children, and bucket rows ignore the
   per-bucket watermark (they render in full).
3. **Drag a session into a group.** `store.assign(sessionIds, groupId)` is ready and
   tested against the Host; the gesture is missing: bucket rows pass a no-op drag
   object and the group row has no drop zone. Cross-workspace drops must be rejected.
4. **Group row affordances.** The new-session plus, the archived locale key and the
   shared menu/dialog primitives still need wiring.
5. **Archived first click** is covered by the vendored `navigation.ts` overlay but has
   no automated test; verify live with an archived row.
6. **Docs**: `README.md` still documents only the early hand-written client.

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
pnpm bundle                   # artifact
pnpm check                    # invariants
pnpm test                     # unit + Host contract tests
# restart the plugin row, wait ~15 s, then read the append-only diagnostics:
#   <DSH_HOME>/dsh-session-groups/.client-error
```

Pass criteria: `check` green, tests green, and no new `render:` line. For a slot-level
change also query the Slots provider: `sidebar.workspaces` must show this bundle's
registration as `active: true`.
