# Brew & Bloom – Smart Cafe Waiter Dashboard

Full-stack React + Node.js + SQLite waiter dashboard with real-time SSE notifications and ESP32 hardware integration.

## Architecture
- **Database (`server/db.js` / `server/cafe.db`)**: Built-in Node SQLite (`node:sqlite`) storing waiters, sessions, zones, tables, requests, request status logs, notifications, and hardware settings.
- **Backend (`server/index.js`)**: REST API + Server-Sent Events (`/api/events`) + Windows USB Serial bridge (`server/serialManager.js`) + static `dist/` serving.
- **Frontend (`src/`)**: React + Vite dashboard with real-time toast & bell notifications, audio chime, zone claiming, table status overview, and an **ESP32 Hardware** tab.
- **ESP32 Sketches (`esp32/`)**:
  - Works directly with your existing Serial polling sketch (`WAITER: 1 | BILL: 1 | MANAGER: 1 | FOOD: 1`) via either the **Backend USB Serial Bridge** or **Browser Web Serial**.
  - `esp32/cafe_buttons_serial/cafe_buttons_serial.ino`: Debounced USB Serial event sketch.
  - `esp32/cafe_buttons_wifi/cafe_buttons_wifi.ino`: Direct Wi-Fi HTTP `POST /api/request` sketch.

## Run (Development)
    npm install
    npm run dev

- Frontend: `http://localhost:5173`
- Backend API + SQLite: `http://localhost:3001`

## Run (Production)
    npm run build
    npm start

## ESP32 Hardware Endpoint
Point Wi-Fi table buttons at:

    POST http://<this-pc-ip>:3001/api/request
    {"table":"T1","category":"waiter"}

`table` is `T1`–`T15` (or `1`–`15`). `category` is `waiter`, `water`, `cutlery`, `bill`, `manager`, or `food` (or `1`–`6`).

## Demo logins (password: cafe123)
waiter1 (Aarav), waiter2 (Meera), waiter3 (Rohan)
