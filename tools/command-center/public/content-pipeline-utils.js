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

function pipelineItemId(item) {
  if (item == null || item.id == null) return null;
  const id = String(item.id).trim();
  return id || null;
}

function pipelineItemLabel(item) {
  return String(item?.title || pipelineItemId(item) || 'Untitled content').trim() || 'Untitled content';
}

export function assertPipelineWrite(previousItems, nextItems) {
  const previousList = Array.isArray(previousItems) ? previousItems : [];
  const previousById = new Map(
    previousList
      .filter((item) => pipelineItemId(item))
      .map((item) => [pipelineItemId(item), item])
  );
  const previousWithoutId = previousList.filter((item) => item && !pipelineItemId(item));
  const matchedWithoutId = new Set();

  for (const item of Array.isArray(nextItems) ? nextItems : []) {
    if (!item) continue;
    const id = pipelineItemId(item);
    let previous = id ? (previousById.get(id) || null) : null;

    // ID-less records cannot skip the gate. Grandfather only an already-persisted
    // ID-less package that keeps the same title and stage, so later full-state
    // saves (approvals, metrics) do not brick an older workspace.
    if (!id) {
      const matchIndex = previousWithoutId.findIndex((previousItem, index) => (
        !matchedWithoutId.has(index)
        && previousItem.status === item.status
        && String(previousItem.title || '') === String(item.title || '')
      ));
      if (matchIndex >= 0) {
        matchedWithoutId.add(matchIndex);
        previous = previousWithoutId[matchIndex];
      }
    }

    const blocker = pipelineWriteBlocker(previous, item);
    if (blocker) {
      throw new ContentPipelineError(`${pipelineItemLabel(item)}: ${blocker}`);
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
