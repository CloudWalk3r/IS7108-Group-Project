# QuickBite - Online Food Ordering & Delivery

IS 7108 Web Service Technology - Group Project, Faculty of Computing, Sabaragamuwa University of Sri Lanka.

QuickBite is a food ordering website for Colombo. Customers browse restaurants, order food, apply promo codes, pay by card, track their rider live, get notified when the order moves, and review the restaurant afterwards. Under the hood the system is built from **four cooperating web services**:

| Service | Technology | Port | What it does |
|---|---|---|---|
| QuickBite API + website | REST, JSON, JWT | 3000 | Website and the REST API used by the browser |
| Payment Gateway | **SOAP 1.1, WSDL, XML** | 4100 | Simulated bank: `ProcessPayment`, `GetPaymentStatus`, `RefundPayment`, `GetSettlementReport` |
| Delivery Service | REST, JSON, webhooks | 4200 | Delivery zones, fee/ETA quotes, rider assignment, tracking; pushes signed webhooks to the API |
| Service Registry | REST, JSON | 4000 | Service discovery: register, heartbeat, lookup with load balancing |

```mermaid
flowchart LR
  B[Browser<br/>HTML/CSS/JS] -- "REST / JSON<br/>fetch()" --> A[QuickBite API<br/>:3000]
  A -- "SOAP / XML<br/>ProcessPayment, RefundPayment..." --> P[Payment Gateway<br/>:4100]
  A -- "REST / JSON<br/>quotes, deliveries" --> D[Delivery Service<br/>:4200]
  D -- "webhook (HMAC signed)" --> A
  A -- "lookup" --> R[Service Registry<br/>:4000]
  P -- "register + heartbeat" --> R
  D -- "register + heartbeat" --> R
  A -- "register + heartbeat" --> R
```

## Requirements

- [Node.js](https://nodejs.org/) 18 or newer (developed on Node 25)
- No database server needed: data is stored in JSON files under `data/` (created automatically).

## Run it

```bash
npm install
npm start
```

Then open:

| URL | What |
|---|---|
| http://localhost:3000 | The website |
| http://localhost:3000/services.html | Service registry: every registered instance and its heartbeat |
| http://localhost:3000/inspector.html | **Service Inspector**: every REST/SOAP request and response, live |
| http://localhost:3000/api-docs.html | REST API documentation (rendered from the OpenAPI document) |
| http://localhost:4100/ | SOAP tester: send raw SOAP envelopes to the Payment Gateway |
| http://localhost:4100/soap/payment?wsdl | Payment Gateway WSDL |
| http://localhost:4000/registry/services | Raw registry contents |

`npm start` launches all four services in one terminal. Each service can also be started on its own (`npm run start:registry`, `start:payment`, `start:delivery`, `start:api`), which is useful to show what happens when a service is down. `npm run start:delivery2` starts a second Delivery Service on port 4201 to show load balancing through the registry.

Other scripts:

- `npm run smoke` - end-to-end test of every feature (run while the system is up). It only tests the features that are installed, so it works at any stage of the project.
- `npm run reset` - delete all data so the system re-seeds on the next start (stop the services first).

Set `DELIVERY_AUTO_ADVANCE=false` before `npm start` if deliveries should only move when the rider presses the buttons on the rider page (by default they also advance by themselves over about two minutes).

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Customer | customer@quickbite.lk | Customer@123 |
| Admin | admin@quickbite.lk | Admin@123 |
| Rider | rider@quickbite.lk | Rider@123 |

### Promo codes

| Code | Effect |
|---|---|
| WELCOME10 | 10% off orders of LKR 1,000 or more, at most LKR 500 |
| KOTTU200 | LKR 200 off orders of LKR 1,500 or more (first 100 uses) |
| AVURUDU25 | Expired, to show the validation error |

### Test cards (Payment Gateway)

Use any future expiry date and any 3-digit CVV. The payment page has one-click buttons for these.

| Card number | Result |
|---|---|
| 4111 1111 1111 1111 | Approved (Visa) |
| 5555 5555 5555 4444 | Approved (Mastercard) |
| 4000 0000 0000 0002 | Declined by issuer (normal SOAP response, `status=DECLINED`) |
| 4000 0000 0000 9995 | Insufficient funds (normal SOAP response, `status=DECLINED`) |
| 4111 1111 1111 1112 | Fails the Luhn check, so the gateway returns a **SOAP Fault** `INVALID_CARD` |
| any valid card with expiry in the past | **SOAP Fault** `CARD_EXPIRED` |

## How the code is organised

The project is a small **core** plus **12 feature modules**, one per team member (see [docs/CONTRIBUTIONS.md](docs/CONTRIBUTIONS.md)).

- Every API feature is a folder `services/api/features/<name>/` whose `index.js` exports `{ name, requires, routes, seed, init }`. The core server (`services/api/server.js`) loads these folders automatically and skips any feature whose required features are missing.
- `GET /api/features` lists the installed features. The website uses it to show only the pages and widgets that exist (`frontend/js/layout.js`).
- Features talk to each other through a small event bus (`shared/events.js`): checkout publishes `order.status`, notifications subscribes to it.

```
frontend/                   Website (plain HTML/CSS/JS, served by the API)
  js/api.js                 fetch() wrapper - every browser -> REST call goes through here
  js/layout.js              Header, admin menu, widgets, modal forms
  js/pages/*.js             One script per page
  js/widgets/*.js           Reviews and notification bell, loaded only if the feature exists
services/
  api/server.js             QuickBite REST API (Express) with the feature auto-loader
  api/features/<name>/      auth, restaurants, menu, reviews, promotions, checkout, delivery,
                            tracking, notifications, payments, discovery, reports, inspector
  payment-soap/             SOAP Payment Gateway (node-soap) + payment.wsdl + tester page
  delivery/                 REST Delivery Service + webhook dispatcher
  registry/                 Service Registry
shared/                     Config, JSON store, validation, errors, events, registry client
scripts/                    start-all, smoke-test, reset-data, start-delivery2
docs/                       Contributions, sample REST requests and SOAP envelopes
```

## Where the web service technology is

| Concept | Where to look |
|---|---|
| REST resources and all HTTP methods (GET, POST, PUT, PATCH, DELETE) | `services/api/features/*/routes.js` |
| Nested resources and pagination | `features/menu` (`/restaurants/:id/menu`), `features/reviews` (`?page=&limit=`) |
| Status codes (200, 201, 204, 400, 401, 402, 403, 404, 406, 409, 422, 502, 503) | the routes, plus `shared/errors.js` |
| JSON request/response from the browser | `frontend/js/api.js` (`apiRequest`) |
| Content negotiation (JSON / XML / CSV from one URL) | `features/reports/routes.js`, `features/reports/formatters.js` |
| SOAP service implementation | `services/payment-soap/server.js` |
| WSDL (types, messages, portType, binding, service) | `services/payment-soap/payment.wsdl` |
| SOAP header authentication (`AuthHeader`) | WSDL binding + `authenticate()` in the payment server |
| SOAP Faults | `soapFault()` in the payment server; mapped to HTTP in `features/payments/routes.js` |
| SOAP client (WSDL to generated methods) | `features/payments/paymentClient.js` |
| REST client (service-to-service) | `features/delivery/deliveryClient.js`, `features/discovery/restClient.js` |
| Webhooks with HMAC signatures | `services/delivery/webhooks.js` (sender), `features/tracking/routes.js` (receiver) |
| Service discovery (register, heartbeat, lookup, TTL, load balancing) | `services/registry/server.js`, `shared/registryClient.js`, `features/discovery/discovery.js` |
| Service composition and compensation (pay, then book delivery; refund if booking fails) | `POST /api/orders/:id/payment` in `features/payments/routes.js` |
| REST service description | `features/inspector/openapi.json`, rendered by `frontend/api-docs.html` |
| Input validation | `shared/validate.js` (server), `paymentRules.js` (SOAP side) |
| Request/response capture | `features/inspector/log.js`, `frontend/inspector.html` |

## Acknowledgements

Open-source libraries used (see `package.json`):

- [Express](https://expressjs.com/) - HTTP server and routing (MIT)
- [node-soap](https://github.com/vpulim/node-soap) - SOAP server and client, WSDL parsing (MIT)
- [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken) - JWT authentication tokens (MIT)

Restaurant names, menus, riders and the payment gateway are fictional and created for this project. Area coordinates are approximate public map locations.
