'use strict';

/**
 * Pure review gate for a proposed legacy site mapping.
 *
 * This helper does not read records, authenticate reviewers, verify evidence,
 * write data, or authorize production changes. Callers must obtain those facts
 * from trusted systems. It deliberately requires independent reviewer and
 * approver identities and an unchanged source snapshot.
 */
function decideSiteReconciliation(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { status: 'unresolved', reason: 'invalid_input' };
  }

  const {
    canonicalSiteIds,
    proposedSiteId,
    evidenceVerified,
    reviewerId,
    approverId,
    sourceUnchanged,
    explicitApproval
  } = input;

  if (!Array.isArray(canonicalSiteIds) ||
      canonicalSiteIds.some(id => typeof id !== 'string' || !id.trim())) {
    return { status: 'unresolved', reason: 'invalid_canonical_catalogue' };
  }

  if (typeof proposedSiteId !== 'string' || !proposedSiteId.trim() ||
      !canonicalSiteIds.includes(proposedSiteId)) {
    return { status: 'unresolved', reason: 'non_canonical_site' };
  }

  if (evidenceVerified !== true) {
    return { status: 'unresolved', reason: 'evidence_not_verified' };
  }

  if (typeof reviewerId !== 'string' || !reviewerId.trim() ||
      typeof approverId !== 'string' || !approverId.trim() ||
      reviewerId === approverId) {
    return { status: 'unresolved', reason: 'independent_review_required' };
  }

  if (sourceUnchanged !== true) {
    return { status: 'unresolved', reason: 'source_changed_since_review' };
  }

  if (explicitApproval !== true) {
    return { status: 'unresolved', reason: 'explicit_approval_required' };
  }

  return { status: 'approved_for_separate_execution_review', siteId: proposedSiteId };
}

module.exports = { decideSiteReconciliation };
