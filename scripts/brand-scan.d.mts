// Types for scripts/brand-scan.mjs (AJA-4625).
import type { BrandFolder, BrandKey } from './brand.mjs';

export interface SearchTerms {
  texts: string[];
  colours: RegExp[];
}

export interface Exclusion {
  path: string;
  reason: string;
}

export interface BaselineDiff {
  added: string[];
  removed: string[];
}

export interface ScanResult {
  counts: Record<string, number>;
  baseline: Record<string, number>;
  diff: BaselineDiff;
  logoFiles: string[];
  staleExclusions: string[];
}

export const CHECKS: Record<BrandKey, 'text' | 'domain'>;
export const BASELINE_FILE: string;
export const EXCLUSIONS_FILE: string;
export const BRAND_FOLDERS: readonly string[];

export function nameForms(value: string): string[];
export function searchTerms(brand: BrandFolder): SearchTerms;
export function scanText(text: string, terms: SearchTerms): number[];
export function parseExclusions(text: string): Exclusion[];
export function compareBaseline(
  baseline: Record<string, number>,
  counts: Record<string, number>,
): BaselineDiff;
export function scanRepository(root: string): ScanResult;
