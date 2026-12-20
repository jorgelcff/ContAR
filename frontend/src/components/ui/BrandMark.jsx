import React from 'react';

/**
 * ContAR brand symbol. The SVGs carry the brand palette baked in (not
 * currentColor — see brand.md), so light/dark backgrounds each need their
 * own file; which one renders is driven by the same `html[data-theme]`
 * attribute the rest of the palette reacts to (CSS in index.css), not by
 * reading theme state here, so it stays correct even under `theme: system`.
 */
export default function BrandMark({ className = 'w-6 h-6' }) {
  const base = import.meta.env.BASE_URL;
  return (
    <>
      <img src={`${base}logo/contar-simbolo-negativo.svg`} alt="" className={`contar-mark-dark ${className}`} />
      <img src={`${base}logo/contar-simbolo.svg`} alt="" className={`contar-mark-light ${className}`} />
    </>
  );
}
