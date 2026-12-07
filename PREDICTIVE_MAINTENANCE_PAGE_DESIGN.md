# Predictive Maintenance Page — Functional and Technical Design

**Date:** 2026-12-06  
**Status:** Design only; no production implementation.  
**Purpose:** Define a trustworthy predictive-maintenance capability that can be introduced into the existing maintenance platform without replacing current workflows or fabricating predictions.

## 1. Product boundary

The predictive-maintenance page supplements, and never silently replaces:
- corrective maintenance requests and work orders;
- preventive maintenance plans and checklists;
- technician inspections and manual readings;
- equipment status and safety procedures.

A prediction is a decision-support signal, not proof of a fault and not an automatic work order. Safety-critical response must follow existing safety escalation and isolation procedures without waiting for a model.

The page must be hidden or show a clear “insufficient data” state when data quality or history is inadequate. It must not manufacture scores from missing readings.

## 2. Main page sections

1. **Fleet overview:** number of monitored assets, assets with sufficient data, active warnings, overdue inspections, disconnected sensors (only when a real device integration exists).
2. **Risk queue:** equipment ranked by explainable risk band, last evidence time, site, asset ID/barcode, and recommended human review.
3. **Asset trend view:** selected measurements and operating history over time, with units, timestamps, source, quality flags, and threshold bands.
4. **Failure and maintenance history:** confirmed faults, work orders, downtime intervals, PM executions, replaced parts, and inspection findings.
5. **Prediction explanation:** contributing evidence, model/rule version, observation window, confidence/uncertainty, and limitations.
6. **Review and disposition:** engineer review, supervisor operational follow-up, manager escalation/approval where required, and recorded reason for dismissing or accepting a signal.
7. **Data quality:** missing samples, stale readings, implausible values, sensor calibration state, clock drift, duplicate/replayed readings, and equipment-to-device binding status.

All lists, charts, and detail panels must apply the viewer's trusted site scope. Do not use UI-only site filters.

## 3. Risk levels and user language

Use explicit labels:
- **Critical:** verified rule or validated model indicates immediate review under an approved safety/operational policy.
- **High:** strong evidence requiring prioritized engineering assessment.
- **Medium:** emerging pattern requiring planned inspection or closer monitoring.
- **Low:** no current elevated signal within the evaluated data window.
- **Insufficient data:** cannot calculate a defensible result.
- **Stale data:** last valid measurement is older than the configured freshness window.
- **Sensor fault / quality issue:** reading cannot be trusted.

Never display a numeric “failure probability” unless the model has been calibrated and validated against representative, labeled failure history. A heuristic score must be named “indicator score” and must not be presented as probability.

Every risk label must show:
- evaluated-at timestamp;
- data window and sample count;
- last valid sample time;
- rule/model name and version;
- main contributing factors;
- uncertainty/limitations;
- next recommended human action.

## 4. Data prerequisites

### Asset context
- stable existing equipment ID and barcode;
- equipment type, model, manufacturer, age/commissioning date where known;
- site and asset lifecycle state;
- criticality and consequence-of-failure classification approved by engineering/management;
- operating conditions and duty cycle where available.

### Maintenance history
- fault codes and verified failure descriptions;
- opened/closed work-order timestamps and actual downtime intervals;
- diagnosis, corrective action, parts replaced, and post-repair test;
- PM plan version, due dates, completed checklist results, deferrals and reasons;
- inspection readings and technician observations;
- repeat failure links without inventing missing history.

### Telemetry (future, only after hardware approval)
- device identity and binding to stable equipment ID;
- metric name, value, unit, measurement time, receive time, quality, sequence/idempotency key;
- device/gateway identity and calibration metadata;
- explicit freshness, missing-data, and offline semantics.

No sensor metric, unit, sample rate, or failure threshold is assumed before real hardware and engineering evidence exist.

## 5. Analytics maturity stages

### Stage A — Deterministic rules
Use only approved engineering thresholds and validated conditions. Examples include repeated threshold excursions, abnormal temperature trend, excessive vibration relative to an approved baseline, unusual runtime accumulation, or repeated fault recurrence. Rules require metric-specific units, valid sample count, duration, hysteresis, and stale-data handling.

### Stage B — Statistical trend indicators
Use transparent trend/change detection only after sufficient clean history exists. Show the window, baseline, method, and uncertainty. Do not infer causation.

### Stage C — Supervised predictive models
Only after there is a representative labeled dataset with confirmed failure events and reliable time-to-event labels. Require temporal validation, site/equipment-family separation where appropriate, leakage checks, calibration, precision/recall analysis, false-alarm cost analysis, drift monitoring, and a human-reviewed pilot.

### Stage D — Controlled operational decision support
A model may suggest inspection or engineering review. It must not autonomously close work, change asset status, order parts, or create/assign/close work orders without an explicitly approved workflow and audit trail.

## 6. Workflow and responsibilities

- **Technician:** records inspections, actual readings, observed symptoms, and completed actions for assigned work.
- **Maintenance Supervisor:** reviews operational alerts, prioritizes inspection work, and coordinates technicians.
- **Maintenance Engineer:** owns technical rules, thresholds, model suitability, diagnosis, and validation of predictive findings.
- **Maintenance Manager:** approves operational policy, critical escalations, resources, and any financial/exception decision.
- **Maintenance Officer:** tracks schedules, requests, and follow-up records.
- **System Administrator:** oversees system health, access, and audit; does not make technical diagnoses or directly open/close/reopen work orders.

Every review/disposition stores actor, role, site scope, timestamp, evidence reference, and reason.

## 7. Alert lifecycle

Candidate signal → data-quality validation → risk evaluation → human review → accepted / monitoring / dismissed with reason → inspection or maintenance request through the existing authorized workflow → linked work order if approved → outcome capture → model/rule feedback.

Duplicate alerts should be grouped by equipment, metric, and time window. Acknowledgement must not erase the underlying signal. Alert suppression requires a reason, owner, expiry, and audit event.

## 8. Safety, privacy, and integrity

- Predictions must not override lockout/tagout, isolation, permits, or emergency procedures.
- No cross-site trend, asset, or alert visibility without explicit authorization.
- Preserve raw measurement provenance; corrections are append-only with correction reason and actor.
- Separate device receive time from measurement time.
- Detect duplicate, delayed, replayed, implausible, and out-of-order readings.
- Do not expose device credentials or privileged server keys to browsers or firmware.
- Retain rule/model versions and the exact input evidence needed to reproduce a displayed result, subject to an approved retention policy.
- Never use missing values as zero.
- Keep manual and sensor-derived values distinguishable.

## 9. Acceptance tests

- No prediction appears for insufficient or stale data.
- Every displayed risk has timestamp, sample count, window, provenance, and rule/model version.
- Threshold units and equipment-family applicability are validated.
- Replayed or delayed telemetry is not shown as current live state.
- Duplicate alerts do not create duplicate work orders.
- Cross-site access is denied for dashboards, trends, exports, and attachments.
- Technician can only submit readings/inspection results for assigned work or explicitly authorized assets.
- Engineer can review technical evidence but cannot bypass manager-only final transfer/inventory approvals.
- Model validation uses time-aware holdout data and reports false positives and false negatives.
- Rollback can disable a rule/model version without deleting historical predictions or review events.

## 10. Rollout gates

1. Complete the current identity, role, and site authorization foundations.
2. Improve work-order, downtime, PM execution, and failure-code data quality.
3. Define asset criticality and engineering-approved thresholds.
4. Confirm actual hardware, available metrics, units, calibration, sampling, and connectivity.
5. Pilot read-only deterministic indicators on a small approved asset cohort.
6. Compare signals with engineer inspections and confirmed outcomes.
7. Only then assess statistical or machine-learning models.
8. Obtain separate approval for any production schema, telemetry ingestion, device integration, or operational automation.

## 11. Current limitations

- The current platform's predictive capability was previously observed to use basic rules/linear regression and MTBF/MTTR-style calculations; those indicators are not evidence of a validated machine-learning model.
- Current work-order history is sparse for confirmed closure evidence, actual downtime, technician assignment, and execution cycles.
- PM records do not yet provide verified checklist execution history and intervals sufficient for robust prediction.
- No verified sensor/device telemetry integration is currently established.
- Hardware, sensor types, units, sampling rates, and calibration requirements are unknown.

Therefore the first useful version should be a transparent, read-only engineering decision-support page with explicit data-quality and “insufficient data” states—not an autonomous AI fault predictor.

## 12. Explicit non-actions

This document does not add a page, component, model, threshold, alert, table, function, device, endpoint, sensor integration, or production change. It does not read or alter production measurement payloads. Implementation remains gated by the identity/site-security foundation and separate approvals.
