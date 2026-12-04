import React from 'react';

// A blurred glyph alpha channel defines a rounded height field.
// Directional diffuse and specular lighting shade that surface; compositing
// keeps the original glyph silhouette and a separate soft cast shadow.
export default function PuffyTextLighting(){
 return <svg width="0" height="0" aria-hidden="true" focusable="false" style={{position:'absolute',pointerEvents:'none'}}>
  <defs>
   <filter id="pip-puffy-surface" x="-25%" y="-50%" width="150%" height="220%" colorInterpolationFilters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation="1.65" result="height"/>
    <feDiffuseLighting in="height" surfaceScale="3.7" diffuseConstant="1.05" lightingColor="#ffffff" result="diffuse">
     <feDistantLight azimuth="225" elevation="48"/>
    </feDiffuseLighting>
    <feComponentTransfer in="diffuse" result="ambient">
     <feFuncR type="linear" slope=".65" intercept=".35"/>
     <feFuncG type="linear" slope=".65" intercept=".35"/>
     <feFuncB type="linear" slope=".65" intercept=".35"/>
    </feComponentTransfer>
    <feComposite in="ambient" in2="SourceAlpha" operator="in" result="diffuseClip"/>
    <feBlend in="SourceGraphic" in2="diffuseClip" mode="multiply" result="lit"/>
    <feSpecularLighting in="height" surfaceScale="3.8" specularConstant=".8" specularExponent="12" lightingColor="#ffffff" result="spec">
     <feDistantLight azimuth="225" elevation="57"/>
    </feSpecularLighting>
    <feComposite in="spec" in2="SourceAlpha" operator="in" result="specClip"/>
    <feComposite in="lit" in2="SourceAlpha" operator="in" result="surface"/>
    <feBlend in="surface" in2="specClip" mode="screen" result="gloss"/>
    <feDropShadow in="gloss" dx="1.5" dy="3" stdDeviation="1.6" floodColor="#28103e" floodOpacity=".7"/>
   </filter>
  </defs>
 </svg>;
}
