# Soft 3D lettering experiment

Cherry Bomb One is the initial display font; DynaPuff is the alternate. Both are stored locally under src/fonts with their OFL licenses. Parent chore names and the font-lab sample use a local SVG lighting filter which computes a smooth height field from glyph alpha, adds directional diffuse and specular lighting, then a soft cast shadow. This creates illuminated, inflated-looking lettering rather than stacked text shadows. It is a rendered text treatment, not an intrinsically three-dimensional font file. Regular app text remains Nunito by default.

Use Font test to compare fonts or reset to Fredoka and Nunito. Liquid and Gouttes are optional local previews: redistribution licensing is unverified, so those two still require npm run fonts:setup with their original ZIPs. No runtime external font requests.

Forced-colors mode disables the decorative lighting for readability. Names remain real accessible text, and the emoji is not filtered.

Cherry Bomb One and DynaPuff now have direct local @font-face declarations. Cherry Bomb One is the default display face even before the preview selector initializes. The selector can explicitly restore Fredoka. The parent Chores name uses a larger font size to compensate for Cherry Bomb One's smaller x-height, and uses the tuned surface filter without a duplicate text layer.

The name and sample now use a local Canvas renderer which computes a glyph distance field, a curved bevel, diffuse/specular surface shading and a separate cast shadow. The previous SVG filter is no longer used. The original accessible text remains available, with a plain-text fallback in forced-colors mode. The initial palette is rose-lavender candy.
