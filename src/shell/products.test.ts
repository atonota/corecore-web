import { describe, expect, it } from 'vitest';

import { PRODUCT_IDS, readProducts } from './products';

describe('readProducts', () => {
  it('keeps the known products in the order of the server', () => {
    const rows = [...PRODUCT_IDS].reverse().map((id) => ({ id, title: 'x', path: `/${id}` }));
    expect(readProducts(rows)).toEqual(rows.map(({ id, path }) => ({ id, path })));
  });

  it.each([
    '/mail',
    '/mail/',
    '/g/mail',
    '/mail_app/inbox-1',
    '/drive/recent?type=drawing',
    '/drive/?type=drawing&sort_by=last-open',
  ])('accepts the path %s', (path) => {
    expect(readProducts([{ id: 'mail', path }])).toEqual([{ id: 'mail', path }]);
  });

  it.each([
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    '/mail\\x',
    '/mail//x',
    '/\t/evil.example',
    '\n/mail',
    '/mail\n',
    ' /mail',
    '/.//evil.example',
    '/../mail',
    '/%2F/evil.example',
    'javascript:alert(1)',
    'https://evil.example/mail',
    'mail',
    '/',
    '',
    '/mail#inbox',
    '/mail?type=drawing#inbox',
    '//evil.example?type=drawing',
    '/\\evil.example?type=drawing',
    '/../mail?type=drawing',
    '?type=drawing',
    '/?type=drawing',
    '/mail?',
    '/mail?type',
    '/mail?type=',
    '/mail?=drawing',
    '/mail?type=drawing&',
    '/mail?type=drawing&&sort=name',
    '/mail?type=a=b',
    '/mail?type=a?b=c',
    '/mail?next=%2F%2Fevil.example',
    '/mail?next=//evil.example',
    '/mail?next=/x',
    '/mail?next=javascript:alert',
    '/mail?next=evil.example',
    '/mail?type=a+b',
    '/mail?type=drawing\n',
    null,
    7,
  ])('refuses the path %j', (path) => {
    expect(readProducts([{ id: 'mail', path }])).toEqual([]);
  });

  it('drops unknown, malformed and repeated rows', () => {
    expect(
      readProducts([
        null,
        'mail',
        { id: 'crm', path: '/crm' },
        { id: 'toString', path: '/x' },
        { path: '/mail' },
        { id: 'mail', path: '/mail' },
        { id: 'mail', path: '/other' },
      ]),
    ).toEqual([{ id: 'mail', path: '/mail' }]);
  });

  it.each([undefined, null, {}, 'mail'])('reads %j as an empty list', (body) => {
    expect(readProducts(body)).toEqual([]);
  });
});
