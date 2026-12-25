import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const web = join(__dirname, '..');
const html = readFileSync(join(web, 'index.html'), 'utf8');
const headers = readFileSync(join(web, 'public/_headers'), 'utf8');

function directives(policy: string): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const part of policy.split(';')) {
    const [name, ...vals] = part.trim().split(/\s+/);
    if (name) m.set(name, [...vals].sort());
  }
  return m;
}
const meta = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1] ?? '';
const header = /^\s*Content-Security-Policy:\s*(.+)$/m.exec(headers)?.[1] ?? '';

describe('content security policy', () => {
  test('the meta tag has exactly the policy the page needs', () => {
    const d = directives(meta);
    expect(d.get('default-src')).toEqual(["'self'"]);
    expect(d.get('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(d.get('img-src')).toEqual(["'self'", 'data:']); // no blob:
    expect(d.get('connect-src')).toEqual(["'self'"]);
    expect(d.get('base-uri')).toEqual(["'none'"]);
    expect(d.get('form-action')).toEqual(["'none'"]);
    expect(d.get('object-src')).toEqual(["'none'"]);
    expect(d.has('frame-ancestors')).toBe(false); // ignored in a meta tag
  });
  test('the _headers policy agrees with the meta tag on every shared directive', () => {
    const a = directives(meta);
    const b = directives(header);
    expect(a.size).toBeGreaterThan(5);
    for (const [name, vals] of a) expect(b.get(name), name).toEqual(vals);
    expect(b.get('frame-ancestors')).toEqual(["'none'"]);
    // the header carries nothing the meta tag lacks except frame-ancestors
    for (const name of b.keys()) if (name !== 'frame-ancestors') expect(a.has(name), name).toBe(true);
  });
  test('the other headers are present', () => {
    for (const h of [
      'X-Content-Type-Options: nosniff',
      'X-Frame-Options: DENY',
      'Referrer-Policy: no-referrer',
      'Cross-Origin-Opener-Policy: same-origin',
      'Cross-Origin-Resource-Policy: same-origin',
    ])
      expect(headers).toContain(h);
    expect(headers).toMatch(/Permissions-Policy: .*camera=\(\).*microphone=\(\)/);
    expect(headers).toMatch(/\/\*\.wasm\n\s+Content-Type: application\/wasm/);
  });
});

describe('head and sharing', () => {
  test('title, description, favicon, share placeholder', () => {
    expect(html).toMatch(/<title>[^<]{10,}<\/title>/);
    expect(html).toMatch(/name="description"\s+content="[^"]{40,}"/);
    expect(html).toContain('rel="icon" type="image/svg+xml" href="favicon.svg"');
    expect(html).toContain('<!--share-tags-->');
  });
});
