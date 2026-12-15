# Digital Queue Automation System — API & Real-Time Reference

## Authentication & Authorization
- **Session Model**: Dual verification supporting signed JWT Bearer tokens (for Email/Mobile + Password accounts) and Firebase ID Tokens (for Google Sign-In).
- **Role Enforcement**: Every protected route enforces server-side role verification (`admin`, `employee`, `citizen`).

### Auth Endpoints (`/api/auth`)
- `GET /api/auth/bootstrap-status` — Checks whether an administrator account has been initialized.
- `POST /api/auth/bootstrap` — One-time initial Administrator account creation (locked permanently once claimed).
- `POST /api/auth/register` — Citizen self-registration (role strictly locked to `citizen`).
- `POST /api/auth/login` — Authenticate with Email or Mobile Number + Password.
- `POST /api/auth/firebase-sync` — Verify a Firebase ID token and synchronize/fetch the Cloud SQL user profile.
- `POST /api/auth/forgot-password` — Generate a 1-hour password reset token (dispatched via SMTP if configured).
- `POST /api/auth/reset-password` — Complete password reset using a valid reset token.
- `GET /api/auth/me` — Return current authenticated user profile.
- `PATCH /api/auth/language` — Persist preferred UI language (`en` or `kn`).

### Public Reference Endpoints (`/api/public`)
- `GET /api/public/reference-data` — Returns all 31 official Karnataka districts, taluks, municipal offices, departments, services, and counters.
- `GET /api/public/slots?officeId=&serviceId=&date=` — Holiday-aware slot availability with remaining capacity per time slot.
- `GET /api/public/live-board?officeId=` — Public real-time queue board (currently serving counters, waiting list, average wait time).

### Citizen Endpoints (`/api/citizen`, role: `citizen`)
- `GET /api/citizen/overview` — Citizen dashboard KPIs, active tokens, appointment history, complaints, reward points, and notifications.
- `GET /api/citizen/live-queue?officeId=&tokenId=` — Real-time tokens-ahead count and estimated waiting minutes.
- `POST /api/citizen/appointments` — Book a municipal service slot with mandatory document checklist verification and optional reward-point priority boost.
- `POST /api/citizen/appointments/:id/documents` — Upload supporting PDF/JPG/PNG verification documents (5 MB max).
- `PATCH /api/citizen/appointments/:id/cancel` — Cancel an upcoming booking and free the slot.
- `POST /api/citizen/complaints` — Submit a civic complaint with photo upload and GPS coordinates.
- `PATCH /api/citizen/notifications/:id/read` — Mark an in-app notification as read.

### Employee Endpoints (`/api/employee`, role: `employee` or `admin`)
- `GET /api/employee/overview` — Assigned counter metrics, currently serving token, waiting queue, pending applications, and assigned civic complaints.
- `POST /api/employee/queue/call-next` — Concurrency-safe next-token selection using PostgreSQL `FOR UPDATE SKIP LOCKED` (prioritizing priority tokens, then appointment time).
- `POST /api/employee/queue/:tokenId/recall` — Re-announce the currently called token to displays and ESP32 units.
- `POST /api/employee/queue/:tokenId/start` — Transition a called token to `serving`.
- `POST /api/employee/queue/:tokenId/complete` — Mark service complete and record turnaround time.
- `POST /api/employee/queue/:tokenId/skip` — Mark a no-show token as `missed`.
- `POST /api/employee/queue/:tokenId/transfer` — Transfer a token to another counter in the same office.
- `POST /api/employee/queue/verify-qr` — Verify a scanned QR payload against database records.
- `PATCH /api/employee/applications/:id/review` — Approve, reject, or request documents on a citizen application.
- `PATCH /api/employee/complaints/:id/resolve` — Update complaint resolution status and atomically award citizen reward points upon verification.

### Admin Endpoints (`/api/admin`, role: `admin`)
- `GET /api/admin/overview` — Live statewide KPI counters and analytics charts.
- `GET/PATCH /api/admin/citizens` — Search, filter by district/taluk, view history, activate/suspend citizen accounts.
- `GET/POST/PATCH /api/admin/employees` — Create/edit employees, assign municipal office, department, and counter.
- `GET/POST/PATCH/DELETE /api/admin/offices` — Manage municipal offices, working hours, capacity, and special holidays.
- `GET/POST/PATCH/DELETE /api/admin/departments` — Manage municipal departments.
- `GET/POST/PATCH/DELETE /api/admin/services` — Manage services, fees, checklists, processing duration, and active state.
- `GET/POST/PATCH /api/admin/tokens` — Statewide token monitoring, authorized counter token issuance, cancel/reschedule.
- `GET/PATCH /api/admin/complaints` — Review civic complaints, assign employees, approve/reject, award reward points.
- `GET/POST/DELETE /api/admin/iot-devices` — Register ESP32 devices with one-time hashed API keys and monitor heartbeats.
- `GET /api/admin/reports` — Daily, weekly, monthly, service-wise, department-wise, employee-performance, wait-time, and complaint reports (exportable as PDF & Excel in the UI).
- `GET/PATCH /api/admin/settings` — Update portal settings, reminder offsets, and trigger 1-day-ahead reminder dispatch.
- `GET /api/admin/audit-logs` — Security and administrative audit trail.

### IoT Device Endpoints (`/api/iot`, header auth: `X-Device-Code` + `X-Device-Key`)
- `POST /api/iot/heartbeat` — Report ESP32 online status, RSSI, and firmware version.
- `GET /api/iot/current-token` — Fetch active token, call count, and next token for the device's bound counter.

## Socket.IO Real-Time Events
- `join:office` (client -> server) — Join an office broadcast room (`office:<id>`).
- `queue:updated` (server -> room) — Emitted on token creation, call, recall, start, completion, skip, cancel, or transfer.
- `token:called` (server -> room) — Emitted with token number, counter code, and bilingual announcement text for live display boards and ESP32 simulators.
- `iot:heartbeat` (server -> room) — Emitted when a hardware unit checks in.

## Reference Dataset Attribution
- **Karnataka Districts & Taluks**: Official 31-district Local Government Directory (LGD) dataset snapshot (`2026-01-15`).
- **Sample Municipal Offices, Fees & IoT Units**: Clearly labelled as `DEMO DATA` in the portal UI until updated by an administrator.


### Smart Government Feature Endpoints (`/api/smart` — Part 15 & 16 Additive)
- `GET /api/smart/prediction?officeId=&serviceId=&date=` — Smart queue waiting-time prediction (returns statistical estimate + explicit non-guarantee disclaimer).
- `POST /api/smart/kiosk/verify-appointment` — Verify online appointment by appointment code or mobile number (privacy-masked).
- `POST /api/smart/kiosk/walkin-token` — Idempotent (`Idempotency-Key`) transactional walk-in token issuance respecting office capacity & kiosk quota.
- `GET/POST/PATCH /api/smart/counters` — Multiple counter management (status, availability, assigned employee, department).
- `POST /api/smart/counters/transfer-token` — Transactional counter transfer with mandatory recorded reason, queue transaction log, and audit trail.
- `PATCH /api/smart/appointments/:id/reschedule` — Smart appointment rescheduling enforcing configurable reschedule limits, holiday calendars, and slot capacity.
- `GET /api/smart/applications/:id/timeline` & `POST /api/smart/applications/:id/stage` — 6-stage application tracking timeline with UTC/IST timestamps, remarks, and citizen notifications.
- `POST /api/smart/feedback`, `GET /api/smart/feedback/my`, `GET /api/smart/feedback/analytics` — Duplicate-prevented citizen feedback (1–5 rating) + department-wise & employee-wise admin analytics.
- `POST /api/smart/priority/request`, `GET /api/smart/priority`, `PATCH /api/smart/priority/:id/review` — Statutory/official priority queue verification and audit records (takes precedence over reward points).
- `GET /api/smart/complaints/escalations`, `POST /api/smart/complaints/check-escalations`, `POST /api/smart/complaints/:id/escalate` — Complaint SLA deadline tracking and administrator escalation alerts.
- `POST /api/smart/qr/verify` — Privacy-safe QR appointment verification & arrival status confirmation.
- `GET/POST/PATCH /api/smart/announcements` — Bilingual Office Digital Display announcements & recently called tokens.
- `GET /api/smart/iot/health` — ESP32 connectivity & heartbeat staleness monitor.
- `GET /api/smart/analytics/advanced?days=` — 10 database-backed operational KPIs (avg wait, avg service time, peak hours, dept performance, counter utilization, employee workload, cancellation/missed rates, complaint resolution time, satisfaction score).
- `GET /api/smart/notifications/logs` & `POST /api/smart/notifications/:id/retry` — Paginated notification delivery log and retry endpoint.
- `GET /api/smart/documents/:id/download`, `GET /api/smart/documents/:id/history`, `PATCH /api/smart/documents/:id/verify`, `DELETE /api/smart/documents/:id` — Authorized document downloads, verification history, and safe deletion/retention.
- `GET /api/smart/audit-logs`, `GET /api/smart/records/tokens`, `GET /api/smart/backup/export` — Immutable paginated audit logs, paginated/filtered token records, and sanitized logical backup export.
