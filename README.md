# CodeVector Products API

A backend service for browsing ~200,000 products with category filtering and cursor-based pagination, built for the CodeVector Labs take-home assignment.

## Live Demo

- **API:** https://codevector-products-it4k.onrender.com/products
- **Health check:** https://codevector-products-it4k.onrender.com/health

## The Problem

Browse 200k products, newest first, with category filtering and pagination that:
1. Stays fast at scale
2. Shows correct data even while products are being added/updated concurrently — no duplicates, nothing skipped

## Why Cursor (Keyset) Pagination Instead of OFFSET

OFFSET pagination (`LIMIT 20 OFFSET 40`) breaks under concurrent writes. If a new row is inserted while a user is on page 2, every row downstream shifts by one position — the user either sees a duplicate or skips a row entirely, depending on direction.

Cursor pagination avoids this by paging relative to the *last row you saw*, not a row count:

```sql
-- Page 1
SELECT * FROM products
WHERE category = $1
ORDER BY created_at DESC, id DESC
LIMIT 20;

-- Next page
SELECT * FROM products
WHERE (created_at, id) < ($cursor_created_at, $cursor_id)
  AND category = $1
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

**Why `(created_at, id)` as the cursor, and why both DESC:**
- `created_at` alone isn't unique — two products can share the same millisecond timestamp, especially with bulk-seeded data. `id` breaks that tie deterministically.
- Sorting by `created_at` (not `updated_at`) means a row's position is fixed at creation. New inserts get a newer `created_at`, so they land *before* the cursor — never inside a page you've already paginated past. No duplicates, nothing skipped.
- Updating an existing row's price/name doesn't touch `created_at`, so it can't move across a page boundary mid-browse either.

This is the core correctness guarantee the task description was actually testing.

## Schema & Indexes

```sql
CREATE TABLE products (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL,
  price       NUMERIC(10, 2) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_products_created_at_id
  ON products (created_at DESC, id DESC);

CREATE INDEX idx_products_category_created_at_id
  ON products (category, created_at DESC, id DESC);
```

Both indexes are composite and match the exact `WHERE` + `ORDER BY` shape of the queries above, so Postgres can use an index scan instead of a sequential scan across all 200k rows — this is what keeps pagination fast regardless of how deep into the result set you are.

## Tech Stack

- **Runtime:** Node.js + Express
- **Database:** PostgreSQL (Neon, serverless)
- **Driver:** `pg` (node-postgres)
- **Hosting:** Render (free tier)

## API

### `GET /products`

| Query param   | Type    | Required | Description                                  |
|----------------|---------|----------|-----------------------------------------------|
| `category`     | string  | no       | Filter by category                            |
| `cursor_time`  | ISO8601 | no       | `created_at` of the last row from previous page |
| `cursor_id`    | integer | no       | `id` of the last row from previous page        |
| `limit`        | integer | no       | Page size, default 20, max 100                |

**Response:**
```json
{
  "data": [ { "id": "...", "name": "...", "category": "...", "price": "...", "created_at": "...", "updated_at": "..." } ],
  "next_cursor": { "cursor_time": "...", "cursor_id": "..." },
  "count": 20
}
```

`next_cursor` is `null` when there are no more pages.

### `GET /health`

Returns `{ "status": "ok" }`. Used for uptime checks.

## Seeding Data

`scripts/seed.js` generates 200,000 products using **batched bulk inserts** (5,000 rows per `INSERT`) instead of looping single-row inserts — this cuts database round-trips from 200,000 down to 40, which is the difference between a seed that finishes in seconds vs. one that takes many minutes.

```bash
node scripts/seed.js
```

The script also creates the table and indexes if they don't already exist, so it's safe to run on a fresh database.

## Running Locally

```bash
npm install
cp .env.example .env   # then fill in your DATABASE_URL
node scripts/seed.js   # one-time: creates schema + seeds 200k rows
node src/index.js      # starts server on port 3000
```

```bash
curl "http://localhost:3000/products?category=Electronics&limit=5"
```

## What I'd Improve With More Time

- A total-count endpoint (non-trivial with cursor pagination since there's no fixed total page count without a separate query)
- Redis caching for frequently-requested category pages
- Filtering by `updated_at` to surface recently-changed items
- A minimal browse UI

## AI Usage

I used Claude to help scaffold the seed script and API route, and to reason through the OFFSET vs. cursor-pagination tradeoff. One thing it got wrong: while setting up the project locally, it suggested a `mkdir` + `cd` sequence that didn't account for me already being inside that directory, which created a nested duplicate folder I had to catch and clean up manually.
