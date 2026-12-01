import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WorkspaceIdentity } from '../shell/header/WorkspaceIdentity';
import loginMessages from '../auth/messages.json';
import productMessages from '../auth/product/messages.json';

describe('Kullanıcının gördüğü ürün adı', () => {
  it.each([
    ['index.html', 'corecore'],
    ['src/shell/harness/index.html', 'corecore kabuk deneme sayfası'],
    ['src/views/collection/preview/index.html', 'corecore koleksiyon örneği'],
    ['src/views/record/harness/index.html', 'corecore kayıt ekranı deneme sayfası'],
  ])('%s sayfasının başlığında corecore görünür', (path, title) => {
    const source = readFileSync(path, 'utf8');
    expect(source.match(/<title>([^<]*)<\/title>/)?.[1]).toBe(title);
  });

  it('üst çubukta corecore görünür', () => {
    render(<WorkspaceIdentity environment="example" mode="ask" />);
    expect(screen.queryByText(/^atonota$/i)).not.toBeInTheDocument();
    expect(screen.getByText('corecore', { exact: true })).toBeVisible();
  });

  it('giriş ekranı ve kimlik ürünü çevirileri idp pass adını kullanır', () => {
    for (const language of ['en', 'tr'] as const) {
      expect(loginMessages[language].brand).toBe('idp pass');
      expect(productMessages[language].title).toBe('idp pass');
      expect(JSON.stringify([loginMessages[language], productMessages[language]])).not.toMatch(
        /\batonota\b/i,
      );
    }
  });
});
