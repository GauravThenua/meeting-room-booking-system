# Meeting Room & Resource Booking Management System

Full-stack web application built with **React.js**, **Node.js (Express)**, and **PostgreSQL**.

## Tech Stack
- **Frontend:** React 18, React Router v6, Vite, Lucide Icons
- **Backend:** Node.js, Express.js, `pg` (PostgreSQL driver), `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`
- **Database:** PostgreSQL

## Project Structure
```
├── backend/
│   ├── src/
│   │   ├── config/db.js           # PostgreSQL connection pool
│   │   ├── db/schema.sql          # Tables, constraints, and indexes
│   │   ├── db/initDb.js           # Schema migration + initial seed script
│   │   ├── middleware/            # JWT auth, RBAC, centralized error handler
│   │   ├── utils/validators.js    # Date, time, pagination, input validators
│   │   ├── controllers/           # Auth, Resource, Booking, Dashboard logic
│   │   ├── routes/                # Express REST routers
│   │   ├── app.js                 # Express app configuration
│   │   └── server.js              # Server bootstrap
│   └── tests/api.test.js          # Backend unit tests
└── frontend/
    └── src/
        ├── api/client.js          # Fetch API wrapper with JWT attachment
        ├── context/AuthContext.jsx
        ├── components/            # Layout, ProtectedRoute, Modals, Pagination
        └── pages/                 # Login, Register, Dashboard, Resources, Bookings
```

## Setup & Running Locally

### 1. Create PostgreSQL Database
Create a PostgreSQL database (for example `meeting_room_booking`):
```sql
CREATE DATABASE meeting_room_booking;
```

### 2. Configure & Start Backend
```bash
cd backend
cp .env.example .env
# Update DATABASE_URL and JWT_SECRET in .env if needed
npm install
npm run db:init
npm run dev
```
Backend runs on `http://localhost:5000`.

### 3. Start Frontend
```bash
cd frontend
npm install
npm run dev
```
Frontend runs on `http://localhost:5173` (with `/api` proxied to `http://localhost:5000`).

## Seeded Demo Accounts
- **Admin:** `admin@company.com` / `Admin@123`
- **Employee:** `employee@company.com` / `Employee@123`

## Key Business Rules & Security Highlights
- **Authentication & RBAC:** Passwords hashed with `bcryptjs` (10 salt rounds); stateless JWT authentication; self-registration always assigns `employee` role; admin endpoints protected by `authorizeRoles('admin')`.
- **Booking Validation:** Prevents past dates/times, invalid `start_time >= end_time`, disabled resources, attendee counts exceeding room capacity, and overlapping time slots using row-level PostgreSQL locking (`SELECT ... FOR UPDATE`) inside transactions.
- **Approval Workflow:** Supports `pending`, `approved`, `rejected` (requires rejection reason), and `cancelled` (owner/admin only, future bookings only).
