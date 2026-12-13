/**
 * DocType schema cache (G-63, AJA-6422).
 *
 * The cache key is the scope plus an entry key. The scope is the tenant site, the session user and
 * the `meta_hash` value from the bootstrap response (`get_bootstrap`).
 * The cache holds a single scope at a time. When the scope changes, every entry is dropped.
 * So a schema from an old `meta_hash`, another tenant or another user is never returned.
 *
 * The cache lives in memory. It is cleared on sign-out and when the session expires (`auth.ts`).
 * There is no persistent browser layer (IndexedDB) in this version.
 */

export interface SchemaScope {
  /** Origin of the tenant site. Example: `https://kiraci.example.test`. */
  tenant: string;
  /** Session user name. */
  user: string;
  /** `meta_hash` from the bootstrap response. */
  metaHash: string;
}

export interface SchemaCache<T> {
  get(scope: SchemaScope, key: string): T | undefined;
  set(scope: SchemaScope, key: string, value: T): void;
  /** Drops every entry. Called on sign-out and when the session expires. */
  clear(): void;
  size(): number;
}

function scopeId(scope: SchemaScope): string {
  return JSON.stringify([scope.tenant, scope.user, scope.metaHash]);
}

export function createSchemaCache<T>(): SchemaCache<T> {
  let currentScope: string | undefined;
  const entries = new Map<string, T>();

  /** Switches to the given scope. A different scope drops every entry of the old one. */
  function enter(scope: SchemaScope): void {
    const id = scopeId(scope);
    if (id === currentScope) return;
    entries.clear();
    currentScope = id;
  }

  return {
    get(scope, key) {
      enter(scope);
      return entries.get(key);
    },
    set(scope, key, value) {
      enter(scope);
      entries.set(key, value);
    },
    clear() {
      entries.clear();
      currentScope = undefined;
    },
    size() {
      return entries.size;
    },
  };
}

/**
 * The application's shared schema cache. The record view uses it.
 * The value type is kept open here so the auth layer can clear it without the record view types.
 */
export const sharedSchemaCache: SchemaCache<unknown> = createSchemaCache<unknown>();
