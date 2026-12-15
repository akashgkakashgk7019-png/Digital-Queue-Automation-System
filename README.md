# KA Municipal Queue — Digital Queue Automation System

**Government of Karnataka · Directorate of Municipal Administration**

A full-stack bilingual (English & Kannada `ಕನ್ನಡ`) municipal queue automation, appointment scheduling, document verification, civic grievance redressal, reward wallet, public holiday management, reminder scheduling, analytics, and ESP32 IoT counter display system built for Karnataka municipal offices across all 31 districts.

---

## 1. Required Software & Versions

Install the following on your machine (Windows 11, macOS, or Linux) before opening the project in VS Code:

| Software | Minimum / Recommended Version | Purpose |
|---|---|---|
| **Node.js** | **v20.18+ LTS** or **v22 LTS** | Runs Express backend, TypeScript (`tsx`), and Vite frontend |
| **npm** | **v10+** (bundled with Node.js) | Installs project dependencies and runs scripts |
| **PostgreSQL** | **v15, v16, or v17** (with `psql` & pgAdmin 4) | Local relational database for all portal data |
| **Visual Studio Code** | Latest stable release | Code editor, integrated terminal, tasks, and debugger |
| **Git** *(optional)* | Latest stable release | Version control / cloning |

Verify your installations in Windows 11 PowerShell:
```powershell
node -v
npm -v
psql --version
```

---

## 2. Project Folder Structure

```text
ka-municipal-queue/
├── .vscode/                   # VS Code settings, tasks, debugger configs, recommended extensions
├── documentation/             # API & Socket.IO reference, backup/recovery, testing reports
├── iot/                       # ESP32 Arduino OLED/buzzer firmware & wiring guide
├── public/                    # Static public assets
├── scripts/
│   ├── check-db.ts            # Read-only PostgreSQL connectivity check
│   └── run-mode.mjs           # Cross-platform launcher (backend-only & production modes)
├── src/
│   ├── assets/                # Images and static UI assets
│   ├── components/            # Shared UI components, modals, maps, portals, reminders, holidays
│   ├── context/               # AuthContext (session cookies, JWT, Socket.IO, language & theme)
│   ├── dashboards/            # CitizenDashboard, EmployeeDashboard (Officer), AdminDashboard
│   ├── db/
│   │   ├── drizzle.config.ts  # Drizzle ORM config (supports local DATABASE_URL & Cloud SQL)
│   │   ├── index.ts           # PostgreSQL connection pool & retry helper
│   │   ├── schema.ts          # Complete relational PostgreSQL schema
│   │   ├── karnatakaData.ts   # 31 Karnataka districts, taluks, departments, services, holidays
│   │   └── seed.ts            # Idempotent reference data seeding
│   ├── i18n/                  # Full English & Kannada translations + notification localization
│   ├── lib/                   # API client (apiFetch), PDF/Excel export utilities
│   ├── pages/                 # Landing/Login, Live Queue Display, Get Token at Office, etc.
│   ├── server/
│   │   ├── loadEnv.ts         # Safe .env.local / .env loader (never overrides OS secrets)
│   │   ├── auth.ts            # JWT + HttpOnly session cookies, RBAC, password hashing
│   │   ├── routes/            # auth, public, citizen, employee, admin, iot, smart API routes
│   │   ├── notifications.ts   # In-App, Email, SMS dispatch + Socket.IO real-time emit
│   │   ├── reminderService.ts # Automatic 5-minute Citizen Reminder scheduler
│   │   ├── holidayService.ts  # Public Holiday management & office closure sync
│   │   ├── fileStorage.ts     # Hybrid disk + PostgreSQL persistent file storage
│   │   ├── upload.ts          # Path-confined Multer document & complaint photo uploads
│   │   └── ...                # Reward wallet, citizen queue categories
│   └── types/                 # Shared TypeScript interfaces
├── uploads/                   # Local upload directory (auto-created at runtime)
├── .env.example               # Environment variables template (safe placeholders only)
├── index.html                 # Vite SPA HTML entry point
├── package.json               # Dependencies and cross-platform scripts
├── server.ts                  # Unified Express + Socket.IO + Vite server entry point
├── tsconfig.json              # TypeScript compiler configuration
└── vite.config.ts             # Vite + Tailwind CSS v4 + local API/Socket proxy config
```

---

## 3. Installation Instructions (VS Code on Windows 11)

1. **Download & Extract** the complete project source folder to a local path without special characters, for example:
   `C:\Projects\ka-municipal-queue`
2. **Open in VS Code**:
   - Launch Visual Studio Code.
   - Go to **File → Open Folder...** and select `C:\Projects\ka-municipal-queue`.
   - Accept the prompt to install recommended extensions (`.vscode/extensions.json`).
3. **Open the VS Code Integrated Terminal** (`Ctrl + ~`) and install dependencies:
   ```powershell
   npm install
   ```

---

## 4. Environment Variable Configuration

1. Copy `.env.example` to `.env` in the project root:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Generate a secure 64-character local `JWT_SECRET`:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Open `.env` in VS Code and fill in your **local** settings:

| Variable | Required? | Description / Local Example |
|---|---|---|
| `NODE_ENV` | Recommended | `development` (or `production` when serving `dist/`) |
| `PORT` | Optional | Defaults to `3000` |
| `APP_URL` / `APP_BASE_URL` | Recommended | `http://localhost:3000` |
| `CORS_ORIGINS` | Optional | `http://localhost:3000,http://localhost:5173` |
| `DATABASE_URL` | **Yes** *(Option A)* | `postgresql://postgres:YOUR_LOCAL_PASSWORD@localhost:5432/ka_municipal_queue` |
| `SQL_HOST` / `SQL_PORT` / `SQL_DB_NAME` / `SQL_USER` / `SQL_PASSWORD` | **Yes** *(Option B)* | Alternative to `DATABASE_URL` (also supports `SQL_ADMIN_USER`/`SQL_ADMIN_PASSWORD` for Drizzle CLI) |
| `SQL_SSL` | Optional | `false` for local PostgreSQL (`true` only if your DB server requires SSL) |
| `JWT_SECRET` | **Yes** | Paste the 64-char hex string generated above |
| `ADMIN_PASSCODE` | Optional | Leave blank to use the built-in **Initial Admin Setup** screen on first run |
| `VITE_GOOGLE_MAPS_API_KEY` | Optional | Google Maps JS API key for Office Locator (Leaflet/OSM works without a key) |
| `SMS_PROVIDER`, `SMS_GATEWAY_URL`, `SMS_API_KEY`, `SMS_SENDER_ID`, `TWILIO_*` | Optional | Real SMS alerts (Fast2SMS, MSG91, Twilio, or generic webhook) |
| `VITE_API_BASE_URL` / `VITE_SOCKET_URL` | Optional | Leave empty for default same-origin (`:3000`) and Vite proxy (`:5173`) |

> **Security & Database Safety Warning:**
> - **NEVER** commit `.env` or `.env.local` to Git (both are ignored by `.gitignore`).
> - **NEVER** place your production Cloud SQL credentials inside your local `.env` file. Always use a dedicated local PostgreSQL database so production records are never touched.

---

## 5. Local PostgreSQL Database Setup (Safe & Isolated)

### Step 5.1 — Create a Brand-New Local Database
Run this in Windows 11 PowerShell (replace `postgres` if you use another local superuser; you will be prompted for your local PostgreSQL password):
```powershell
psql -U postgres -c "CREATE DATABASE ka_municipal_queue;"
```
*(Alternatively, open **pgAdmin 4** → Right-click **Databases** → **Create → Database...** → Name it `ka_municipal_queue`.)*

### Step 5.2 — Verify Local Database Connection
```powershell
npm run db:check
```
This read-only command confirms PostgreSQL is reachable and shows how many tables exist without modifying any data.

### Step 5.3 — Push Schema to Your Local Database
```powershell
npm run db:push
```
Drizzle Kit creates all required PostgreSQL tables from `src/db/schema.ts` in your local `ka_municipal_queue` database.

> **Automatic Reference Data Seeding:** On the first API request after startup, the server safely and idempotently populates the 3 official roles, all 31 Karnataka districts & taluks, municipal departments, services, document checklists, slots, and Karnataka public holidays using `ON CONFLICT DO NOTHING` — existing records are never deleted or overwritten.

### Optional Database Commands
- Inspect tables in a browser UI (Drizzle Studio): `npm run db:studio`
- Generate SQL migration files for versioned deployments: `npm run db:generate`

---

## 6. Running the Application Locally

### Option A — Unified Full-Stack Mode (Recommended)
Starts **Express API + Socket.IO + Vite Frontend** together on a single port (`http://localhost:3000`):
```powershell
npm run dev
```
Open your browser to: **`http://localhost:3000`**

### Option B — Separate Backend & Frontend Terminals (Optional)
If you want to run the Express backend and standalone Vite dev server in two separate VS Code terminals:

- **Terminal 1 (Backend API + Socket.IO on port `3000`):**
  ```powershell
  npm run dev:backend
  ```
- **Terminal 2 (Frontend Vite Dev Server on port `5173`, auto-proxying `/api` & `/socket.io` to `:3000`):**
  ```powershell
  npm run dev:frontend
  ```
Open your browser to: **`http://localhost:5173`**

### Option C — Local Production Build & Startup
Verify and run the compiled production bundle locally:
```powershell
npm run lint
npm run build
npm run start:prod
```
Open your browser to: **`http://localhost:3000`**

### VS Code One-Click Tasks & Debugger
- Press **`Ctrl + Shift + P`** → **Tasks: Run Task** to launch `Start Full-Stack App (Port 3000)`, `Check Local PostgreSQL Connection`, `Push Database Schema (Local DB)`, `TypeScript Type Check`, or `Build Production Bundle`.
- Open the **Run and Debug** panel (`Ctrl + Shift + D`) to debug `server.ts` directly inside VS Code.

---

## 7. First-Time Portal Setup & Existing Integrations

1. **Initial Administrator Account**: Visit `http://localhost:3000`, open the sign-in card, and use **Initial Admin Setup** (or sign in using the configured credentials) to create the first Administrator account on your local database.
2. **PostgreSQL / Cloud SQL**: Local dev connects via `DATABASE_URL` (or `SQL_HOST`/`SQL_PORT`/`SQL_USER`/`SQL_PASSWORD`/`SQL_DB_NAME`). Cloud SQL Unix socket connections remain supported in production.
3. **Socket.IO Real-Time Updates**: Automatically connects on port `3000` (or via Vite WebSocket proxy on port `5173`) for live token calling, counter boards, holiday sync, and real-time notifications.
4. **Authentication & RBAC**: Uses HttpOnly `SameSite=Lax` cookies on local HTTP (`http://localhost:3000`), JWT Bearer tokens, `bcryptjs` hashing, and strict Citizen / Municipal Officer / Administrator route guards.
5. **In-App Notifications & SMS Gateways**: Works immediately in In-App Portal mode with zero external keys; add Fast2SMS / MSG91 / Twilio credentials in `.env` when you want live outbound SMS delivery. Outgoing email delivery is gracefully marked unavailable without affecting in-app or SMS channels.
6. **File Uploads & Downloads**: Citizen documents and civic complaint photos are stored in PostgreSQL and `uploads/` with path-confined Multer validation and ownership checks.
7. **Automatic Citizen Reminder Scheduler**: Runs automatically every 5 minutes in `server.ts` for upcoming appointments, approaching token turns, document deadlines, and complaint updates.
8. **ESP32 IoT Counter Display**: REST endpoints (`/api/iot/heartbeat`, `/api/iot/current-token`), Arduino firmware (`/iot/esp32_firmware/esp32_token_display.ino`), and the built-in browser ESP32 Simulator work locally. See `/iot/README.md`.
9. **Google Maps & OpenStreetMap**: Add `VITE_GOOGLE_MAPS_API_KEY` in `.env` (restricted to `http://localhost:3000/*`) for Google Maps Office Locator; Leaflet/OpenStreetMap civic complaint maps work automatically without an API key.

---

## 8. Common Errors & Troubleshooting (Windows 11)

| Issue | Cause & Fix |
|---|---|
| **`'psql' is not recognized`** | PostgreSQL `bin` folder is not in Windows `PATH`. Add `C:\Program Files\PostgreSQL\16\bin` (adjust version) to System Environment Variables → `Path`, then restart VS Code. |
| **`npm.ps1 cannot be loaded because running scripts is disabled`** | PowerShell execution policy blocks npm scripts. Run once in PowerShell: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| **`EADDRINUSE: address already in use :::3000`** | Another process is using port `3000`. Find it with `netstat -ano \| findstr :3000` and stop it with `taskkill /PID <PID> /F`, or set `PORT="3001"` in `.env`. |
| **`password authentication failed for user "postgres"`** | Password in `.env` (`DATABASE_URL`) does not match your local PostgreSQL password. If your password contains `@`, `#`, `:`, or `%`, URL-encode it (e.g. `@` → `%40`) or use Option B (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`). |
| **`database "ka_municipal_queue" does not exist`** | Create the database first: `psql -U postgres -c "CREATE DATABASE ka_municipal_queue;"`, then run `npm run db:push`. |
| **`ECONNREFUSED 127.0.0.1:5432`** | PostgreSQL Windows Service is stopped. Open **Services** (`Win + R` → `services.msc`), locate `postgresql-x64-16` (or your version), and click **Start**. |
| **`sharp` native binary error after copying `node_modules`** | Never copy `node_modules` across operating systems. Delete `node_modules` and run a fresh `npm install` on Windows 11. |
| **Google Maps shows "For development purposes only" or API error** | Add a valid `VITE_GOOGLE_MAPS_API_KEY` in `.env`, enable **Maps JavaScript API** in Google Cloud Console, allow referrer `http://localhost:3000/*`, and restart `npm run dev`. |
| **Health check verification** | Visit `http://localhost:3000/api/health` — it should return `{"status":"ok","database":"connected",...}`. |

---

## 9. Additional Documentation
- **API & Socket.IO Reference**: `/documentation/API_DOCS.md`
- **Database Backup & Recovery**: `/documentation/DATABASE_BACKUP_RECOVERY.md`
- **ESP32 IoT Wiring & Firmware**: `/iot/README.md`
