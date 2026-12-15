# Testing & Quality Assurance Report (Part 17)
**Digital Queue Automation System — Karnataka Government Municipal Corporation Portal**

- **Execution Environment**: Live Node.js/Express + Socket.IO + Vite server (`http://127.0.0.1:3000`) connected to Cloud SQL PostgreSQL (`asia-southeast1`).
- **Build & Type Check**: `vite build` succeeded (0 errors); `tsc --noEmit` succeeded (0 errors).
- **Automated Test Command**: `npx tsx tests/system.test.ts`
- **Overall Result**: **20 / 20 PASSED (0 Failed)**

## Verified Automated Test Cases

| Category | Test Case | Result | Observed Verification |
| --- | --- | --- | --- |
| Authentication | Admin login with valid credentials | PASS | HTTP 200, `role=admin`, JWT issued |
| Authentication | Employee login with valid credentials | PASS | HTTP 200, `role=employee`, JWT issued |
| Authentication | Citizen login with 10-digit mobile number | PASS | HTTP 200, `role=citizen`, JWT issued |
| Authentication | Reject invalid credentials | PASS | HTTP 401 rejected |
| Authentication | Block Citizen from Admin, Employee & Audit Logs | PASS | HTTP 403 enforced across protected routes |
| Authentication | Block Employee from Admin-only Analytics & Audit Logs | PASS | HTTP 403 enforced |
| Authentication | Password reset request flow | PASS | HTTP 200 reset token generated & hashed |
| Tokens & Booking | Booking with `Idempotency-Key` & replay deduplication | PASS | HTTP 201; replay returned identical token without duplicating |
| Tokens & Booking | Prevent duplicate booking (same citizen, office, service, date) | PASS | HTTP 409 blocked |
| Tokens & Booking | Smart Queue Prediction with explicit non-guarantee disclaimer | PASS | Predicted wait time returned from live queue + active counters |
| Tokens & Booking | QR verification & arrival confirmation (privacy-safe) | PASS | `arrivalStatus=verified`; mobile number masked (`XXXXXX...`) |
| Tokens & Booking | Statutory priority request + officer approval + audit log | PASS | Approved with statutory score >= 100 (outranks reward score) |
| Tokens & Booking | Multiple counter creation + reasoned token transfer | PASS | Counter created; transfer logged reason in `queue_transactions` & `audit_logs` |
| Tokens & Booking | 6-stage application timeline progression + citizen notification | PASS | Stages recorded in `application_stage_history` & citizen notified |
| Tokens & Booking | Self-Service Kiosk walk-in token + appointment verification | PASS | Walk-in token issued inside DB transaction & verified by code |
| Feedback | Post-service 1–5 rating + duplicate feedback rejection | PASS | Stored on completed appointment; duplicate rejected with HTTP 409 |
| Complaints | Submit civic complaint, overdue SLA auto-escalation, verify + 25 pts | PASS | Auto-escalated on breached SLA deadline; verified + atomic points awarded |
| IoT | ESP32 heartbeat & token sync + invalid key rejection | PASS | Invalid key HTTP 401; valid `X-Device-Code`/`X-Device-Key` HTTP 200 |
| Notifications & Analytics | Notification delivery log retry, 10 Advanced KPIs & Immutable Audit Logs | PASS | Retry incremented count; 10 KPIs computed; read-only audit trail verified |
| Document Security | Block unauthenticated private document access | PASS | HTTP 401 enforced on `/api/uploads/documents/*` |

## Features Requiring Physical Hardware or External API Credentials
1. **Physical ESP32 OLED & Audio Hardware**: Requires an ESP32 DevKit v1, SSD1306 I2C OLED (`0x3C`), and buzzer flashed with `/iot/esp32_firmware/esp32_token_display.ino` using a device key provisioned from **Admin Dashboard → IoT Devices**. Without hardware attached, the built-in **ESP32 Simulator** and **Live Waiting-Hall Display** mirror real-time Socket.IO events and bilingual voice announcements.
2. **Receipt Thermal / Office Printer**: The Self-Service Kiosk triggers native browser printing (`window.print()`) when a printer is connected and also provides downloadable QR PDF receipts.
3. **Outgoing SMS Delivery**: Requires `SMS_GATEWAY_URL`, `SMS_API_KEY`, and `SMS_SENDER_ID` in **Settings → Secrets**. When unset, SMS logs record `not_configured` and support one-click retry once credentials are added.
4. **Production Security Secrets**: Configure `JWT_SECRET` and (optionally) `ADMIN_PASSCODE` in **Settings → Secrets** before public deployment.
