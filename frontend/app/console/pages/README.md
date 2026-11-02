# Framework discovery boundary

Next.js Pages Router entries for the public landing only; each entry delegates to an App-layer public index so the landing stays independent of the Console App Router layout and authenticated bootstrap. Business screens stay FSD slices under `src/pages` and must never be discovered as framework endpoints.
