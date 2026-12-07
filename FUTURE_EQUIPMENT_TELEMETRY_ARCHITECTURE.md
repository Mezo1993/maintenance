# Future equipment telemetry architecture

**Date:** 2026-12-06  
**Status:** Conceptual design only — no device integration, schema, service, broker, or production change  
**Decision:** Transport protocol and hardware remain undecided until actual devices and vendor capabilities are known.

## 1. Objective

Prepare the maintenance platform to receive trusted, time-stamped equipment readings in a future phase without destabilizing the current live application or coupling device traffic to the browser application.

Potential measurements include:
- temperature;
- GPS position and movement;
- operating hours, run/stop state, and duty cycle;
- battery voltage and charge level;
- vibration, pressure, and energy consumption;
- fault codes and device diagnostics;
- last contact time and communication quality.

## 2. Proposed logical flow

`Sensor / gateway` → `authenticated ingestion boundary` → `validation and normalization` → `durable queue` → `telemetry storage` → `rules and alert evaluation` → `maintenance API and dashboards`

Device traffic must never write directly to the current `app_storage` collections or call privileged database APIs from firmware.

The ingestion service should be separate from the browser-facing maintenance data endpoint. It must authenticate each device independently, enforce per-device permissions and quotas, validate every measurement, and write through a narrowly scoped server identity.

## 3. Device identity and asset binding

Each physical device or gateway must have:
- a globally unique immutable `device_id`;
- manufacturer, model, hardware revision, and firmware version;
- a unique device authentication identity (not a shared fleet password);
- lifecycle state: pending, active, suspended, revoked, retired;
- a current asset association and a preserved association history;
- last successful contact and last accepted measurement time.

Security requirements:
- use per-device credentials or certificates;
- support rotation and revocation without changing other devices;
- protect credentials in device secure storage where hardware supports it;
- authenticate the device before accepting telemetry;
- bind the device to an approved asset through a controlled administrative workflow;
- prevent one device identity from submitting readings for another device or asset;
- log provisioning, reassignment, revocation, firmware changes, and key rotation.

A device-to-asset reassignment must be a recorded event with actor, reason, effective time, old asset, and new asset. Equipment transfers between sites must not silently rewrite historical device or telemetry associations.

## 4. Transport choice — intentionally undecided

Two likely options should be evaluated against the actual hardware:

### MQTT
Potential fit for frequent small messages, intermittent connectivity, and many devices. Requires broker hardening, per-device credentials/certificates, topic-level authorization, message expiry, retained-message policy, QoS decisions, and monitoring.

### HTTPS
Potential fit for devices or gateways that can submit authenticated batches over ordinary outbound HTTPS. Requires per-device authentication, request signing or mutually authenticated TLS where supported, replay protection, idempotency, strict payload limits, and rate limiting.

Do not select MQTT or HTTPS until the device models, vendor protocol support, expected message rates, connectivity, gateway capability, and operating environment are known. A gateway may normalize multiple vendor protocols into one internal message format.

## 5. Canonical telemetry envelope

The future ingestion contract should carry, at minimum:

| Field | Purpose |
|---|---|
| `device_id` | Authenticated device identity |
| `asset_id` | Target asset, checked against trusted device binding |
| `metric_key` | Stable metric identifier |
| `value` | Numeric or explicitly typed reading |
| `unit` | Explicit unit, normalized server-side |
| `measured_at` | Device measurement time (UTC) |
| `received_at` | Server receipt time (UTC) |
| `sequence` | Device sequence/counter for ordering and replay checks |
| `message_id` | Unique idempotency identifier |
| `firmware_version` | Diagnostic provenance |
| `quality` | Optional quality/validity indicator |

The server must validate that the authenticated device is allowed to submit the given asset and metric. Never trust `device_id`, `asset_id`, or site claims in the payload without checking the device registry.

Preserve both device time and server receipt time. Detect clock drift, delayed batches, duplicate messages, out-of-order readings, impossible values, and unit mismatches. Do not silently discard invalid data; record a rejection reason and security/operations event without exposing secrets.

## 6. Storage and query model

Future storage should distinguish:
1. immutable accepted raw readings;
2. normalized metric samples;
3. latest-known state per device/asset/metric;
4. rollups/aggregates for longer time ranges;
5. alert events and acknowledgements;
6. device health and connectivity events.

Design for high write volume with time-based partitioning or a reviewed time-series capability only after measuring actual rates and retention. Do not assume a particular database extension is installed or approved.

Every stored reading should retain source identity, measurement time, receipt time, unit, validation status, and provenance. Corrections should be new events, not silent overwrites of historical readings.

Retention and archival periods must be decided based on operational, regulatory, storage, and reporting needs before implementation.

## 7. Thresholds, anomaly rules, and alerts

Thresholds should be configurable by metric and, where needed, by equipment type or individual asset. Rules should support:
- normal range and warning/critical limits;
- duration or repeated-sample conditions to reduce noisy alerts;
- hysteresis and cooldown;
- missing-data and offline thresholds based on expected reporting cadence;
- severity, acknowledgement, escalation, and resolution;
- deduplication and correlation with existing maintenance requests/work orders.

Alert evaluation must distinguish:
- a valid measurement outside its threshold;
- a device that has stopped reporting;
- invalid or suspicious telemetry;
- a delayed batch that describes an earlier event.

Alerts should not automatically change equipment operational status or close work orders. A future workflow may create a maintenance request or suggested work order after a validated alert, subject to the existing role and approval model.

## 8. Access and user experience

- مهندس الصيانة: technical trends, diagnostics, thresholds, and fault analysis within assigned sites.
- مدير الصيانة: cross-site authorized operational overview, escalations, and maintenance-impact reporting.
- مشرف الصيانة: alerts and work allocation for supervised sites/teams.
- الفني: readings and diagnostic context for assigned equipment/work orders.
- مسؤول الصيانة: alert follow-up, coordination, and records.
- مدير النظام: system/device security oversight; operational visibility remains governed by explicit site authorization.

Dashboards should show current value, unit, measured time, received time, data quality, trend, threshold, and last device contact. Clearly distinguish stale values from current values. Mobile field views should prioritize active alarms, asset identity, and safe troubleshooting context.

## 9. Reliability and operations

The design must account for:
- intermittent connectivity and store-and-forward gateways;
- bounded local buffering and back-pressure;
- duplicate delivery and idempotent ingestion;
- ordering and device clock drift;
- retry policy with jitter and dead-letter handling;
- per-device quotas and rate limits;
- monitoring for ingestion latency, rejection rate, queue depth, storage growth, and device offline rates;
- firmware compatibility and schema versioning;
- disaster recovery for raw readings and device registry;
- controlled rollout by device cohort with a disable/rollback mechanism.

A device reconnecting after an outage may submit old measurements. Preserve original measurement times and do not present delayed data as live state.

## 10. Security threat model

Protect against:
- cloned/shared device credentials;
- stolen or revoked devices continuing to publish;
- forged asset IDs or site IDs;
- replayed or duplicated payloads;
- malformed payloads and resource exhaustion;
- compromised gateway firmware;
- unauthorized firmware/configuration changes;
- topic/tenant cross-access;
- telemetry tampering and false fault injection.

Controls include per-device identity, credential rotation/revocation, signed or mutually authenticated transport where supported, strict schemas, allowlisted metric types, payload/rate limits, replay/idempotency checks, isolated ingestion credentials, audit events, and alerting on anomalous device behavior.

Never embed Supabase service-role keys, database passwords, or shared privileged secrets in firmware, mobile apps, or browser code.

## 11. Integration with existing maintenance records

A validated alert may be linked to:
- an existing equipment record using its stable equipment ID;
- the equipment's current and historical site assignment;
- an existing work order or maintenance request;
- a fault code/diagnosis and a related maintenance event.

The integration must preserve the existing equipment ID and barcode. It must not create duplicate equipment records or overwrite manual inspection values without a controlled source/provenance rule.

Sensor-based runtime hours may later support usage-based PM scheduling, but the source of truth, calibration, tolerance, missing-data behavior, and manual correction workflow must be defined first.

## 12. Decisions still required from real hardware evidence

Before selecting protocol or designing deployable schema, obtain:
- device/gateway manufacturers and exact models;
- supported protocols and authentication features;
- available metrics, units, precision, and sample frequency;
- expected device count and peak message rate;
- connectivity conditions and offline buffering behavior;
- power and battery constraints;
- device firmware update and credential rotation capability;
- data ownership, retention, and operational alert expectations.

## 13. Explicit non-actions

No MQTT broker, HTTPS ingestion endpoint, device registry table, telemetry table, queue, database extension, trigger, function, API key, device credential, dashboard, alert, or hardware integration has been created. No production schema or service was changed. This document is a future architecture reference only.
