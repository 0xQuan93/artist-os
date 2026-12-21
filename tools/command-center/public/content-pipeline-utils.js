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
