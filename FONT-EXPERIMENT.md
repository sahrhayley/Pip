# Personal font experiment

This branch is for private local development only. Several supplied fonts are personal-use-only and cannot be redistributed, so no font binaries are committed to this public repository. The six original ZIPs remain the user's source files. Place them in Downloads and run `npm run fonts:setup`. If saved elsewhere use `npm run fonts:setup -- "C:/path/to/folder"`. The script copies the exact original font files into the ignored local-fonts directory. There are no remote downloads or format conversions.

Start the regular Vite development preview. Use the Font test button to choose a font and apply it to headings, regular text, or both. Login codes remain monospaced. Some fonts have incomplete glyph coverage. Amore Valentine and Guby Bambam use OpenType SVG, which is not supported in all browsers (notably Chromium); a font may load but show only its outline fallback. Do not publish the supplied assets without appropriate licenses.

The local dev-server route serves these files only in dev mode, and production builds exclude them. No production controls or fonts are added.
