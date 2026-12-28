// The address check before a request. The table was compared with the rule of the identity service.
import { describe, expect, it } from 'vitest';

import { acceptAddress, addressProblem, emailProblem } from './address';

const ADDRESS_CASES: [address: string, problem: string | undefined][] = [
  ['https://ornek.com/giris', undefined],
  ['https://ornek.com/', undefined],
  ['https://a-1.ornek.com:8443/x?y=1&z=%20', undefined],
  ['http://ornek.com/x', 'addressHttps'],
  ['HTTPS://ornek.com/x', 'addressHttps'],
  ['ornek.com/x', 'addressHttps'],
  ['http://localhost:3000/x', 'addressLocalhost'],
  ['https://localhost/x', 'addressLocalhost'],
  ['https://ornek.com', 'addressPath'],
  ['https://ornek.com?x=1', 'addressPath'],
  ['https://ornek.com/x#y', 'addressMark'],
  ['https://*.ornek.com/x', 'addressMark'],
  ['https://ornek.com/%2A', 'addressMark'],
  ['https://Ornek.com/x', 'addressCase'],
  ['https://örnek.com/x', 'addressInvalid'],
  ['https://ornek.com/a b', 'addressInvalid'],
  ['https://ornek.com/a\\b', 'addressInvalid'],
  ['https://kisi:sir@ornek.com/x', 'addressInvalid'],
  ['https://ornek/x', 'addressInvalid'],
  ['https://10.0.0.1/x', 'addressIp'],
  ['https://-ornek.com/x', 'addressInvalid'],
  ['https://ornek.com:443/x', 'addressPort'],
  ['https://ornek.com:0443/x', 'addressPort'],
  ['https://ornek.com:70000/x', 'addressPort'],
  ['https://ornek.com:/x', 'addressPort'],
  ['https://[::1]/x', 'addressIp'],
  ['https://10.0.0.1:8443/x', 'addressIp'],
  ['https://ornek.com/a/../b', 'addressInvalid'],
  ['https://ornek.com/%2e%2E/b', 'addressInvalid'],
  ['https://ornek.com/x?', 'addressInvalid'],
  [`https://${'a'.repeat(64)}.com/x`, 'addressInvalid'],
  [`https://ornek.com/${'a'.repeat(2048)}`, 'addressInvalid'],
];

describe('addressProblem', () => {
  it.each(ADDRESS_CASES)('%s: %s', (address, problem) => {
    expect(addressProblem(address)).toBe(problem);
  });
});

describe('emailProblem', () => {
  it.each([
    ['ad@example.com', undefined],
    ['Ad.Soyad+1@Alt.Example.com', undefined],
    ['ad', 'emailInvalid'],
    ['ad@example', 'emailInvalid'],
    ['ad@@example.com', 'emailInvalid'],
    ['ad..soyad@example.com', 'emailInvalid'],
    ['ad soyad@example.com', 'emailInvalid'],
    ['ad@-example.com', 'emailInvalid'],
    [`${'a'.repeat(65)}@example.com`, 'emailInvalid'],
  ])('%s: %s', (email, problem) => {
    expect(emailProblem(email)).toBe(problem);
  });
});

describe('acceptAddress', () => {
  it.each([
    ['https://id.example.test', 'https://id.example.test/idpass-invitations'],
    ['https://id.example.test/', 'https://id.example.test/idpass-invitations'],
    ['https://id.example.test:8443//', 'https://id.example.test:8443/idpass-invitations'],
    ['https://id.example.test/?a=1#b', 'https://id.example.test/idpass-invitations'],
  ])('%s', (service, address) => expect(acceptAddress(service)).toBe(address));
});
