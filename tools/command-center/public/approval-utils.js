export const APPROVAL_STATUSES = Object.freeze(['pending', 'approved', 'hold', 'superseded']);
export const APPROVAL_NOTE_MIN_LENGTH = 20;

export function normalizeApprovalStatus(value) {
  const status = String(value || '').trim().toLowerCase();
  return APPROVAL_STATUSES.includes(status) ? status : 'pending';
}

export function approvalNoteBlocker(status, note) {
  const normalized = normalizeApprovalStatus(status);
  if (normalized === 'pending') return null;
  const trimmed = String(note || '').trim();
  if (trimmed.length < APPROVAL_NOTE_MIN_LENGTH) {
    return `Record a concrete review note of at least ${APPROVAL_NOTE_MIN_LENGTH} characters before marking ${normalized}`;
  }
  return null;
}

export function approvalDecisionMatches(persisted, expected) {
  if (!persisted || !expected) return false;
  return persisted.status === expected.status
    && persisted.note === expected.note
    && persisted.updatedAt === expected.updatedAt;
}

export function stageApprovalDecision(currentState, assetPath, decision, activity) {
  const stagedState = structuredClone(currentState);
  stagedState.approvals = stagedState.approvals || {};
  stagedState.activity = Array.isArray(stagedState.activity)
    ? stagedState.activity
    : [];
  stagedState.approvals[assetPath] = structuredClone(decision);
  stagedState.activity.unshift(structuredClone(activity));
  stagedState.activity = stagedState.activity.slice(0, 100);
  return stagedState;
}
