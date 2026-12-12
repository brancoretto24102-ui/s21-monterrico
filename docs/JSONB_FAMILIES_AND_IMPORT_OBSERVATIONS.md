# Family persistence and inactivity observations

Creating a complete family failed because postgres.js 3.4.8 infers a JSONB parameter and serializes an already serialized JSON string again. The family revision constraint correctly rejected that scalar. The same binding pattern stored review decisions as JSON strings; reading `valid` from them returned null and incorrectly selected ACTIVO.

Both writes now bind serialized text through `::text::jsonb`. Production keeps its pinned driver. A PostgreSQL wire test reproduces the old failure with that exact driver, then exercises full family creation, edit, historical revision readback, optimistic version rejection and true/false review decisions. Direct PGlite queries alone did not cover the production serializer.

The new SQL planner also decodes old string decisions on read. A malformed decision blocks evaluation instead of silently selecting a status. A separate, explicitly authorized maintenance batch is needed to normalize existing values and reconcile affected publishers; installing this migration does not run that batch or change any operational record.

An imported current-state observation is not the beginning of a publisher's historical record. If every archived status boundary is an import observation, confirmed SI reports or completed six-NO sequences can establish an earlier evidence window. A confirmed SI resets the sequence; missing, draft or conflicting reports interrupt it. Six confirmed NO months produce inactivity at the sixth month. Where no preceding SI exists, the episode is marked unverified and the overview gives a minimum duration rather than an invented exact start. Explicit manual boundaries and protected statuses retain their existing policy.

When rebuilding an import-only timeline, superseded import intervals are removed from the effective timeline so they cannot mask an earlier reconstructed event. The original observations and decisions remain in checkpoints and before/after audit history. Differences between a reviewed import observation and confirmed reports create review warnings. Reports and the publisher's declared historical boundary are never rewritten by this reconstruction.

Validation covers 26 test suites, including TCP wire persistence and synthetic evidence histories with legacy JSON decisions, interruptions, repeated evaluation, later reactivation and separate episodes, genuine manual boundaries and protected states. A private dry run additionally checks captured evidence signatures and the proposed changes before any production maintenance. Public tests and this document use synthetic people only.

Rollback of function definitions is in `supabase/rollback/s21_jsonb_observations_rollback.sql`. Reversing an applied private maintenance batch is a separate guarded action using its audit snapshots. S-13 is outside this change.
