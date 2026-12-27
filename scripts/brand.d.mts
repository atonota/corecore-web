// Types for scripts/brand.mjs (AJA-4625).
export type BrandKey = 'APP_NAME' | 'PRODUCT_NAME' | 'BRAND_DOMAIN' | 'IDENTITY_DOMAIN';
export type BrandEnv = Record<BrandKey, string>;

export interface BrandTokens {
  schema: 'brand-tokens/v1';
  color: {
    primary: string;
    primaryHover: string;
    primaryActive: string;
    accent: { light: string; dark: string };
  };
  font: { family: string };
}

export interface BrandFiles {
  logo?: string;
  logoDark?: string;
  favicon?: string;
}

export interface BrandFolder {
  env: BrandEnv;
  tokens: BrandTokens;
  /** SVG text of each image file that exists. */
  files: BrandFiles;
  retiredNames: string[];
}

export interface BrandDocument {
  schema: 'brand/v1';
  appName: string;
  productName: string;
  tokens: BrandTokens;
  /** File name of each image file that exists. */
  files: BrandFiles;
}

export const BRAND_KEYS: readonly BrandKey[];
export const DOMAIN_KEYS: readonly BrandKey[];
export const BRAND_FILES: { logo: 'logo.svg'; logoDark: 'logo-dark.svg'; favicon: 'favicon.svg' };
export const BRAND_DOCUMENT: 'brand.json';
export const RETIRED_NAMES: 'retired-names.txt';
export const MIN_CONTRAST: number;

export function parseBrandEnv(text: string): BrandEnv;
export function contrast(a: string, b: string): number;
export function parseBrandTokens(text: string): BrandTokens;
export const SVG_ELEMENTS: ReadonlySet<string>;
export function checkSvg(text: string): void;
export function readBrand(dir: string): BrandFolder;
export function brandDocument(brand: BrandFolder): BrandDocument;
export function resolveBrandDir(env: Record<string, string | undefined>, root: string): string;
export function writeBrand(dir: string, out: string): string[];
