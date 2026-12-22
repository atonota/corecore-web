/// <reference types="vite/client" />
/**
 * Loads the brand before any module that imports this file runs (AJA-4625).
 *
 * Top-level await: the design tokens (`src/design/source.ts`) and other modules that read the brand
 * when they run import this module, so they wait for `brand.json`. Tests and the token script set
 * the brand first (`setBrand`); then nothing is fetched.
 * If the brand cannot be read, the page shows a plain message and the start-up stops.
 */
import { getBrand, hasBrand, loadBrand } from '.';

if (!hasBrand()) {
  try {
    await loadBrand({
      fetch: (url, init) => window.fetch(url, init),
      baseUrl: import.meta.env.BASE_URL,
      document,
    });
  } catch (error) {
    const root = document.getElementById('root');
    if (root) root.textContent = 'Panel ayarı okunamadı. Sayfayı yeniden yükleyin.';
    throw error;
  }
}

export const brand = getBrand();
export { brandAssetUrl, brandText, getBrand } from '.';
