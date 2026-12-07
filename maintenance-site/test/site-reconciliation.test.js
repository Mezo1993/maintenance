'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { decideSiteReconciliation } = require('../netlify/functions/lib/site-reconciliation');

const valid = {
  canonicalSiteIds: ['site-a', 'site-b'],
  proposedSiteId: 'site-a',
  evidenceVerified: true,
  reviewerId: 'reviewer-1',
  approverId: 'approver-2',
  sourceUnchanged: true,
  explicitApproval: true
};

test('accepts a canonical mapping only after independent evidence-backed approval', () => {
  assert.deepEqual(decideSiteReconciliation(valid), {
    status: 'approved_for_separate_execution_review',
    siteId: 'site-a'
  });
});

test('rejects malformed input and malformed canonical catalogue', () => {
  assert.equal(decideSiteReconciliation(null).reason, 'invalid_input');
  assert.equal(decideSiteReconciliation({ ...valid, canonicalSiteIds: ['site-a', ' '] }).reason,
    'invalid_canonical_catalogue');
});

test('rejects non-canonical and display-name-like proposals', () => {
  assert.equal(decideSiteReconciliation({ ...valid, proposedSiteId: 'Site A' }).reason,
    'non_canonical_site');
  assert.equal(decideSiteReconciliation({ ...valid, proposedSiteId: '' }).reason,
    'non_canonical_site');
});

test('rejects unverified evidence', () => {
  assert.equal(decideSiteReconciliation({ ...valid, evidenceVerified: false }).reason,
    'evidence_not_verified');
});

test('requires two distinct reviewer and approver identities', () => {
  assert.equal(decideSiteReconciliation({ ...valid, reviewerId: 'same', approverId: 'same' }).reason,
    'independent_review_required');
  assert.equal(decideSiteReconciliation({ ...valid, approverId: '' }).reason,
    'independent_review_required');
});

test('rejects a source row changed after review', () => {
  assert.equal(decideSiteReconciliation({ ...valid, sourceUnchanged: false }).reason,
    'source_changed_since_review');
});

test('requires explicit approval for the exact proposed mapping', () => {
  assert.equal(decideSiteReconciliation({ ...valid, explicitApproval: false }).reason,
    'explicit_approval_required');
});

test('fails closed for omitted or non-boolean gate values', () => {
  const { explicitApproval, ...missingApproval } = valid;
  assert.equal(decideSiteReconciliation(missingApproval).reason, 'explicit_approval_required');
  assert.equal(decideSiteReconciliation({ ...valid, evidenceVerified: 'yes' }).reason,
    'evidence_not_verified');
});
