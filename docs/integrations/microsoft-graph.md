# Microsoft Graph scheduling integration

**Status:** implemented and mock-tested; live tenant access is not verified.

## Authentication model

The backend uses the OAuth 2.0 client-credentials flow with `DefaultAzureCredential`-compatible environment configuration replaced by an explicit `ClientSecretCredential`. The service principal requests only the `https://graph.microsoft.com/.default` scope. Access tokens are cached in memory until shortly before expiry and are never sent to the browser.

Required environment values:

- `GRAPH_TENANT_ID`
- `GRAPH_CLIENT_ID`
- `GRAPH_CLIENT_SECRET`
- `GRAPH_OWNER_USER_ID` — the owner's Microsoft 365 user ID
- `GRAPH_OWNER_EMAIL` — optional recipient for owner notifications
- `GRAPH_TIME_ZONE` — IANA time zone used for working-hour policy

## Entra application registration

1. Register a single-tenant Entra application.
2. Create a client secret and store it only in the backend secret manager.
3. Grant the application permissions required for the enabled operations.
4. Grant admin consent in the Microsoft 365 tenant.
5. Assign the application only the mailbox/calendar access it needs.

| Operation | Graph endpoint | Minimum planned permission |
| --- | --- | --- |
| Read free/busy availability | `calendar/getSchedule` | `Calendars.ReadBasic.All` where supported by tenant policy |
| Create, update, and cancel owner events | `/events`, `/events/{id}` | `Calendars.ReadWrite` |
| Send visitor and owner mail | `/sendMail` | `Mail.Send` |

Application permissions are tenant-wide. Use Exchange Online application access policies or equivalent controls to restrict the service principal to the owner's mailbox when the tenant supports them. If `Mail.Send` is not granted, booking still succeeds and notification delivery is reported as failed rather than rolling back the meeting.

## Calendar behavior

- Availability uses `getSchedule`; `findMeetingTimes` is not used because it does not support the application-only daemon flow.
- The backend keeps only availability codes and derives slots inside configured working hours.
- Event subjects, locations, attendee lists, and raw Graph errors are never returned to visitors.
- A confirmed event includes a stable `transactionId` derived from the meeting request's scheduling key.
- Before retrying a prepared action, the backend searches the owner's calendar for that transaction ID.
- A timeout or ambiguous mutation result is stored as `unknown`; the request path reconciles by transaction ID and never blindly creates a second event.
- The selected slot is checked again immediately before event creation.

## Teams and mail prerequisites

- The owner mailbox must be licensed and permitted to create Teams for Business online meetings.
- Tenant meeting policy must allow the requested online meeting configuration.
- The visitor is added as a required attendee only after explicit confirmation.
- Confirmation and owner notification mail are sent only after the event and local meeting record are confirmed.
- Mail failure does not undo a confirmed booking.

## Verification

Local tests use `httpx.MockTransport` and cover schedule parsing, stable transaction IDs, event creation, conflict handling, mutation timeouts, and fail-closed behavior. No live Graph request has been made, so tenant permissions, consent, mailbox licensing, Teams policy, and real availability remain unverified until credentials are supplied and an authorized end-to-end booking is completed.

## Official references

- [Microsoft Graph getSchedule](https://learn.microsoft.com/en-us/graph/api/calendar-getschedule?view=graph-rest-1.0)
- [Microsoft Graph create event](https://learn.microsoft.com/en-us/graph/api/user-post-events?view=graph-rest-1.0)
- [Microsoft Graph sendMail](https://learn.microsoft.com/en-us/graph/api/user-sendmail?view=graph-rest-1.0)
- [Microsoft Entra client credentials flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-client-creds-grant-flow)
