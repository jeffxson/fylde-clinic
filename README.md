# fylde-mini

A small backend API for an online pharmacy that sells weight-loss pens and a few
supplements and accessories. It handles products, orders, price-lock discounts,
referral rewards, payment webhooks and dispatch dates.

## Tech stack

- **TypeScript** on **Node.js**
- **Hono**: web framework (runs on Node via `@hono/node-server`)
- **Zod**: request validation
- **Vitest**: tests
- **tsx**: runs TypeScript directly in development

There is no real database. `src/db.ts` holds in-memory arrays that stand in for
Postgres tables, so the project runs with no setup.

## Getting started

```bash
npm install
npm run dev          # starts the API on http://localhost:3002
npm test             # runs all tests
npm run check-types  # TypeScript type check
```

## Project structure

```
src/
  server.ts        Starts the HTTP server on port 3002
  app.ts           Routes, auth middleware and the payment webhook
  db.ts            In-memory "database", seed data, delivery fee
  types.ts         Product, Order, OrderLine and User types
  lib/
    pricing.ts     Price lock, unit prices and order totals (VAT, delivery)
    dispatch.ts    nextDispatchDate: when the pharmacy will post an order
test/
  api.test.ts      Route tests: orders, privacy, webhook, referrals
  pricing.test.ts  Price lock and totals
  dispatch.test.ts Dispatch dates, cutoff, BST/GMT, closures
```

## API

Requests to `/orders` need an `x-user-id` header (mock login).

| Method | Path                | What it does                                      |
| ------ | ------------------- | ------------------------------------------------- |
| GET    | `/products`         | Lists products                                    |
| POST   | `/orders`           | Places an order (`{ lines: [{ productId, quantity }] }`) |
| GET    | `/orders/:id`       | Shows one of the logged-in customer's own orders  |
| POST   | `/webhooks/payment` | Payment provider callback (needs `x-webhook-secret`) |

## Business rules

- Prices **include VAT** (UK retail). Most medicines are 0% VAT; supplements and
  accessories are 20%. The VAT figure on an order is the VAT inside the price.
- Every order pays a **£4.99 delivery fee**.
- **Price lock:** after a customer's single pen is dispatched, their next single
  pen gets the lower `lockPrice` if they order within 25 days (25 × 24 hours) of
  that dispatch.
- **Referrals:** when a referred customer's first order is paid, the referrer gets
  £5 account credit, once.
- **Payment webhooks** can arrive more than once, so handling them must be
  idempotent.
- Customers can only ever see **their own orders** (patient health data).

## Dispatch rules (`nextDispatchDate`)

- The pharmacy dispatches Monday to Friday.
- Orders approved before 12:00 UK time on a dispatch day go out that day;
  at 12:00 or later, the next dispatch day.
- Closure dates (bank holidays, Christmas) are skipped.
- "UK time" is Europe/London, so GMT in winter and BST in summer. The server
  runs in UTC; the function converts with the built-in `Intl` API, with no
  extra dependency.

## Fixes made

| # | File | Problem | Fix |
| - | ---- | ------- | --- |
| 1 | `lib/pricing.ts` | Price lock rounded to whole days, so it lasted almost 26 days | Compare exact milliseconds, `< 25 days` |
| 2 | `lib/pricing.ts` | Used the oldest pen dispatch, not the latest | Pick the most recent dispatch |
| 3 | `lib/pricing.ts` | VAT worked out as if added on top of the price | VAT = price × rate / (100 + rate) |
| 4 | `lib/pricing.ts` | Delivery added as text (`109 + "4.99"` = `"1094.99"`) | Convert to a number, format to 2 decimals |
| 5 | `app.ts` | Any customer could read any order | Only return orders owned by the logged-in user (404 otherwise) |
| 6 | `app.ts` | Repeated webhooks re-ran and paid the referral again | Only a pending order can become paid |
| 7 | `app.ts` | Referral paid on every order, not just the first | Check for an earlier paid order first |
| 8 | `app.ts` | Zero, negative or fractional quantities accepted | Quantity must be a positive whole number |

Each fix has tests that fail on the old code.
