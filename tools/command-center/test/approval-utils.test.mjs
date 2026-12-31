import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  APPROVAL_NOTE_MIN_LENGTH,
  APPROVAL_STATUSES,
  approvalDecisionMatches,
  approvalNoteBlocker,
  normalizeApprovalStatus,
  stageApprovalDecision
} from '../public/approval-utils.js';

describe('Approval Room client contract', () => {
  it('normalizes only the known decision statuses', () => {
    assert.deepEqual(APPROVAL_STATUSES, ['pending', 'approved', 'hold', 'superseded']);
    assert.equal(normalizeApprovalStatus('approved'), 'approved');
    assert.equal(normalizeApprovalStatus('HOLD'), 'hold');
    assert.equal(normalizeApprovalStatus('unknown'), 'pending');
    assert.equal(normalizeApprovalStatus(''), 'pending');
  });

  it('requires a concrete note before approve, hold, or supersede', () => {
    assert.equal(approvalNoteBlocker('pending', ''), null);
    assert.equal(approvalNoteBlocker('pending', 'short'), null);
    assert.match(
      approvalNoteBlocker('approved', 'too short'),
      new RegExp(`${APPROVAL_NOTE_MIN_LENGTH}`)
    );
    assert.match(approvalNoteBlocker('hold', ''), /hold/);
    assert.match(approvalNoteBlocker('superseded', 'almost long enough!'), /superseded/);
    assert.equal(
      approvalNoteBlocker(
        'approved',
        'Keep the lead visual; the contrast reads as a deliberate night drop.'
      ),
      null
    );
  });

  it('verifies the persisted artifact decision after a dashboard reload', () => {
    const expected = {
      status: 'approved',
      note: 'Poster hierarchy and type lock are strong enough for construction.',
      updatedAt: '2026-12-31T12:00:00.000Z'
    };
    assert.equal(approvalDecisionMatches(structuredClone(expected), expected), true);
    assert.equal(
      approvalDecisionMatches({ ...expected, status: 'hold' }, expected),
      false
    );
    assert.equal(
      approvalDecisionMatches({ ...expected, note: 'different note text here!!' }, expected),
      false
    );
  });

  it('stages an approval transaction without mutating state a later save could reuse', () => {
    const currentState = {
      approvals: {},
      activity: [],
      metrics: []
    };
    const decision = {
      status: 'hold',
      note: 'Hold until the CTA contrast is fixed against the night field.',
      updatedAt: '2026-12-31T12:05:00.000Z'
    };
    const activity = {
      id: 'approval-activity',
      message: 'Poster marked hold.',
      type: 'approval',
      timestamp: decision.updatedAt
    };
    const staged = stageApprovalDecision(
      currentState,
      'assets/campaigns/example/poster.png',
      decision,
      activity
    );
    assert.equal(
      staged.approvals['assets/campaigns/example/poster.png'].status,
      'hold'
    );
    assert.equal(currentState.approvals['assets/campaigns/example/poster.png'], undefined);
    assert.equal(currentState.activity.length, 0);

    const laterUnrelatedSave = structuredClone(currentState);
    laterUnrelatedSave.metrics.push({ id: 'unrelated' });
    assert.equal(
      laterUnrelatedSave.approvals['assets/campaigns/example/poster.png'],
      undefined
    );
  });
});
