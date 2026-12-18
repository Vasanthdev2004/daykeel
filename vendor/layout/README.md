# Layout runtime

Adapted from Thesys Inc. release 1.3.1 at source revision `ddaec487191b83cdc67dfe665b518485098eaeab`. Copyright (c) 2011-2024 Thesys Inc. See [LICENSE](LICENSE) for the MIT terms.

| Local path   | Upstream path at this revision                                                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parser/`    | `packages/lang-core/src/parser/`                                                                                                                    |
| `library.ts` | `packages/lang-core/src/library.ts`, `packages/lang-core/src/signature.ts`, `packages/react-lang/src/library.ts`                                    |
| `react.tsx`  | `packages/react-lang/src/Renderer.tsx`, streaming state hook under `packages/react-lang/src/hooks/`, `packages/react-lang/src/components/index.tsx` |

This source port targets the app's static, ID-bound layouts. The host checks each program against its component and record allowlist before rendering. The parser retains the statement splitter, expression parser, merge and reachability logic, component validation and incremental parsing. The React adapter binds the library locally and renders the parsed tree. It keeps the element error boundary and render comparison for progressive updates.

The app owns all state, calculations and follow-up actions. This subset omits expression evaluation, queries, mutation handlers, network services, instrumentation, installation hooks and the developer inspector. Do not use the parser alone to authorize untrusted input.
