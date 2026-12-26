import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertPipelineWrite,
  contentReadiness,
  ContentPipelineError,
  nextPipelineStatus,
  PIPELINE_COLUMNS,
  pipelineAdvanceBlocker,
  pipelineWriteBlocker,
  requiresPostedConfirmation
} from '../public/content-pipeline-utils.js';

const completePackage = {
  status: 'review',
  hook: 'Tonight the room is live.',
  content: 'Release night starts now.',
  assetPath: 'content/posters/release-night.png',
  cta: 'Open the stream',
  approvalStatus: 'approved'
};

describe('content pipeline finish-line helpers', () => {
  it('keeps the canonical board columns', () => {
    assert.deepEqual(PIPELINE_COLUMNS, ['idea', 'creating', 'review', 'ready', 'posted']);
    assert.equal(nextPipelineStatus('review'), 'ready');
    assert.equal(nextPipelineStatus('ready'), 'posted');
    assert.equal(nextPipelineStatus('posted'), null);
  });

  it('scores package readiness from the five finish-line fields', () => {
    assert.deepEqual(contentReadiness(completePackage), {
      complete: 5,
      total: 5,
      missing: []
    });
    assert.deepEqual(contentReadiness({ ...completePackage, approvalStatus: 'draft', cta: '' }).missing, [
      'CTA',
      'approval'
    ]);
  });

  it('blocks ready until the package is complete', () => {
    assert.match(
      pipelineAdvanceBlocker({ ...completePackage, approvalStatus: 'draft' }, 'ready'),
      /approval/
    );
    assert.equal(pipelineAdvanceBlocker(completePackage, 'ready'), null);
  });

  it('blocks posted without ready status or live artist approval', () => {
    assert.equal(
      pipelineAdvanceBlocker({ ...completePackage, status: 'review' }, 'posted'),
      'Only ready packages can be marked posted'
    );
    assert.equal(
      pipelineAdvanceBlocker({ ...completePackage, status: 'ready', approvalStatus: 'draft' }, 'posted'),
      'Artist approval is required before marking posted'
    );
    assert.equal(
      pipelineAdvanceBlocker({ ...completePackage, status: 'ready' }, 'posted'),
      null
    );
  });

  it('requires confirmation only for the posted delivery step', () => {
    assert.equal(requiresPostedConfirmation('ready'), false);
    assert.equal(requiresPostedConfirmation('posted'), true);
  });

  it('applies the same finish-line gates to writes, not only Advance', () => {
    assert.match(
      pipelineWriteBlocker(null, { ...completePackage, status: 'ready', approvalStatus: 'draft' }),
      /approval/
    );
    assert.equal(
      pipelineWriteBlocker(
        { ...completePackage, status: 'review' },
        { ...completePackage, status: 'ready' }
      ),
      null
    );
    assert.equal(
      pipelineWriteBlocker(
        { ...completePackage, status: 'review' },
        { ...completePackage, status: 'posted' }
      ),
      'Only ready packages can be marked posted'
    );
    assert.equal(
      pipelineWriteBlocker(
        { ...completePackage, status: 'ready', approvalStatus: 'approved' },
        { ...completePackage, status: 'posted', approvalStatus: 'draft' }
      ),
      'Artist approval is required before marking posted'
    );
    assert.equal(
      pipelineWriteBlocker(
        { ...completePackage, status: 'ready', approvalStatus: 'approved' },
        { ...completePackage, status: 'ready', approvalStatus: 'draft' }
      ),
      null
    );
  });

  it('rejects illegal pipeline writes with a conflict error', () => {
    assert.throws(
      () => assertPipelineWrite(
        [{ id: 'pkg-1', ...completePackage, status: 'creating' }],
        [{ id: 'pkg-1', ...completePackage, status: 'posted' }]
      ),
      (error) => error instanceof ContentPipelineError
        && error.status === 409
        && /Only ready packages can be marked posted/.test(error.message)
    );
    assert.doesNotThrow(() => assertPipelineWrite(
      [{ id: 'pkg-1', ...completePackage, status: 'ready' }],
      [{ id: 'pkg-1', ...completePackage, status: 'posted' }]
    ));
  });

  it('validates packages that omit an id as new writes', () => {
    assert.throws(
      () => assertPipelineWrite(
        [],
        [{ ...completePackage, title: 'Unapproved', status: 'posted' }]
      ),
      (error) => error instanceof ContentPipelineError
        && error.status === 409
        && /Only ready packages can be marked posted/.test(error.message)
    );
    assert.throws(
      () => assertPipelineWrite(
        [],
        [{ ...completePackage, title: 'Incomplete', status: 'ready', approvalStatus: 'draft', cta: '' }]
      ),
      (error) => error instanceof ContentPipelineError && /before marking ready/.test(error.message)
    );
  });

  it('grandfathers an already-persisted ID-less package that stays on the same stage', () => {
    assert.doesNotThrow(() => assertPipelineWrite(
      [{ ...completePackage, title: 'Legacy posted', status: 'posted' }],
      [{ ...completePackage, title: 'Legacy posted', status: 'posted', notes: 'kept' }]
    ));
    assert.throws(
      () => assertPipelineWrite(
        [{ ...completePackage, title: 'Legacy idea', status: 'idea' }],
        [{ ...completePackage, title: 'Legacy idea', status: 'posted' }]
      ),
      (error) => error instanceof ContentPipelineError
        && /Only ready packages can be marked posted/.test(error.message)
    );
  });
});
