import { describe, expect, it } from 'vitest';

import { createSchemaCache, type SchemaScope } from './schema-cache';

const SCOPE: SchemaScope = {
  tenant: 'https://kiraci-a.example.test',
  user: 'ayse@example.test',
  metaHash: 'a'.repeat(64),
};

describe('createSchemaCache (G-63)', () => {
  it('aynı kapsamda kaydedilen şemayı geri verir', () => {
    const cache = createSchemaCache<string>();
    cache.set(SCOPE, 'Leave Application::tr', 'şema-v1');
    expect(cache.get(SCOPE, 'Leave Application::tr')).toBe('şema-v1');
    expect(cache.get(SCOPE, 'Leave Application::en')).toBeUndefined();
  });

  it('meta_hash değişince eski şemayı vermez ve siler', () => {
    const cache = createSchemaCache<string>();
    cache.set(SCOPE, 'Leave Application::tr', 'şema-v1');

    const newHash = { ...SCOPE, metaHash: 'b'.repeat(64) };
    expect(cache.get(newHash, 'Leave Application::tr')).toBeUndefined();
    // The old hash does not come back either. The old entry is gone.
    expect(cache.get(SCOPE, 'Leave Application::tr')).toBeUndefined();
    expect(cache.size()).toBe(0);
  });

  it('kiracı değişince önbelleği siler', () => {
    const cache = createSchemaCache<string>();
    cache.set(SCOPE, 'Leave Application::tr', 'şema-a');
    cache.set(SCOPE, 'Employee::tr', 'şema-b');

    const otherTenant = { ...SCOPE, tenant: 'https://kiraci-b.example.test' };
    expect(cache.get(otherTenant, 'Leave Application::tr')).toBeUndefined();
    expect(cache.size()).toBe(0);
    expect(cache.get(SCOPE, 'Employee::tr')).toBeUndefined();
  });

  it('kullanıcı değişince önbelleği siler', () => {
    const cache = createSchemaCache<string>();
    cache.set(SCOPE, 'Leave Application::tr', 'şema-a');

    cache.set({ ...SCOPE, user: 'mehmet@example.test' }, 'Employee::tr', 'şema-b');
    expect(cache.size()).toBe(1);
    expect(cache.get(SCOPE, 'Leave Application::tr')).toBeUndefined();
  });

  it('clear bütün kayıtları siler', () => {
    const cache = createSchemaCache<string>();
    cache.set(SCOPE, 'Leave Application::tr', 'şema-v1');
    cache.clear();
    expect(cache.size()).toBe(0);
    expect(cache.get(SCOPE, 'Leave Application::tr')).toBeUndefined();
  });
});
