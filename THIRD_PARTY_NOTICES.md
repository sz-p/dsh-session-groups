# Third-party notices

## DeepSeek Harness (`@deepseek-ai/dsh-client-ui-workspace` and the pure packages below)

The browser half of this plugin is the shipped Harness implementation, copied
verbatim from the upstream repository. The upstream license and copyright notice
are reproduced here as the MIT license requires.

```
MIT License

Copyright (c) 2026 DeepSeek

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

| Vendored path | Upstream source |
|---|---|
| `vendor/ui-workspace/src`, `vendor/ui-workspace/locale` | `packages/client/ui-workspace` |
| `vendor/util-values/src` | `packages/util/values` |
| `vendor/util-text-search/src` | `packages/util/text-search` |
| `vendor/util-workspace-path/src` | `packages/util/workspace-path` |
| `vendor/workspace-controller/src/default-workspace.ts` | `packages/api/workspace-controller` |

Upstream: <https://github.com/deepseek-ai/deepseek-harness> — tag `dsh-v0.4.0-rc.1`,
commit `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`. See `vendor/PROVENANCE.md` for the
exact re-sync procedure and `vendor/CHECKSUMS.json` for the pristine-file hashes
(`node tools/check.mjs` fails if the vendored tree drifts).

## fuzzysort

The vendored `@deepseek-ai/dsh-util-text-search` source imports `fuzzysort`, which
the build inlines into `lib/client.js`.

```
MIT License

Copyright (c) 2018 Stephen Kamenar

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Runtime dependencies resolved from the Harness platform

The built artifact requires only modules the Harness itself seeds:
`@deepseek-ai/cordis`, `@deepseek-ai/dsh-client-store`,
`@deepseek-ai/dsh-client-ui-primitives/client`, `react`, `react/jsx-runtime`.

The Host half imports `@deepseek-ai/schemastery` (MIT, Copyright (c) 2021-present
Shigma) for its `Config` schema; it is declared as a package dependency and is
resolved from the profile's installed packages.
