# Power Automate workflow integration

**Status:** implemented and mock-tested; no live flow has been triggered.

## Purpose

The integration sends an optional `meeting.confirmed` event after the backend has persisted a verified Microsoft Graph booking. Power Automate can then perform owner-approved follow-up work such as CRM updates or internal notifications. It is not used to claim calendar availability or to create the calendar event.

When the integration is unconfigured, booking continues normally and no workflow status is added to the meeting response. When configured, a workflow failure is reported separately and never rolls back a confirmed meeting.

## Authentication

### SAS trigger URL

Set `POWER_AUTOMATE_AUTH_MODE=sas` and store the complete signed trigger URL in `POWER_AUTOMATE_WEBHOOK_URL`. The URL contains a secret signature and must exist only in the backend secret manager. It is never returned in API responses, logs, citations, or browser code.

### Microsoft Entra

1. Set `POWER_AUTOMATE_AUTH_MODE=entra`.
2. Configure `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, and `AZURE_CLIENT_SECRET`.
3. In the HTTP trigger, choose **Specific users in my tenant** and allow the service principal's object ID.
4. Use the audience for the cloud that hosts the flow. The public-cloud default is `https://service.flow.microsoft.com/`; sovereign clouds require their documented audience.
5. Keep the trigger restricted to the intended service principal. Do not use the open **Anyone** mode.

The backend requests `<audience>/.default`, caches the token in memory, and sends it as a bearer token. Tokens and client secrets never reach the browser.

## Trigger contract

The backend sends `POST` requests with:

- `Content-Type: application/json`
- `Idempotency-Key: <stable key>`
- `X-Workflow-Execution-Id: <execution UUID>`
- `Authorization: Bearer <token>` only in Entra mode

The JSON body contains:

```json
{
  "workflow_name": "meeting.confirmed",
  "idempotency_key": "meeting-confirmed-<scheduling-key>",
  "execution_id": "00000000-0000-0000-0000-000000000000",
  "event_type": "meeting.confirmed",
  "meeting_id": "00000000-0000-0000-0000-000000000000",
  "meeting_request_id": "00000000-0000-0000-0000-000000000000",
  "start_at": "2026-12-07T09:00:00+00:00",
  "end_at": "2026-12-07T09:30:00+00:00",
  "time_zone": "UTC",
  "meeting_type": "Introductory call",
  "visitor": {
    "full_name": "Test Visitor",
    "email": "visitor@example.com"
  },
  "join_url": null
}
```

The visitor details are sent only after explicit meeting confirmation. The flow should use `execution_id` or `idempotency_key` to suppress duplicate side effects. Power Automate delivery is at-least-once, so exactly-once business behavior requires flow-side deduplication.

## Timeout and retry behavior

The backend defaults to a 25-second request timeout and two dispatch attempts. Power Automate's documented inbound request limit is 120 seconds, so the backend stays below that limit.

- `408`, `429`, `500`, `502`, `503`, and `504` are retried with a short bounded delay and the same idempotency key.
- A request timeout is recorded as `unknown` and is not blindly retried.
- Other non-success responses are recorded as `failed`.
- A `2xx` response is recorded as `accepted`, meaning the trigger accepted the request, not that every downstream action succeeded.
- Accepted and unknown executions are not dispatched again through the normal booking path.

The `workflow_executions` table stores the workflow name, hashed storage key, status, response code, attempt count, and timestamps.

## Callback contract

A flow can report later completion to the private FastAPI endpoint:

`POST /api/integrations/power-automate/events`

The callback requires the same backend service bearer token used by other internal routes:

```json
{
  "execution_id": "00000000-0000-0000-0000-000000000000",
  "workflow_name": "meeting.confirmed",
  "idempotency_key": "meeting-confirmed-<scheduling-key>",
  "status": "failed",
  "response_code": 500
}
```

Allowed statuses are `accepted`, `failed`, and `unknown`. The backend verifies that the execution ID, workflow name, and idempotency key match a stored execution before updating it. A sanitized integration event is recorded for the callback. Unknown executions can be reconciled by a later authenticated callback.

## Flow setup

1. Create an instant cloud flow with the **When an HTTP request is received** trigger.
2. Restrict the trigger to the backend service principal or protect the SAS URL.
3. Use the request body JSON schema above.
4. Add the approved follow-up actions.
5. Return an HTTP `202` response promptly.
6. Add an HTTP action that posts the callback JSON to the private backend endpoint with the service bearer token.
7. Store the trigger URL only in the backend environment and run an authorized test booking.

## Verification

Local tests cover SAS metadata, Entra audience and bearer headers, bounded retries, timeout-as-unknown behavior, unconfigured and insecure URL rejection, execution persistence, replay suppression, meeting isolation from workflow failure, callback authentication, and unconfigured callbacks. No live Power Automate flow, service-principal consent, or callback round trip has been verified.

## Official references

- [Power Automate HTTP trigger OAuth](https://learn.microsoft.com/en-us/power-automate/oauth-authentication)
- [Power Automate limits and configuration](https://learn.microsoft.com/en-us/power-automate/limits-and-config)
- [Microsoft Entra client credentials flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-client-creds-grant-flow)
