import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  normalizePipelineItem,
  normalizeState,
  pipelineStatusAfterHandoff
} from '../server.mjs';
import { buildPostizPayload, PostizError, settingsForIntegration } from '../postiz-adapter.mjs';

describe('content pipeline contract', () => {
  it('keeps local stages on idea → creating → review → ready → posted', () => {
    assert.equal(normalizePipelineItem({ status: 'scheduled' }).status, 'ready');
    assert.equal(normalizePipelineItem({ status: 'submitted' }).status, 'ready');
    assert.equal(normalizePipelineItem({ status: 'published' }).status, 'posted');
    assert.equal(normalizePipelineItem({ status: 'mystery' }).status, 'idea');
    assert.equal(normalizePipelineItem({ status: 'ready', scheduledAt: '2026-08-01T12:00:00.000Z' }).targetDate, '2026-08-01T12:00:00.000Z');
  });

  it('migrates both contentPipeline and legacy publishingQueue statuses', () => {
    const state = normalizeState({
      contentPipeline: [{ id: 'a', title: 'Live', status: 'scheduled' }],
      publishingQueue: [{ id: 'b', title: 'Legacy', status: 'submitted' }]
    });
    assert.deepEqual(state.contentPipeline.map((item) => [item.id, item.status]), [
      ['a', 'ready'],
      ['b', 'ready']
    ]);
  });

  it('maps Postiz handoff into canonical pipeline statuses', () => {
    assert.equal(pipelineStatusAfterHandoff('draft', 'ready'), 'ready');
    assert.equal(pipelineStatusAfterHandoff('draft', 'creating'), 'creating');
    assert.equal(pipelineStatusAfterHandoff('draft', 'review'), 'review');
    assert.equal(pipelineStatusAfterHandoff('draft', 'posted'), 'posted');
    assert.equal(pipelineStatusAfterHandoff('schedule', 'ready'), 'ready');
    assert.equal(pipelineStatusAfterHandoff('now', 'ready'), 'posted');
  });

  it('does not claim AI authorship on X by default', () => {
    assert.equal(settingsForIntegration('x').made_with_ai, false);
    assert.equal(settingsForIntegration('x', { madeWithAi: true }).made_with_ai, true);
  });

  it('accepts targetDate as a schedule fallback', () => {
    const now = new Date('2026-07-22T12:00:00.000Z');
    const payload = buildPostizPayload({
      item: { content: 'Manual stays default.', targetDate: '2026-07-22T18:00:00.000Z' },
      action: 'schedule',
      integration: { id: 'channel-1', identifier: 'x' },
      now
    });
    assert.equal(payload.date, '2026-07-22T18:00:00.000Z');
    assert.equal(payload.posts[0].settings.made_with_ai, false);
    assert.throws(() => buildPostizPayload({
      item: { content: 'Missing time' },
      action: 'schedule',
      integration: { id: 'channel-1', identifier: 'x' },
      now
    }), PostizError);
  });
});

describe('optional Postiz handoff endpoint', () => {
  let baseUrl;
  let previousEnv;
  let previousFetch;
  let server;
  let workspaceRoot;
  const calls = [];

  before(async () => {
    workspaceRoot = await mkdtemp(path.join(os.tmpdir(), 'artistos-postiz-handoff-'));
    await mkdir(path.join(workspaceRoot, 'catalog', 'operations'), { recursive: true });
    await writeFile(
      path.join(workspaceRoot, 'catalog', 'operations', 'command-center-state.json'),
      `${JSON.stringify({
        schemaVersion: 2,
        contentPipeline: [
          {
            id: 'pkg-1',
            title: 'Release night card',
            status: 'ready',
            approvalStatus: 'approved',
            content: 'Tonight the room is live.',
            integrationId: 'mock-x',
            scheduledAt: '2099-01-01T15:00:00.000Z'
          },
          {
            id: 'pkg-creating',
            title: 'Still shaping hook',
            status: 'creating',
            approvalStatus: 'approved',
            content: 'Draft export must not advance this package.',
            integrationId: 'mock-x'
          },
          {
            id: 'pkg-posted',
            title: 'Already posted package',
            status: 'posted',
            approvalStatus: 'approved',
            content: 'Draft export must not move this backward.',
            integrationId: 'mock-x'
          }
        ],
        activity: []
      }, null, 2)}\n`,
      'utf8'
    );

    previousEnv = {
      ARTISTOS_WORKSPACE_ROOT: process.env.ARTISTOS_WORKSPACE_ROOT,
      ARTISTOS_ENABLE_POSTIZ: process.env.ARTISTOS_ENABLE_POSTIZ,
      POSTIZ_API_KEY: process.env.POSTIZ_API_KEY,
      POSTIZ_API_URL: process.env.POSTIZ_API_URL
    };
    process.env.ARTISTOS_WORKSPACE_ROOT = workspaceRoot;
    process.env.ARTISTOS_ENABLE_POSTIZ = '1';
    process.env.POSTIZ_API_KEY = 'test-key';
    process.env.POSTIZ_API_URL = 'http://postiz.test';

    previousFetch = globalThis.fetch;
    globalThis.fetch = async (url, options = {}) => {
      const href = String(url);
      if (!href.startsWith('http://postiz.test/')) {
        return previousFetch(url, options);
      }
      calls.push({ url: href, method: options.method || 'GET', body: options.body });
      if (href.endsWith('/is-connected')) {
        return new Response(JSON.stringify({ connected: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      if (href.endsWith('/integrations')) {
        return new Response(JSON.stringify([
          { id: 'mock-x', name: 'OxQuan', identifier: 'x', disabled: false }
        ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (href.endsWith('/posts')) {
        return new Response(JSON.stringify([{ id: 'remote-1', group: 'g-1' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(JSON.stringify({ message: 'unexpected' }), { status: 500 });
    };

    const module = await import(`../server.mjs?postiz-handoff=${Date.now()}`);
    server = module.createCommandCenterServer();
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    globalThis.fetch = previousFetch;
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    if (workspaceRoot) await rm(workspaceRoot, { recursive: true, force: true });
  });

  it('records a Postiz post-now handoff as local posted without rogue statuses', async () => {
    const response = await fetch(`${baseUrl}/api/postiz/handoff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queueId: 'pkg-1', action: 'now', confirmed: true })
    });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.status, 'posted');
    assert.equal(payload.postiz.action, 'now');
    assert.equal(payload.postiz.channelId, 'mock-x');
    assert.ok(calls.some((call) => call.url.endsWith('/posts')));

    const dashboard = await (await fetch(`${baseUrl}/api/dashboard`)).json();
    const item = dashboard.state.contentPipeline.find((record) => record.id === 'pkg-1');
    assert.equal(item.status, 'posted');
    assert.equal(item.postiz.action, 'now');
    assert.equal(dashboard.state.contentPipeline.some((record) => ['scheduled', 'submitted'].includes(record.status)), false);
  });

  it('refuses unconfirmed handoff even when Postiz is explicitly enabled', async () => {
    const denied = await fetch(`${baseUrl}/api/postiz/handoff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queueId: 'pkg-1', action: 'draft', confirmed: false })
    });
    assert.equal(denied.status, 400);

    const status = await (await fetch(`${baseUrl}/api/postiz/status`)).json();
    assert.equal(status.configured, true);
    assert.equal(status.connected, true);
  });

  it('preserves non-ready stages when saving a Postiz draft', async () => {
    for (const [queueId, expectedStatus] of [
      ['pkg-creating', 'creating'],
      ['pkg-posted', 'posted']
    ]) {
      const response = await fetch(`${baseUrl}/api/postiz/handoff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ queueId, action: 'draft', confirmed: true })
      });
      assert.equal(response.status, 200, `draft handoff for ${queueId}`);
      const payload = await response.json();
      assert.equal(payload.status, expectedStatus);
      assert.equal(payload.postiz.action, 'draft');
    }

    const dashboard = await (await fetch(`${baseUrl}/api/dashboard`)).json();
    const creating = dashboard.state.contentPipeline.find((record) => record.id === 'pkg-creating');
    const posted = dashboard.state.contentPipeline.find((record) => record.id === 'pkg-posted');
    assert.equal(creating.status, 'creating');
    assert.equal(creating.postiz.action, 'draft');
    assert.equal(posted.status, 'posted');
    assert.equal(posted.postiz.action, 'draft');
  });
});
