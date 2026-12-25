import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { LLMClient } from '../server/services/llm-service.js';

test('base and full URLs produce one chat path and use the configured model', async t => {
  const requests = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push([req.url, JSON.parse(body).model]);
    res.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));
  });
  server.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => server.close());
  for (const path of ['/v1', '/v1/', '/v1/chat/completions', '/v1/chat/completions/']) {
    const client = new LLMClient({
      baseUrl: `http://127.0.0.1:${server.address().port}${path}`,
      apiKey: 'test', defaultModel: 'k-exaone_v2.5',
    });
    await client.chat({ messages: [] });
    assert.deepEqual(requests.at(-1), ['/v1/chat/completions', 'k-exaone_v2.5']);
  }
});

test('a retry that stalls after sending headers still times out', { timeout: 5000 }, async t => {
  let attempts = 0;
  const server = createServer((req, res) => {
    if (++attempts === 1) return res.writeHead(503).end();
    res.write('{');
  });
  server.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const client = new LLMClient({
    baseUrl: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'test',
  });
  await assert.rejects(client.chat({ messages: [], timeout: 400, maxRetries: 1 }), /초과/);
  assert.equal(attempts, 2);
});

test('SQL writes across exports, rollback and interrupted job recovery', async t => {
  // Isolate the database module and its relative data directory from application data.
  const dir = await mkdtemp(join(process.cwd(), 'node_modules', 'runtime-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'config'));
  const file = join(dir, 'config', 'database.mjs');
  await copyFile('server/config/database.js', file);
  const { initDatabase, closeDatabase } = await import(pathToFileURL(file).href);
  const db = await initDatabase();
  const insert = db.prepare('INSERT INTO experiments (user_id, title, status) VALUES (1, ?, ?)');
  insert.run('a', 'running');
  insert.run('b', 'draft');
  assert.throws(() => db.transaction(() => {
    insert.run('rollback', 'draft');
    throw new Error('rollback');
  }), /rollback/);
  db.transaction(() => {
    insert.run('c', 'draft');
    insert.run('d', 'draft');
  });
  db.prepare('INSERT INTO optimization_runs (user_id, prompt_id) VALUES (1, 1)').run();
  closeDatabase();
  const reopened = await initDatabase();
  assert.deepEqual(reopened.prepare('SELECT status FROM experiments ORDER BY id').raw().values,
    [['failed'], ['draft'], ['draft'], ['draft']]);
  assert.equal(reopened.prepare('SELECT status FROM optimization_runs').get().status, 'stopped');
  closeDatabase();
});

test('legacy credentials stay with DeepSeek when changing providers', async t => {
  const keys = ['LLM_MODEL', 'LLM_API_KEY', 'LLM_BASE_URL', 'DEEPSEEK_API_KEY', 'DEEPSEEK_BASE_URL'];
  const previous = keys.map(key => process.env[key]);
  t.after(() => keys.forEach((key, i) => {
    if (previous[i] === undefined) delete process.env[key];
    else process.env[key] = previous[i];
  }));
  for (const key of keys) delete process.env[key];
  process.env.DEEPSEEK_API_KEY = 'legacy-test';
  const legacy = await import('../server/services/llm-service.js?legacy');
  assert.equal(legacy.publicModelConfig().defaultModel, 'deepseek-v4-pro');
  assert.equal(legacy.getLLMClient().config.baseUrl, 'https://api.deepseek.com');
  process.env.LLM_BASE_URL = 'https://api.exaone.ai/v1';
  const current = await import('../server/services/llm-service.js?current');
  assert.equal(current.publicModelConfig().defaultModel, 'k-exaone_v2.5');
  assert.equal(current.getLLMClient().config.apiKey, undefined);
});
