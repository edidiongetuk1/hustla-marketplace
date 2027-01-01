# Diagrams

Static SVG diagrams embedded in [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md) and
[`docs/SECURITY.md`](../SECURITY.md).

Each `.svg` is rendered from the matching Mermaid source in [`src/`](src/) with Mermaid 12.4.1
(the engine GitHub uses for Markdown diagrams), default light theme, and an opaque white
background so the diagram stays readable in dark mode too. The docs embed the SVGs as images
instead of ```` ```mermaid ```` blocks, so they render deterministically on GitHub without
depending on GitHub's client-side Mermaid renderer.

To change a diagram, edit the `.mmd` source in `src/`, re-render it with Mermaid 12.4.1, and
replace the matching `.svg` (keep the same file name so the image link in the doc keeps working).
