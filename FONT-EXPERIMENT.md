# Personal font experiment

The only experimental fonts are Liquid and Gouttes. Their redistribution licenses have not been verified, so their binaries stay in the ignored local-fonts folder rather than the public repository.

Place liquid.zip and gouttes.zip in Downloads, then run `npm run fonts:setup`. If saved elsewhere, use `npm run fonts:setup -- "C:/path/to/folder"`. The importer copies the two original font files without remote downloads or conversions.

Use the Font test button in Vite development mode to choose a font for headings, regular text, or both. Original Fredoka and Nunito remain available. Login codes remain monospaced. No experimental font files or controls are included in production builds.
