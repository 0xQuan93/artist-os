export const PIPELINE_COLUMNS = Object.freeze([
  'idea',
  'creating',
  'review',
  'ready',
  'posted'
]);

export function contentPackageChecks(item = {}) {
  return [
    ['hook', Boolean(String(item.hook || '').trim())],
    ['copy', Boolean(String(item.content || '').trim())],
    ['asset', Boolean(String(item.assetPath || '').trim())],
    ['CTA', Boolean(String(item.cta || '').trim())],
    ['approval', item.approvalStatus === 'approved']
  ];
}

export function contentReadiness(item = {}) {
  const checks = contentPackageChecks(item);
  return {
    complete: checks.filter(([, ok]) => ok).length,
    total: checks.length,
    missing: checks.filter(([, ok]) => !ok).map(([label]) => label)
  };
}

export function nextPipelineStatus(status) {
  const index = PIPELINE_COLUMNS.indexOf(status);
  if (index < 0 || index >= PIPELINE_COLUMNS.length - 1) return null;
  return PIPELINE_COLUMNS[index + 1];
}

/**
 * Returns a human-readable blocker, or null when the advance is allowed.
 * Ready requires a complete package; posted requires ready + live artist approval.
 */
export function pipelineAdvanceBlocker(item = {}, nextStatus) {
  if (nextStatus === 'ready') {
    const readiness = contentReadiness(item);
    if (readiness.missing.length) {
      return `Complete ${readiness.missing.join(', ')} before marking ready`;
    }
    return null;
  }

  if (nextStatus === 'posted') {
    if (item.status !== 'ready') {
      return 'Only ready packages can be marked posted';
    }
    if (item.approvalStatus !== 'approved') {
      return 'Artist approval is required before marking posted';
    }
    return null;
  }

  return null;
}

export function requiresPostedConfirmation(nextStatus) {
  return nextStatus === 'posted';
}

/**
 * Blocks illegal stage writes (API or edit form), not only the Advance button.
 * Entering ready still needs a complete package; entering posted still needs a
 * prior ready stage plus live artist approval. Unchanged stages stay writable
 * so approval can be withdrawn on a ready package without demoting it.
 */
export function pipelineWriteBlocker(previousItem, nextItem = {}) {
  const previousStatus = previousItem?.status || null;
  const nextStatus = nextItem?.status || 'idea';

  if (previousStatus === nextStatus) return null;

  if (nextStatus === 'ready') {
    return pipelineAdvanceBlocker(nextItem, 'ready');
  }

  if (nextStatus === 'posted') {
    const probe = {
      ...nextItem,
      status: previousStatus === 'ready' ? 'ready' : previousStatus || 'idea'
    };
    return pipelineAdvanceBlocker(probe, 'posted');
  }

  return null;
}

export function assertPipelineWrite(previousItems, nextItems) {
  const previousById = new Map(
    (Array.isArray(previousItems) ? previousItems : [])
      .filter((item) => item && item.id != null)
      .map((item) => [item.id, item])
  );

  for (const item of Array.isArray(nextItems) ? nextItems : []) {
    if (!item || item.id == null) continue;
    const blocker = pipelineWriteBlocker(previousById.get(item.id) || null, item);
    if (blocker) {
      const label = String(item.title || item.id).trim() || String(item.id);
      throw new ContentPipelineError(`${label}: ${blocker}`);
    }
  }
}

export class ContentPipelineError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.name = 'ContentPipelineError';
    this.status = status;
  }
}
