import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api } from '@/lib/client-api';

let server: Server;
let base = '';

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      if (req.url === '/refused') {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: { code: 'closed', message: 'Time is up.' } }));
      }
      if (req.url === '/too-large') return res.writeHead(413).end('<html>Payload too large</html>');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ method: req.method, type: req.headers['content-type'] ?? null, body: Buffer.concat(chunks).toString() }));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

interface Echo {
  method: string;
  type: string | null;
  body: string;
}

describe('api', () => {
  it('reads without a body and sends JSON with one', async () => {
    expect(await api<Echo>(`${base}/x`)).toEqual({ ok: true, data: { method: 'GET', type: null, body: '' } });
    expect(await api<Echo>(`${base}/x`, { a: 1 })).toEqual({ ok: true, data: { method: 'POST', type: 'application/json', body: '{"a":1}' } });
  });

  it('sends a form with its files as they are', async () => {
    const form = new FormData();
    form.set('file', new File(['hello'], 'plan.xlsx'));
    const res = await api<Echo>(`${base}/x`, form);
    expect(res.ok && res.data.type).toMatch(/^multipart\/form-data; boundary=/);
    expect(res.ok && res.data.body).toContain('filename="plan.xlsx"');
  });

  it('gives the server’s own message, or a plain one when the host answers for it', async () => {
    expect(await api(`${base}/refused`, {})).toEqual({ ok: false, status: 409, code: 'closed', error: 'Time is up.' });
    expect(await api(`${base}/too-large`, new FormData())).toMatchObject({ status: 413, error: 'That file is too large for the server to accept.' });
  });

  it('says when there is no connection', async () => {
    expect(await api('http://127.0.0.1:1/x')).toMatchObject({ ok: false, status: 0, code: 'network' });
  });
});
