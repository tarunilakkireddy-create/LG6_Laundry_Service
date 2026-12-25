# LG-6 Laundry Pickup and Delivery Service

A modular REST API for booking laundry pickups, selecting garment/service combinations, calculating prices on the server, tracking deliveries, and producing invoices and workload reports. The project keeps the SQLite and MongoDB phases separate; set `DATABASE_PHASE` to choose which backend serves the common API paths.

## Team

1. Shrehith
2. Karthik Yadav
3. Shiva Teja
4. Sri Chandana
5. Taruni

The ownership assignments below are a suggested work split for the team. They do not claim that any person has already authored or committed the listed implementation.

## Technologies

- Node.js and Express 5
- SQLite with `better-sqlite3`
- MongoDB with Mongoose
- bcrypt password hashing and JSON Web Tokens
- Node.js `fs/promises` and streams
- Node.js built-in test runner
- Postman collection and environment

## Architecture

```text
server.js                  Express app, phase selection, route mounts
config/                    MongoDB connection configuration
controllers/               SQLite controllers
controllers/mongo/         MongoDB controllers
database/                  SQLite schema, migrations, and seed
middleware/                JWT, role, request/error logging, ID validation
models/mongo/              Mongoose schemas and references
routes/                    SQLite routers
routes/mongo/              MongoDB routers
services/                  Invoice and stream-processing services
utils/                     Shared file logger
invoices/                  Generated order invoice files
logs/                      Request and error logs
uploads/                   Reserved for future upload resources
tests/                     SQLite integration, SQLite migration, Mongo schema/API tests
postman/                   Postman collection and environment
scripts/                   Admin setup and test-token helpers
```

### Resource ownership proposal

| Team member | End-to-end resource ownership | Main implementation areas |
|---|---|---|
| Shrehith | Authentication and users | Auth/user routes, controllers, validation, SQLite/Mongoose user schemas, auth tests |
| Karthik Yadav | Services and garment prices | Routes, controllers, validation, SQLite/Mongoose persistence, JOIN/populate and CRUD tests |
| Shiva Teja | Orders and order items | Routes, controllers, pricing/transactions, persistence, ownership and order tests |
| Sri Chandana | Pickup slots and deliveries | Routes, controllers, validation, persistence, assignment/progress tests |
| Taruni | MongoDB order search and reports/invoices | Mongo order-query implementation/tests, invoice/report services and tests, project/Postman documentation |

Use the team workflow below to confirm or reassign this proposal before members take ownership. It is not a record of commits or prior contributions.

## Installation

From the project directory:

```powershell
npm install
```

Create `.env` from `.env.example` only if you do not already have an `.env` file. Do not overwrite an existing file containing local configuration or secrets.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Set a private, random `JWT_SECRET` in `.env`. Never commit `.env`. The checked-in `.env.example` contains placeholders only.

## SQLite phase

SQLite is the default phase. Its database file defaults to `database/laundry.sqlite`; override it with `SQLITE_PATH` when you need an isolated database. On startup, the application enables foreign keys, creates the schema if needed, and migrates legacy order statuses while preserving order/item/delivery IDs and data.

Seed example services, prices, and pickup slots:

```powershell
$env:DATABASE_PHASE = 'sqlite'
npm run seed
```

Create the first administrator using environment variables rather than a hard-coded password:

```powershell
$env:ADMIN_NAME = 'Project Administrator'
$env:ADMIN_EMAIL = 'admin@example.com'
$env:ADMIN_PASSWORD = Read-Host 'Enter a unique admin password (12+ characters)'
npm run create-admin
Remove-Item Env:ADMIN_NAME, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
```

The environment password is used only to create a bcrypt hash; the database stores the hash, never the clear-text password. Do not use the example email/password values in a real deployment.

Start the API:

```powershell
$env:DATABASE_PHASE = 'sqlite'
npm start
```

Expected startup output includes `SQLite database connected successfully!`, `Server running on port 3000`, and `Laundry API is ready (sqlite).`. The root health endpoint is `GET http://localhost:3000/`.

## MongoDB phase

MongoDB has its own Mongoose models, controllers, and routers. It does not replace SQLite files or data. Set a MongoDB URI for a local replica set or Atlas, then select the MongoDB phase:

```powershell
$env:DATABASE_PHASE = 'mongodb'
$env:MONGODB_URI = 'mongodb://127.0.0.1:27017/lg6_laundry_service?replicaSet=rs0'
npm start
```

Order and order-item writes use MongoDB transactions. A local MongoDB server must therefore run as a replica set (Atlas already supports transactions). For a local development instance, configure a replica set in MongoDB and initialize it once with `rs.initiate()` in `mongosh`; use your own MongoDB installation paths and data directory.

Create a MongoDB administrator with the same private environment values:

```powershell
$env:ADMIN_NAME = 'Project Administrator'
$env:ADMIN_EMAIL = 'admin@example.com'
$env:ADMIN_PASSWORD = Read-Host 'Enter a unique admin password (12+ characters)'
npm run create-admin:mongo
Remove-Item Env:ADMIN_NAME, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
```

The MongoDB active URI is `MONGODB_URI`. The integration-test URI must point to a dedicated database named `lg6_laundry_test_*`; its test suite drops that database when it finishes.

## Environment variables

| Name | Purpose |
|---|---|
| `PORT` | Express listening port (defaults to `3000`) |
| `NODE_ENV` | Runtime environment |
| `DATABASE_PHASE` | `sqlite` (default) or `mongodb` |
| `SQLITE_PATH` | Optional SQLite file path |
| `JWT_SECRET` | Private signing secret; required for auth |
| `MONGODB_URI` | MongoDB URI when using the MongoDB phase |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Temporary environment input for admin bootstrap scripts |
| `MONGODB_TEST_URI` | Optional replica-set URI to a disposable `lg6_laundry_test_*` database |

## Authentication and authorization

1. Register with `POST /api/auth/register`; public registration always creates a `customer`, even if a role is submitted.
2. Log in with `POST /api/auth/login` and copy `data.token`.
3. Send `Authorization: Bearer <token>` on protected calls.
4. `GET /api/auth/profile` returns the current account without its password hash.
5. `POST /api/auth/logout` invalidates the current SQLite token; MongoDB increments the account token version, invalidating that account's active tokens.
6. Tokens expire after one hour. Missing, invalid, expired, and revoked tokens return `401`.

Role summary:

| Role | Permissions |
|---|---|
| `admin` | Manage users, services, prices, slots, orders, items, and deliveries; access reports; assign delivery staff |
| `delivery_staff` | Read assigned deliveries/orders and update assigned delivery progress |
| `customer` | Read services/prices/slots, create and view own orders, read own items/deliveries, cancel eligible own orders, and retrieve own invoices |

Customers never select their own `customer_id` when creating an order; the API takes it from the verified token. Requests for another customer's order return `404` to avoid disclosing its existence. Admin-only operations return `403` for authenticated users without the required role.

## Order lifecycle and price calculation

The order status flow is `Pending â†’ Confirmed â†’ Picked Up â†’ Processing â†’ Ready for Delivery â†’ Out for Delivery â†’ Delivered`. Cancellation is allowed only while the order is `Pending`. Delivery progress is restricted to its assigned delivery staff and is synchronized with the order lifecycle.

Orders require a pickup slot, pickup address, and one or more distinct garment-price IDs with positive integer quantities. The server reads current prices from the selected database and calculates `quantity Ã— unit price`; client-supplied totals are rejected. SQLite order and item creation is a transaction. MongoDB order and item writes use a transaction and thus require a replica set or Atlas.

## Invoices

`GET /api/orders/:id/invoice` verifies the caller's role and order ownership, generates an itemized plain-text invoice using `fs/promises`, saves it in `invoices/`, and returns it as an attachment. It contains invoice/order numbers, customer, garment/service rows, quantity, unit prices, subtotal, total, pickup details, and order date. Generated invoice files are ignored by Git.

## Daily stream report (SQLite)

`GET /api/reports/daily-workload?date=YYYY-MM-DD` is admin-only in the SQLite phase. It streams rows from actual SQLite order/item data through a Transform stream and `stream.pipeline()`, groups garment counts by service, and reports bad rows. It does not materialize the full query result in memory. Example:

```json
{
  "success": true,
  "message": "Daily workload report generated successfully",
  "data": {
    "date": "2026-12-24",
    "summary": [
      { "service": "Washing", "totalGarments": 2 }
    ],
    "invalidRows": 0
  }
}
```

## API reference

All success responses use `{ "success": true, "message": "...", "data": ... }`. Errors use `{ "success": false, "message": "..." }`. `204` deletes intentionally return no body. MongoDB resource fields use camelCase; SQLite resource fields use the existing snake_case schema names.

| Endpoint | Method | Description | Authentication | Allowed roles | Resource owner |
|---|---|---|---|---|---|
| `/api/auth/register` | POST | Register customer | No | Public (customer only) | Shrehith |
| `/api/auth/login` | POST | Login and issue JWT | No | Public | Shrehith |
| `/api/auth/profile` | GET | Current profile | Yes | All | Shrehith |
| `/api/auth/logout` | POST | Revoke current token/session | Yes | All | Shrehith |
| `/api/users` | GET, POST | List/create users | Yes | Admin | Shrehith |
| `/api/users/:id` | GET, PUT, DELETE | Read/update/delete user | Yes | Admin | Shrehith |
| `/api/services` | GET, POST | List active/create service | GET: No; POST: Yes | Public / Admin | Karthik Yadav |
| `/api/services/:id` | GET, PUT, DELETE | Read/update/delete service | GET: No; writes: Yes | Public / Admin | Karthik Yadav |
| `/api/garment-prices` | GET, POST | List/create garment prices | GET: No; POST: Yes | Public / Admin | Karthik Yadav |
| `/api/garment-prices/details` | GET | Prices with service name | No | Public | Karthik Yadav |
| `/api/garment-prices/:id` | GET, PUT, DELETE | Read/update/delete price | GET: No; writes: Yes | Public / Admin | Karthik Yadav |
| `/api/pickup-slots` | GET, POST | List/create pickup slots | GET: No; POST: Yes | Public / Admin | Sri Chandana |
| `/api/pickup-slots/:id` | GET, PUT, DELETE | Read/update/delete slot | GET: No; writes: Yes | Public / Admin | Sri Chandana |
| `/api/orders` | GET | List permitted orders; MongoDB also supports filters/search/sort/page | Yes | All (scoped by role) | Shiva Teja / Taruni (Mongo query) |
| `/api/orders` | POST | Create order with server-calculated total | Yes | Customer, Admin | Shiva Teja |
| `/api/orders/:id` | GET | Read order | Yes | Admin, owner customer, assigned staff | Shiva Teja |
| `/api/orders/:id/details` | GET | Joined/populated order details | Yes | Admin, owner customer, assigned staff | Shiva Teja |
| `/api/orders/:id` | PUT | Update permitted fields/status | Yes | Admin | Shiva Teja |
| `/api/orders/:id` | DELETE | Delete order and dependent rows | Yes | Admin | Shiva Teja |
| `/api/orders/:id/cancel` | POST | Cancel eligible own order | Yes | Customer (owner) | Shiva Teja |
| `/api/orders/:id/invoice` | GET | Generate and download invoice | Yes | Admin, owner customer, assigned staff | Shiva Teja |
| `/api/order-items` | GET, POST | List/create order items | Yes | All scoped / Admin | Shiva Teja |
| `/api/order-items/:id` | GET, PUT, DELETE | Read/update/delete order item | Yes | All scoped / Admin | Shiva Teja |
| `/api/deliveries` | GET, POST | List/create/assign delivery | Yes | All scoped / Admin | Sri Chandana |
| `/api/deliveries/:id` | GET, PUT, DELETE | Read/progress/delete delivery | Yes | All scoped / Admin, assigned staff | Sri Chandana |
| `/api/reports/daily-workload?date=YYYY-MM-DD` | GET | Stream daily service workload (SQLite) | Yes | Admin | Taruni |

MongoDB `GET /api/orders` query parameters: `customer`, `orderNumber`, `search`, `status`, `serviceType`, `startDate`, `endDate`, `sortBy`, `order`, `page`, and `limit`. They combine in a single filter. Sorting supports `pickupTime`, `totalAmount`, and `createdAt`; `order` is `asc` or `desc`; `limit` is capped at 100. Customers and delivery staff remain scoped regardless of supplied filters.

Examples (MongoDB phase):

```text
GET /api/orders?status=Pending&page=1&limit=10
GET /api/orders?search=ord001
GET /api/orders?serviceType=Washing
GET /api/orders?startDate=2026-12-01&endDate=2026-12-24
GET /api/orders?sortBy=pickupTime&order=asc
GET /api/orders?sortBy=totalAmount&order=desc
GET /api/orders?status=Pending&serviceType=Washing&page=1&limit=10
```

## Testing

Run SQLite API tests, SQLite migration tests, and Mongo schema-validation tests:

```powershell
npm test
```

The MongoDB API suite is skipped unless `MONGODB_TEST_URI` points to a dedicated replica-set database matching `lg6_laundry_test_*`. With that test database selected:

```powershell
$env:MONGODB_TEST_URI = 'mongodb://127.0.0.1:27017/lg6_laundry_test_local?replicaSet=rs0'
npm run test:mongodb
Remove-Item Env:MONGODB_TEST_URI
```

The suite creates fixtures in and drops only that exact test database. Do not point it at a development, production, or shared database.

## Postman

Import `postman/LG6-Laundry-Service.postman_collection.json` and `postman/LG6-Laundry-Service.postman_environment.json`. Set the environment's `baseUrl` and start the server process with the matching `DATABASE_PHASE`; Postman's `phase` variable is descriptive only and does not switch the backend. Set credentials/tokens locally and first create an admin using the relevant bootstrap script. The collection includes registration/login, duplicate/invalid auth cases, role checks, resource CRUD, order pricing/ownership, details, invoices, report, and MongoDB filter/sort/pagination requests. It is an API catalogue rather than a safe one-click sequence: run create requests before dependent requests and cleanup/delete requests only after related checks finish.

An expired token can be produced without revealing the signing secret:

```powershell
$env:TOKEN_VERSION = '0'
npm run create-expired-token -- <userId> <admin|delivery_staff|customer>
Remove-Item Env:TOKEN_VERSION
```

Copy the printed token into the Postman `expiredToken` variable and run the expired-token request. For MongoDB users with a changed token version, use the account's current token version; the expired timestamp is checked first.

## Suggested Git workflow and tags

Git is initialized in this project. The initial commit is 8da5350 (Initial commit: LG6 Laundry Service SQLite and MongoDB). The annotated tags v1-sqlite and v2-mongodb have been created. Both tags currently point to the initial commit; separate phase commits can be added if the evaluation requires distinct phase history.

Suggested team process:

1. Each member configures their own Git author identity (never share accounts):

   ```powershell
   git config user.name "Your Name"
   git config user.email "your-github-email@example.com"
   ```
2. The repository owner initializes Git once, reviews `.gitignore`, and makes the initial baseline commit.
3. Each member creates a feature branch for their assigned resource, implements routes/controller/validation/persistence/tests, runs tests, and commits with their own account:

   ```powershell
   git switch -c feature/<resource-name>
   # edit and test the owned resource
   git add <resource-files>
   git commit -m "Implement <resource-name> resource"
   git push -u origin feature/<resource-name>
   ```

   For example, use `feature/pickup-slots` or `feature/order-items`.
4. Open a pull request, request review from another member, and merge through the team's normal review process.
5. After the SQLite phase is reviewed and committed, create an annotated tag on that real commit:

   ```powershell
   git tag -a v1-sqlite -m "SQLite phase"
   ```
6. After MongoDB is reviewed and committed, tag the corresponding real commit:

   ```powershell
   git tag -a v2-mongodb -m "MongoDB phase"
   git push origin --tags
   ```

Do not attribute work to a teammate unless that teammate actually made the commits. To put the SQLite phase on an earlier tag and MongoDB work on a later tag, create the tags at the appropriate real phase commits rather than tagging the same final state.

## Rubric audit

| Area | Status |
|---|---|
| M1 modular Express structure and centralized logging/errors | Implemented |
| M2 SQLite related tables, foreign keys, parameterized CRUD, and JOIN endpoints | Implemented |
| M3 CRUD, body validation, response shape, status/ownership rules | Implemented for listed resources |
| M4 bcrypt, JWT expiry/verification, and logout invalidation | Implemented for both phases |
| M5 roles, ownership scoping, request/error logging | Implemented |
| M6 async itemized invoices | Implemented for both phases |
| M7 SQLite Transform/pipeline workload report | Implemented |
| M8 Mongoose models/references/populate and phase selection | Implemented |
| M9 MongoDB CRUD and combined order query filters | Implemented |
| M10 MongoDB authentication and role protection | Implemented |
| Automated tests | SQLite and MongoDB tests present; Mongo API tests require a replica-set test URI |
| Postman collection/environment and README | Included |
| `v1-sqlite`, `v2-mongodb` Git tags | Created; both currently point to the initial commit |

