import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const routes = path.resolve(__dirname, '../../src/routes');

describe('no accounts', () => {
  it('has no sign-in, sign-up, dashboard, or auth API routes', () => {
    const files = fs.readdirSync(routes, { recursive: true }).map(String);
    for (const f of files) expect(f).not.toMatch(/sign-in|sign-up|dashboard|forgot-password|api[\\/]auth/);
    const tree = fs.readFileSync(path.resolve(routes, '../routeTree.gen.ts'), 'utf8');
    expect(tree).not.toMatch(/'\/(sign-in|sign-up|dashboard)'/);
  });

  it('sends no email: no email binding or sending code anywhere in src', () => {
    const src = path.resolve(routes, '..');
    const all = fs.readdirSync(src, { recursive: true }).map(String).filter((f) => /\.(ts|tsx)$/.test(f));
    for (const f of all) {
      const text = fs.readFileSync(path.join(src, f), 'utf8');
      expect(text, f).not.toMatch(/env\.EMAIL|\.send\(\s*\{\s*to:|nodemailer|sendmail|mailto:/i);
    }
    const wrangler = fs.readFileSync(path.resolve(routes, '../../wrangler.jsonc'), 'utf8');
    expect(wrangler).not.toMatch(/EMAIL|send_email/);
  });

  it('keeps the D1 binding Layerwise needs, and never uses it', () => {
    const wrangler = fs.readFileSync(path.resolve(routes, '../../wrangler.jsonc'), 'utf8');
    // The Layerwise app recognizes the project by this binding (see README).
    expect(wrangler).toMatch(/"d1_databases"[\s\S]*"binding":\s*"DB"/);
    const src = path.resolve(routes, '..');
    const all = fs.readdirSync(src, { recursive: true }).map(String).filter((f) => /\.(ts|tsx)$/.test(f));
    for (const f of all) {
      expect(fs.readFileSync(path.join(src, f), 'utf8'), f).not.toMatch(/env\.DB\b|drizzle|cloudflare:workers/);
    }
  });
});
