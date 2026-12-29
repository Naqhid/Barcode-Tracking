# Barcode Tracking – Upper Production

React + TypeScript + Tailwind CSS client, Node/Express API, MySQL database.
Converted from `Barcode Tracking – Upper Production App v2 (1).html`. The colour theme is unchanged (`client/tailwind.config.js`, `ft-*` colours).

## Setup

1. Server
   ```
   cd server
   copy .env.example .env      (edit DB_USER / DB_PASSWORD)
   npm install
   npm run db:init             (creates the database, tables and sample orders)
   npm run dev                 (http://localhost:3001)
   ```
2. Client
   ```
   cd client
   npm install
   npm run dev                 (http://localhost:5173, proxies /api to port 3001)
   ```

## Structure

- `server/schema.sql`: tables `size_master`, `orders`, `order_sizes`, `batches`, `job_cards`, `scan_logs`.
- `server/src/routes`: `master.js` (sizes, orders), `plan.js` (validate and create plans), `scan.js` (job cards, scan rules, scan log), `reports.js` (dashboard, reports).
- `client/src/pages`: Dashboard, Orders, Planning, Scan, JobCards, Reports.

The scan rules (IN needs the previous process OUT, OUT needs IN at the same process) are enforced on the server in a transaction. One job card = 12 pairs. The sample data has no job cards. Create a plan in the Planning page to generate them.

Bulk plan CSV format:
```
order_no,pairs
ORD-2601,120
ORD-2602,60
```
