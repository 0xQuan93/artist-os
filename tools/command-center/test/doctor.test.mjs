import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CORE_FILES, diagnose, summarizePostizIntegration } from '../doctor.mjs';

describe('Command Center doctor', () => {
  it('treats the Postiz adapter and review helpers as boot-required core files', () => {
    assert.ok(CORE_FILES.includes('postiz-adapter.mjs'));
    assert.ok(CORE_FILES.includes('public/content-pipeline-utils.js'));
    assert.ok(CORE_FILES.includes('public/music-review-utils.js'));
    assert.ok(CORE_FILES.includes('public/approval-utils.js'));
  });

  it('reports Postiz without activating ambient credentials or leaking secrets', () => {
    const ambient = summarizePostizIntegration({ POSTIZ_API_KEY: 'ambient-secret' });
    assert.equal(ambient.enabled, false);
    assert.equal(ambient.configured, false);
    assert.equal(ambient.status, 'disabled-by-default');
    assert.equal(JSON.stringify(ambient).includes('ambient-secret'), false);

    const enabledMissingKey = summarizePostizIntegration({ ARTISTOS_ENABLE_POSTIZ: '1' });
    assert.equal(enabledMissingKey.enabled, true);
    assert.equal(enabledMissingKey.configured, false);
    assert.match(enabledMissingKey.status, /missing POSTIZ_API_KEY/);

    const configured = summarizePostizIntegration({
      ARTISTOS_ENABLE_POSTIZ: '1',
      POSTIZ_API_KEY: 'explicit-secret'
    });
    assert.equal(configured.configured, true);
    assert.match(configured.status, /confirmed handoff/);
    assert.equal(JSON.stringify(configured).includes('explicit-secret'), false);
  });

  it('passes on the current workspace without printing secrets', async () => {
    const result = await diagnose({
      environment: {
        ...process.env,
        ARTISTOS_ENABLE_POSTIZ: undefined,
        POSTIZ_API_KEY: undefined
      }
    });
    assert.equal(result.ok, true);
    assert.equal(result.coreFiles, true);
    assert.equal(result.integrations.default, 'disabled-by-default');
    assert.equal(result.integrations.postiz.status, 'disabled-by-default');
    assert.equal(JSON.stringify(result).includes('POSTIZ_API_KEY'), false);
  });
});
