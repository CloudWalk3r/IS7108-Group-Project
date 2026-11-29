# QuickBite - Project Plan

IS 7108 Web Service Technology - Group Project

## 1. Problem and objectives

**Problem.** Small and medium restaurants in Colombo depend on phone orders: customers cannot see menus or prices up front, payment is cash-on-delivery, and nobody knows where the order is. Online ordering needs several independent systems to cooperate: the restaurant catalogue, a bank's payment gateway and a delivery fleet.

**Objectives.**

1. Build a working food ordering website where customers browse restaurants, order, pay by card and track delivery.
2. Integrate the website with independent web services, as a real business would integrate with a bank and a courier:
   - a **SOAP** payment gateway described by a **WSDL** (banks commonly expose SOAP),
   - a **RESTful** delivery service exchanging **JSON**,
   - a **service registry** so services are found by name (**service discovery**) instead of hard-coded addresses.
3. Make every request/response visible during the demo (Service Inspector page).

**Target users.**

| User | Main functions |
|---|---|
| Customer | Register/log in, edit profile, browse and search restaurants, build a cart, get a delivery quote, apply a promo code, place an order, pay by card, track the rider, get notifications, cancel and get a refund, view order history, review restaurants |
| Rider | See assigned deliveries and mark them picked up, on the way and delivered |
| Admin (restaurant staff) | Manage restaurants, menu items and promo codes, view all orders and payments, cancel orders, download sales reports, reconcile payments with the bank |

**Inputs and outputs.**

- Inputs: account details, search terms, cart items, delivery area and address, card details, admin catalogue edits.
- Outputs: restaurant and menu listings, delivery fee and ETA, order confirmation, payment result (approved, declined or fault), live tracking, refunds.

## 2. Architecture

```mermaid
flowchart TB
  subgraph Client
    B[Browser - HTML/CSS/JS<br/>fetch + JSON]
  end
  subgraph QuickBite
    A[QuickBite REST API :3000<br/>Express - JWT auth - validation]
    DB[(JSON data store)]
  end
  subgraph "External services (simulated)"
    P[Payment Gateway :4100<br/>SOAP 1.1 + WSDL]
    D[Delivery Service :4200<br/>REST + JSON]
  end
  R[Service Registry :4000<br/>register - heartbeat - lookup]

  B -- "HTTP GET/POST/PUT/PATCH/DELETE (JSON)" --> A
  A --- DB
  A -- "SOAP envelopes (XML)" --> P
  A -- "HTTP + JSON" --> D
  A -. "lookup by name" .-> R
  P -. "register + heartbeat" .-> R
  D -. "register + heartbeat" .-> R
```

### Main flow: placing and paying for an order

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as QuickBite API
  participant R as Registry
  participant D as Delivery (REST)
  participant P as Payment (SOAP)

  B->>A: POST /api/orders (JSON)
  A->>R: GET /registry/lookup/delivery-service
  A->>D: POST /api/v1/quotes (JSON)
  D-->>A: fee, ETA, distance
  A-->>B: 201 Created, order PENDING_PAYMENT

  B->>A: POST /api/orders/:id/payment (card JSON)
  A->>R: GET /registry/lookup/payment-service
  A->>P: GET ?wsdl, then SOAP ProcessPayment (XML + AuthHeader)
  alt APPROVED
    P-->>A: ProcessPaymentResponse status=APPROVED
    A->>D: POST /api/v1/deliveries (book rider)
    D-->>A: 201 delivery + rider
    A-->>B: 200 order CONFIRMED
  else DECLINED
    P-->>A: ProcessPaymentResponse status=DECLINED
    A-->>B: 402 Payment Required
  else invalid card / expired
    P-->>A: SOAP Fault (INVALID_CARD / CARD_EXPIRED)
    A-->>B: 400 with fault code
  end
  Note over A,P: If booking the rider fails after payment,<br/>the API calls SOAP RefundPayment (compensation).
```

### Technology choices and why

| Decision | Choice | Reason |
|---|---|---|
| Language | JavaScript (Node.js) everywhere | One language for browser and servers, so every member can read all of the code |
| REST framework | Express 5 | Minimal and explicit; routes map one-to-one to HTTP methods and URLs, easy to show in the demo |
| SOAP | node-soap with a **hand-written WSDL** | Writing the WSDL ourselves shows we understand types, messages, portType, binding and service, instead of having them generated |
| Data format | JSON for REST, XML for SOAP | Shows both formats and when each is used |
| Discovery | Own small registry with heartbeats and TTL | Shows the concept clearly (similar idea to Eureka or Consul) without heavy infrastructure |
| Frontend | Plain HTML/CSS/JS, no framework | The `fetch()` request code is visible, not hidden by a framework |
| Storage | JSON files | No DB server to install for the demo; the focus stays on the web services |
| Auth | JWT bearer tokens, scrypt password hashes | Standard stateless REST authentication |

### Data model (main entities)

- **User**: id, name, email, phone, role (`customer`, `rider` or `admin`), passwordHash
- **Restaurant**: id, name, cuisine, description, address, phone, location {lat, lng}, openingHours, rating
- **MenuItem**: id, restaurantId, name, category, price, description, vegetarian, available
- **Order**: id, userId, restaurant, items[], subtotal, promoCode, discount, deliveryFee, total, zone, address, status, payment {transactionId, status, maskedCard}, delivery {id, rider, progress}, history[]
- **Promotion**: id, code, type `PERCENT` or `FLAT`, value, minSubtotal, maxDiscount, usageLimit, usedCount, expiresAt, active
- **Review**: id, restaurantId, userId, orderId, rating 1-5, comment
- **Notification**: id, userId, orderId, status, message, read
- **Transaction** (payment service): id, orderId, amount, status `APPROVED`, `DECLINED` or `REFUNDED`, maskedCardNumber
- **Delivery** (delivery service): id, orderId, pickup, dropoff, distanceKm, fee, rider, status `ASSIGNED`, `PICKED_UP`, `ON_THE_WAY`, `DELIVERED` or `CANCELLED`

Order status lifecycle: `PENDING_PAYMENT` → (`PAYMENT_FAILED` → retry) → `CONFIRMED` → `PICKED_UP` → `ON_THE_WAY` → `DELIVERED`; cancellation is possible until pickup, and paid orders are refunded.

## 3. Work allocation (12 members)

The project is a core plus 12 feature modules. Each member owns one module end-to-end: its web-service part, its pages, and that part of the demo. Files, commits, endpoints and the order in which modules are committed are listed in [docs/CONTRIBUTIONS.md](docs/CONTRIBUTIONS.md). Everyone must be able to explain the order/payment flow in Section 2.

| Module | Web service work | Pages |
|---|---|---|
| Core + M1 Accounts (lead) | Feature auto-loader, shared validation/errors/store; registration, login, JWT, profile, roles | login, profile |
| M2 Restaurants | Restaurant REST resource, search, admin CRUD | home, admin restaurants |
| M3 Menu | Menu items as a nested REST resource, PATCH availability | restaurant, admin menu |
| M4 Reviews | Nested reviews resource, pagination, rating aggregation | reviews widget |
| M5 Checkout and promotions | Order placement composed with the delivery quote; promo code rules | checkout, order history, admin promotions |
| M6 Delivery | REST Delivery Service, rider status updates, signed webhooks | rider |
| M7 Tracking and notifications | Tracking by polling plus the webhook receiver; event-driven notifications | tracking, notification bell |
| M8 SOAP gateway | WSDL, SOAP server, AuthHeader, faults, settlement report | SOAP tester |
| M9 Payments | SOAP client, pay/status/refund, compensation | payment, admin orders |
| M10 Service discovery | Registry, heartbeats, lookup, load balancing over two delivery instances | services |
| M11 Reports | Content negotiation (JSON/XML/CSV), reconciliation with SOAP | admin reports |
| M12 Inspector and QA | Request/response capture with masking, OpenAPI, smoke test | inspector, API docs |

## 4. Timeline

| Week | Goals | Done when |
|---|---|---|
| 1 | Agree on topic and architecture; set up the repo; everyone runs the project locally | `npm start` works on every laptop |
| 2 | Each member studies and personalises their area (code walkthrough, small improvements, extra validation) | Each member can explain their files without notes |
| 3 | Integration testing, `npm run smoke` passing, UI polish, write the report and slides | Smoke test green; report draft |
| 4 | Two full demo rehearsals with timing; practise viva questions; freeze the code | Demo under the time limit; everyone can answer the questions in Section 6 |

Ideas for extra features if time allows (each is a good individual contribution):

- SOAP: WS-Security UsernameToken instead of the custom header.
- REST: pagination and sorting on `/api/restaurants`; ETag/conditional GET.
- External public API: weather or currency conversion (acknowledge the source).

## 5. Live demonstration script (maps to guideline Section 6)

Prepare: `npm run reset`, then `npm start`. Open three tabs: website, Service Inspector, and the editor with the code. Keep Postman or `docs/requests.http` ready.

| # | Stage | Who | What to show | Time |
|---|---|---|---|---|
| 1 | Project introduction | M1 | Problem, objectives, users, main functions (Section 1) | 1.5 min |
| 2 | System overview | M1 / M4 | Architecture diagram; Inspector's registry panel showing 3 services UP | 2 min |
| 3 | Web service technology | M2, M3, M4 | Why SOAP for payments (formal contract, banks), REST for delivery/catalogue (lightweight, JSON), registry for discovery | 2 min |
| 4 | Working demonstration | M5 | Browse, search "kottu", add to cart, choose area (live quote), place order, pay with **declined** card, then **invalid** card (SOAP Fault), then a valid card, watch live tracking, verify payment, cancel a second order to get a refund. Admin: add a menu item, mark it sold-out, delete it | 5 min |
| 5 | Code explanation | Each member | Each member shows their module's files (listed in `docs/CONTRIBUTIONS.md`), e.g. `frontend/js/api.js`, `features/menu/routes.js`, `delivery/server.js`, `payment.wsdl` + `payment-soap/server.js` + `paymentClient.js`, the payment route in `features/payments/routes.js`, `registry/server.js` + `discovery.js` | 6 min |
| 6 | Request/response | M2 / M3 | In the Inspector: expand a REST entry (JSON) and the SOAP `ProcessPayment` entry (XML envelope with header, body and response). Send a raw SOAP request with `docs/requests.http`. Stop the payment service and show the registry marking it DOWN and the friendly 503 | 3 min |
| 7 | Questions | All | See Section 6 | - |

## 6. Viva preparation - likely questions

- What is the difference between SOAP and REST? Why did we use each here?
- Walk through the five parts of our WSDL. What does `document/literal` mean? What is `soapAction`?
- What is inside a SOAP envelope? Where is our AuthHeader and why is it in the header and not the body?
- Declined payment vs SOAP Fault: why is one a normal response and the other a fault?
- Why does SOAP 1.1 return faults with HTTP 500? How does our API translate them for the browser (400, 402, 409, 502, 503)?
- Which HTTP methods did we use and why PUT vs PATCH? Why is POST not idempotent?
- What do 201, 204, 401, 403, 404, 409 and 422 mean in our API?
- How does service discovery work in our system? What happens if the payment service stops?
- What is a heartbeat and a TTL? Why cache lookups?
- What is the compensation step after a failed delivery booking?
- How do we stop card numbers leaking? (Masked in storage and logs; CVV never stored.)
- How does JWT authentication work? Where is the token checked?
- What validation happens on the client, the API, and the SOAP service?
- What would change to deploy this for real? (HTTPS, a real database, a real gateway, secrets in environment variables, container per service.)
