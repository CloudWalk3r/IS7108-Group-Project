# Contributions and commit plan

QuickBite is split into a **core** and **12 feature modules**. Each team member owns one module (its web-service part and its pages) and commits it to GitHub from their own computer in 2-3 commits.

- The project lead commits the core and **M1 Accounts** by hand (5 commits).
- Every other member runs **their own `.bat` file** from `commit-scripts/`. It commits only their files and pushes them.
- No two commits share a file, and a module is only committed after the modules it builds on are on GitHub. The app starts and works after every single commit; features that are not committed yet are simply hidden.

## 1. Project lead: core + M1 (5 commits)

Run these in the project folder (`D:\Projects\IS7108-Group-Project`) in PowerShell or Git Bash. Each `git add` lists exactly the files of that commit.

```bash
# 1. Project setup
git add -- package.json package-lock.json .gitignore .gitattributes README.md PLAN.md docs/CONTRIBUTIONS.md shared/config.js shared/errors.js shared/validate.js shared/jsonStore.js shared/events.js
git commit -m "chore(core): project setup, shared config, validation, errors and JSON store"

# 2. API server and launcher
git add -- services/api/server.js services/api/db.js scripts/start-all.js scripts/reset-data.js
git commit -m "feat(core): API server with feature auto-loader and service launcher"

# 3. Frontend shell
git add -- frontend/css/styles.css frontend/js/api.js frontend/js/layout.js frontend/favicon.svg
git commit -m "feat(core): frontend shell, styles and API helper"

# 4. M1 Accounts API
git add -- services/api/features/auth
git commit -m "feat(auth): registration, login, JWT and profile API"

# 5. M1 Accounts pages
git add -- frontend/login.html frontend/profile.html frontend/js/pages/login.js frontend/js/pages/profile.js
git commit -m "feat(auth): login and profile pages"

git push origin main
```

Before pushing, `git status` should still list the other members' files as untracked; they are committed by their owners.

The same 5 commits can also be made with `node commit-scripts/lib/commit-module.js core` (it shows the plan and asks before committing).

### Handing the project to the team

1. Add every member as a collaborator on GitHub (repository **Settings → Collaborators**) and ask them to accept the invitation.
2. Give each member a copy of the whole project folder (a zip is fine; `node_modules` and `data` can be left out).
3. Tell each member which `.bat` file is theirs and when to run it (section 2).

The `commit-scripts/` folder is listed in `.gitignore`, so the scripts themselves are never pushed.

## 2. Order of the members

A member can run their `.bat` as soon as everything they depend on is on GitHub. If they run it too early, it says who they are waiting for and commits nothing, so running it early is harmless.

```mermaid
flowchart LR
  Core["Core + M1 (lead)"] --> M12[M12 Inspector]
  Core --> M2[M2 Restaurants]
  M12 --> M10[M10 Discovery]
  M2 --> M3[M3 Menu]
  M10 --> M6[M6 Delivery]
  M2 --> M6
  M10 --> M8[M8 SOAP gateway]
  M3 --> M5[M5 Checkout]
  M6 --> M5
  M5 --> M7[M7 Tracking]
  M5 --> M4[M4 Reviews]
  M5 --> M9[M9 Payments]
  M8 --> M9
  M9 --> M11[M11 Reports]
```

| Round | Who can run their `.bat` | Waits for |
|---|---|---|
| 1 | M12 Inspector, M2 Restaurants | Core + M1 |
| 2 | M10 Discovery, M3 Menu | M12, M2 |
| 3 | M6 Delivery, M8 SOAP gateway | M10 (and M2 for M6) |
| 4 | M5 Checkout and promotions | M3, M6 |
| 5 | M7 Tracking, M4 Reviews, M9 Payments | M5 (and M8 for M9) |
| 6 | M11 Reports | M9 |

Members in the same round can run at the same time. If two pushes collide, the script syncs and redoes its commits automatically.

## 3. What each member needs

- [Git](https://git-scm.com/download/win) and [Node.js](https://nodejs.org/) (LTS) installed.
- A GitHub account that has accepted the collaborator invitation.
- Double-click your `.bat` in the `commit-scripts` folder, then:
  1. Confirm or type your name and **the email address of your GitHub account** (so the commits count as yours).
  2. Read the list of commits and files, and answer `Y`.
  3. The first push opens a GitHub sign-in window. Sign in with your own account.

What the script does: it checks that Git and Node are installed, connects the folder to the GitHub repository, syncs with GitHub **without changing any files on disk** (`git fetch` + `git reset --mixed origin/main`), checks that the modules you depend on are already on GitHub, checks your JavaScript files for syntax errors, then makes your 2-3 commits and pushes them. Running it again after it succeeded does nothing.

| Message | Meaning |
|---|---|
| "Your module builds on work that is not on GitHub yet" | Run it again after the named member has pushed. Nothing was committed. |
| "Someone else pushed at the same time" | Normal; it retries by itself. |
| "Push failed" | Usually sign-in or access. Check you accepted the invitation, then run it again. |
| "This project folder is missing files" | Ask the lead for a complete copy of the project folder. |

## 4. Modules

Paths are relative to the project folder; `features/` means `services/api/features/`.

### M1 Accounts and authentication (project lead)
- Commits 4-5 of the lead's list above.
- API: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PUT /api/auth/me`, `PUT /api/auth/password`. JWT bearer tokens, scrypt password hashes, roles `customer`, `admin`, `rider`.
- Pages: `login.html` (login and registration), `profile.html` (edit profile, change password).

### M2 Restaurants - `commit-m02-restaurants.bat`
Waits for: Core + M1.
1. `feat(restaurants): restaurant REST resource with search and admin CRUD` - `features/restaurants/`
2. `feat(restaurants): home page with search and cuisine filter` - `frontend/index.html`, `frontend/js/pages/home.js`
3. `feat(restaurants): restaurant admin page` - `frontend/admin-restaurants.html`, `frontend/js/pages/admin-restaurants.js`

API: `GET /api/restaurants?search=&cuisine=`, `GET /api/restaurants/:id`, `POST`, `PUT /api/restaurants/:id`, `DELETE /api/restaurants/:id` (409 while it has active orders).

### M3 Menu - `commit-m03-menu.bat`
Waits for: M2.
1. `feat(menu): menu items as a nested REST resource` - `features/menu/`
2. `feat(menu): restaurant page with menu and cart summary` - `frontend/restaurant.html`, `frontend/js/pages/restaurant.js`
3. `feat(menu): menu admin page` - `frontend/admin-menu.html`, `frontend/js/pages/admin-menu.js`

API: `GET/POST /api/restaurants/:id/menu`, `GET/PUT/PATCH/DELETE /api/menu-items/:id`.

### M4 Reviews and ratings - `commit-m04-reviews.bat`
Waits for: M5.
1. `feat(reviews): restaurant reviews API with pagination and ratings` - `features/reviews/`
2. `feat(reviews): reviews widget` - `frontend/js/widgets/reviews.js`

API: `GET /api/restaurants/:id/reviews?page=&limit=`, `POST /api/restaurants/:id/reviews` (only after one of your orders from that restaurant was delivered; one review per customer), `DELETE /api/reviews/:id`. Keeps the restaurant's average rating up to date. The widget appears on the restaurant page and on delivered orders.

### M5 Checkout and promotions - `commit-m05-checkout.bat`
Waits for: M3, M6.
1. `feat(promotions): promo codes API and admin page` - `features/promotions/`, `frontend/admin-promotions.html`, `frontend/js/pages/admin-promotions.js`
2. `feat(checkout): order placement with delivery quote and promo codes` - `features/checkout/`
3. `feat(checkout): checkout and order history pages` - `frontend/cart.html`, `frontend/js/pages/cart.js`, `frontend/orders.html`, `frontend/js/pages/orders.js`

API: `POST /api/promotions/validate`, `GET/POST /api/promotions`, `PUT/PATCH/DELETE /api/promotions/:id` (admin), `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id`.

### M6 Delivery - `commit-m06-delivery.bat`
Waits for: M10, M2.
1. `feat(delivery): REST delivery service with rider updates and signed webhooks` - `services/delivery/`, `scripts/start-delivery2.js`
2. `feat(delivery): delivery client, quotes and rider API` - `features/delivery/`
3. `feat(delivery): rider page` - `frontend/rider.html`, `frontend/js/pages/rider.js`

Delivery Service (port 4200): `GET /api/v1/zones`, `POST /api/v1/quotes`, `POST/GET /api/v1/deliveries`, `GET/PATCH /api/v1/deliveries/:id`; sends `X-QuickBite-Signature` webhooks on every status change. API: `GET /api/delivery/zones`, `POST /api/delivery/quotes`, `GET /api/rider/deliveries`, `PATCH /api/rider/deliveries/:id`.

### M7 Tracking and notifications - `commit-m07-tracking.bat`
Waits for: M5.
1. `feat(tracking): live tracking sync and delivery webhook receiver` - `features/tracking/`
2. `feat(notifications): order notifications API and header bell` - `features/notifications/`, `frontend/js/widgets/notifications-bell.js`
3. `feat(tracking): order tracking page` - `frontend/track.html`, `frontend/js/pages/track.js`

API: `GET /api/orders/:id/tracking`, `POST /api/webhooks/delivery` (HMAC verified), `GET/PATCH /api/notifications`, `PATCH/DELETE /api/notifications/:id`.

### M8 SOAP payment gateway - `commit-m08-soap-gateway.bat`
Waits for: M10.
1. `feat(payment-soap): WSDL contract and payment rules` - `services/payment-soap/payment.wsdl`, `services/payment-soap/paymentRules.js`
2. `feat(payment-soap): SOAP server with settlement report and faults` - `services/payment-soap/server.js`
3. `feat(payment-soap): SOAP tester page and sample envelopes` - `services/payment-soap/public/`, `docs/soap/`

SOAP operations (port 4100): `ProcessPayment`, `GetPaymentStatus`, `RefundPayment`, `GetSettlementReport`, with an `AuthHeader` SOAP header and SOAP Faults.

### M9 Payments - `commit-m09-payments.bat`
Waits for: M5, M8.
1. `feat(payments): SOAP payment client, pay, status and cancel with refund` - `features/payments/`
2. `feat(payments): payment page with test cards` - `frontend/payment.html`, `frontend/js/pages/payment.js`
3. `feat(payments): orders and payments admin page` - `frontend/admin-orders.html`, `frontend/js/pages/admin-orders.js`

API: `POST /api/orders/:id/payment` (SOAP `ProcessPayment`, then books a rider; refunds automatically if that fails), `GET /api/orders/:id/payment` (SOAP `GetPaymentStatus`), `PATCH /api/orders/:id` (cancel with SOAP `RefundPayment`).

### M10 Service discovery - `commit-m10-discovery.bat`
Waits for: M12.
1. `feat(registry): service registry with heartbeats and lookup` - `services/registry/`
2. `feat(discovery): registry client, service lookup and REST client` - `shared/registryClient.js`, `features/discovery/`
3. `feat(discovery): service registry page` - `frontend/services.html`, `frontend/js/pages/services.js`

Registry (port 4000): `POST /registry/services` (register), `PUT /registry/services/:id/heartbeat`, `DELETE /registry/services/:id`, `GET /registry/services`, `GET /registry/lookup/:name` (returns a random live instance, which spreads the load). API: `GET /api/services`.

### M11 Reports - `commit-m11-reports.bat`
Waits for: M9.
1. `feat(reports): XML and CSV serialisers` - `features/reports/formatters.js`
2. `feat(reports): sales and reconciliation reports with content negotiation` - `features/reports/index.js`, `features/reports/routes.js`
3. `feat(reports): reports admin page` - `frontend/admin-reports.html`, `frontend/js/pages/admin-reports.js`

API: `GET /api/reports/sales?from=&to=` answers in JSON, XML or CSV depending on the `Accept` header (406 otherwise); `GET /api/reports/reconciliation?date=` compares paid orders with SOAP `GetSettlementReport`.

### M12 Inspector and QA - `commit-m12-inspector.bat`
Waits for: Core + M1.
1. `feat(inspector): interaction log with masking and /api/logs` - `features/inspector/index.js`, `features/inspector/log.js`
2. `feat(inspector): live request/response inspector page` - `frontend/inspector.html`, `frontend/js/pages/inspector.js`
3. `docs(inspector): OpenAPI document, API docs page and smoke test` - `features/inspector/openapi.json`, `frontend/api-docs.html`, `frontend/js/pages/api-docs.js`, `scripts/smoke-test.js`, `docs/requests.http`

API: `GET/DELETE /api/logs`, `GET /api/docs/openapi.json`. The smoke test (`npm run smoke`) only tests installed features.
