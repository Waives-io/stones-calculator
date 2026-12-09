# WAIVES Calculator — Repository Instructions

## MUST: Minimal Change Contract

This repository follows a strict minimal-change policy.

1. Change only what the user explicitly requested.
2. Everything not explicitly mentioned is immutable.
3. For visual changes, preserve all unspecified:
   - fonts and font weights
   - colors
   - spacing and dimensions
   - layout and alignment
   - shadows, borders and radii
   - icons and copy
   - animations and interactions
   - application state and saved data
4. Never refactor, clean up, reformat, rename, modernize or "improve" adjacent code unless explicitly requested.
5. Do not introduce shared styles or abstractions if they could alter an existing component.
6. If the requested change cannot be isolated safely, stop and ask before editing.
7. Before editing, state the exact allowed change surface: files, components and properties.
8. After editing, inspect the diff and verify that it contains only the requested change.
9. If any unrelated change is detected, revert only that unrelated change before delivery.
10. When uncertain whether a change is in scope, treat it as prohibited.

Example: "Add a grid to the existing green background" permits changing only the background grid layer. It does not permit changing the base background color, typography, layout, components, spacing or any other styling.
