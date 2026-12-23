import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The file that lets the Android app open the site without a browser bar. Strict JSON, or Android ignores it. */
describe('Android app link file', () => {
  it('names the Section E app and its signing key', () => {
    const file = join(import.meta.dirname, '..', '..', 'public', '.well-known', 'assetlinks.json');
    const links = JSON.parse(readFileSync(file, 'utf8'));
    expect(links).toHaveLength(1);
    expect(links[0].relation).toEqual(['delegate_permission/common.handle_all_urls']);
    expect(links[0].target.namespace).toBe('android_app');
    expect(links[0].target.package_name).toBe('app.vercel.section_e_lilac');
    expect(links[0].target.sha256_cert_fingerprints).toHaveLength(1);
    expect(links[0].target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });
});
