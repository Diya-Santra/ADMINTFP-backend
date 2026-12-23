# Admin API

Base URL: `/api`

## Authentication

Protected routes need the header:

```
Authorization: Bearer <token>
```

`<token>` is returned by `POST /api/auth/login`. Customer tokens are rejected with `401`.

## Error format

All errors look like this:

```json
{
  "success": false,
  "error": "VALIDATION_ERROR",
  "message": "Label is required",
  "fields": { "label": "Label is required" }
}
```

`fields` maps a request field name to its error message. It is present on validation
errors (including field-specific 409 errors such as `DUPLICATE_LABEL`) and omitted
when no single field applies.

### Status codes

| Code | Meaning |
| --- | --- |
| 200 | OK |
| 201 | Created |
| 400 | Bad input (`VALIDATION_ERROR`, `INVALID_CURRENT_PASSWORD`) |
| 401 | Missing/invalid token or bad login (`UNAUTHORIZED`, `INVALID_TOKEN`, `INVALID_CREDENTIALS`) |
| 403 | Not allowed (`FORBIDDEN`, `PASSWORD_CHANGE_REQUIRED`) |
| 404 | Route or record not found (`NOT_FOUND`, `PRICE_NOT_FOUND`) |
| 405 | Method not allowed (DELETE on read-only resources) |
| 409 | Conflict with current state (`DUPLICATE_LABEL`, `DUPLICATE_CODE`, `STATE_TAKEN`, `STATUS_IN_USE`, `OVERLAPPING_PRICE`, `PRICE_INACTIVE`, `INVALID_EFFECTIVE_DATE`, `USER_INACTIVE`, `USER_ALREADY_INACTIVE`, `USER_ALREADY_ACTIVE`, `LAST_ADMIN`) |
| 503 | Database unavailable (`DB_UNAVAILABLE`) |

Normal success responses wrap data as `{ "success": true, "data": ... }`. Login,
verify and change-password return their own shapes shown below.

Admin routes (`/api/admin/*`) require an active user whose role id is `5`. A user
with a temporary password gets `403 PASSWORD_CHANGE_REQUIRED` until they change it.

---

## Auth

### `POST /api/auth/login` — no auth header

Body:

| Field | Type | Notes |
| --- | --- | --- |
| email | string | required |
| password | string | required |

Success `200`:

```json
{
  "success": true,
  "token": "<token>",
  "mustChangePassword": false,
  "user": {
    "userId": 12,
    "email": "staff@example.com",
    "roleId": 5,
    "roleName": "Admin",
    "firstName": "Ada",
    "lastName": "Lovelace",
    "mustChangePassword": false
  }
}
```

Errors: `400 VALIDATION_ERROR` with `fields.email` ("Email is required") and/or
`fields.password` ("Password is required"), message "Email and password are required";
`401 INVALID_CREDENTIALS`.

### `GET /api/auth/verify`

Usable while a temporary password must be changed. Success `200`:

```json
{
  "success": true,
  "verified": true,
  "user": {
    "id": 12,
    "email": "staff@example.com",
    "role": "Admin",
    "mustChangePassword": false
  }
}
```

Errors: `401 UNAUTHORIZED`, `401 INVALID_TOKEN`.

### `POST /api/auth/change-password`

Usable while a temporary password must be changed.

Body:

| Field | Type | Notes |
| --- | --- | --- |
| currentPassword | string | required |
| newPassword | string | required, min 8 chars, max 72 bytes, letter + digit, different from current |

Success `200`:

```json
{
  "success": true,
  "data": { "mustChangePassword": false, "message": "Password changed successfully" }
}
```

Errors: `400 VALIDATION_ERROR` with field `currentPassword` or `newPassword`;
`400 INVALID_CURRENT_PASSWORD` with field `currentPassword`; `401 UNAUTHORIZED`,
`401 INVALID_TOKEN`.

---

## Case statuses

Base: `/api/admin/case-statuses` (Admin only, auth required)

Case status shape:

```json
{
  "id": 3,
  "label": "Documents Pending",
  "code": "documents_pending",
  "description": "Waiting for documents",
  "displayOrder": 2,
  "stepNumber": 2,
  "isTerminal": false,
  "isActive": true,
  "caseCount": 14,
  "discontinuedBy": null,
  "discontinuedAt": null,
  "createdBy": "staff@example.com",
  "createdAt": "2026-01-01T10:00:00.000Z",
  "updatedBy": "staff@example.com",
  "updatedAt": "2026-01-02T10:00:00.000Z"
}
```

| Method | URL | Body / Query | Success | Notes |
| --- | --- | --- | --- | --- |
| GET | `/` | `?active=true\|false\|1\|0` (optional; anything else lists all) | 200 `data: [case status]` | |
| POST | `/` | `label` (required), `code` (optional, derived from label), `description` (optional string/null), `displayOrder` (optional int 0–32767/null) | 201 `data: case status` | `code` is lower_snake_case |
| GET | `/:id` | — | 200 `data: case status` | `id` positive int ≤ 2147483647 |
| PATCH | `/:id` | any of `label`, `description`, `displayOrder`; at least one | 200 `data: case status` | `code` and `isActive` cannot be changed here |
| PATCH | `/:id/active` | `{ "isActive": true\|false }` | 200 `data: case status` | Already in that state returns 200 without a new audit row |
| DELETE | `/:id` | — | 405 `METHOD_NOT_ALLOWED` | Use deactivate instead |

Errors: `400 VALIDATION_ERROR` with field `id`, `label`, `code`, `description`,
`displayOrder`, `isActive`, or `body` ("Nothing to update"); `404 NOT_FOUND`;
`409 DUPLICATE_LABEL` (`fields.label`), `409 DUPLICATE_CODE` (`fields.code`),
`409 STATUS_IN_USE` on deactivate.

Status correction is not available yet, pending confirmation.

---

## Task templates

Base: `/api/admin/task-templates` (Admin only, auth required)

Template shape:

```json
{
  "id": 4,
  "code": "verify_docs",
  "label": "Verify Documents",
  "description": "Check uploaded documents",
  "role": "Case Manager",
  "state": { "id": 3, "label": "Documents Pending" },
  "isActive": true,
  "discontinuedBy": null,
  "discontinuedAt": null,
  "createdBy": "staff@example.com",
  "createdAt": "2026-01-01T10:00:00.000Z",
  "updatedBy": "staff@example.com",
  "updatedAt": "2026-01-02T10:00:00.000Z"
}
```

`state` is `null` when no case status is linked.

| Method | URL | Body / Query | Success | Notes |
| --- | --- | --- | --- | --- |
| GET | `/` | `?active=true\|false\|1\|0` (optional) | 200 `data: [template]` | |
| POST | `/` | `label`, `code`, `role` (required); `description`, `stateId` (optional, positive int/null) | 201 `data: template` | `code` letters/digits/underscores |
| GET | `/:id` | — | 200 `data: template` | `id` positive int ≤ 2147483647 |
| PATCH | `/:id` | any of `label`, `description`, `role`, `stateId`; at least one | 200 `data: template` | `code` and `isActive` cannot be changed here |
| PATCH | `/:id/active` | `{ "isActive": true\|false }` | 200 `data: template` | Also updates `triggers_task` on linked states |
| DELETE | `/:id` | — | 405 `METHOD_NOT_ALLOWED` | Use deactivate instead |

Errors: `400 VALIDATION_ERROR` with field `id`, `label`, `code`, `description`,
`role`, `stateId`, `isActive`, or `body`; `404 NOT_FOUND`;
`409 DUPLICATE_LABEL` (`fields.label`), `409 DUPLICATE_CODE` (`fields.code`),
`409 STATE_TAKEN`.

---

## Roles

Base: `/api/admin/roles` (Admin only, auth required)

| Method | URL | Body / Query | Success | Errors |
| --- | --- | --- | --- | --- |
| GET | `/` | — | 200 `data: [{ "id": 5, "name": "Admin" }]` (active roles only) | `401`, `403` |

---

## Pricing

Base: `/api/admin/pricing` (Admin only, auth required)

Pack shape:

```json
{
  "packType": "service",
  "id": 10,
  "name": "Standard",
  "isActive": true,
  "currentPrices": []
}
```

Price shape:

```json
{
  "id": 101,
  "packType": "service",
  "packId": 10,
  "servicePackId": null,
  "currencyId": 1,
  "currencyCode": "USD",
  "price": "199.99",
  "minPrice": "199.99",
  "upfrontPrice": "0",
  "nonNegotiableAmt": "0",
  "applicationCountryId": null,
  "destinationCountryId": null,
  "validFrom": "2026-01-01",
  "validTo": null,
  "isActive": true,
  "createdBy": "staff@example.com",
  "createdAt": "2026-01-01T10:00:00.000Z",
  "updatedBy": null,
  "updatedAt": null
}
```

Money values are strings; dates are `YYYY-MM-DD`.

| Method | URL | Body / Query | Success | Notes |
| --- | --- | --- | --- | --- |
| GET | `/` | `?date=YYYY-MM-DD` (optional, defaults to today) | 200 `data: { servicePacks: [pack], addOnPacks: [pack] }` | Prices valid on that date |
| GET | `/lookup` | `packType` (`service\|addon`), `packId`, `currencyId`, `date` (optional), `applicationCountryId`, `destinationCountryId`, `servicePackId` (all optional) | 200 `data: price` | Most specific match |
| GET | `/:packType/:packId/history` | — | 200 `data: { packType, id, name, isActive, prices: [price] }` | All prices for the pack |
| POST | `/:packType/:packId/prices` | `currencyId`, `price` (required); `minPrice`, `upfrontPrice`, `nonNegotiableAmt`, `validFrom`, `validTo`, `applicationCountryId`, `destinationCountryId`, `servicePackId` (optional) | 201 `data: price` | `servicePackId` only for `addon`; defaults: `minPrice`=price, `upfrontPrice`="0", `nonNegotiableAmt`="0" |
| POST | `/:packType/:packId/prices/:priceId/change` | `price` (required); `minPrice`, `upfrontPrice`, `nonNegotiableAmt`, `validFrom` (optional) | 200 `data: { closed: price, created: price }` | Only those fields allowed; closes old price the day before new start |
| DELETE | `/:packType/:packId/prices/:priceId` | — | 405 `METHOD_NOT_ALLOWED` | Use price change to keep history |

Errors: `400 VALIDATION_ERROR` with field `packType`, `packId`, `priceId`, `currencyId`,
`price`, `minPrice`, `upfrontPrice`, `nonNegotiableAmt`, `validFrom`, `validTo`,
`applicationCountryId`, `destinationCountryId`, `servicePackId`, `date`, or the
unknown field name on price change; `404 NOT_FOUND` (pack/price) or
`404 PRICE_NOT_FOUND` (lookup); `409 OVERLAPPING_PRICE`, `409 PRICE_INACTIVE`,
`409 INVALID_EFFECTIVE_DATE`.

`packId` and other non-price ids are capped at 2147483647; `priceId` is bigint and
capped at `Number.MAX_SAFE_INTEGER`.

---

## Users

Base: `/api/admin/users` (Admin only, auth required)

| Method | URL | Body / Query | Success | Notes |
| --- | --- | --- | --- | --- |
| GET | `/needs-reassigning` | `?userId=<positive int>` (optional) | 200 `data: { counts: { cases, tasks }, cases: [...], tasks: [...] }` | Open work assigned to deactivated users |
| POST | `/:id/reset-password` | `{ "reason": "optional text" }` | 200 `data: { userId, email, name, temporaryPassword, mustChangePassword: true, message }` | `Cache-Control: no-store`; password shown once |
| PATCH | `/:id/deactivate` | `{ "reason": "optional text" }` | 200 `data: { userId, email, name, role, isActive: false, deactivatedAt, deactivatedBy, needsReassigning: { counts, cases, tasks } }` | Blocks login; cannot deactivate last active Admin |
| PATCH | `/:id/reactivate` | `{ "reason": "optional text" }` (body optional) | 200 `data: { userId, email, name, role, isActive: true, reactivatedBy, message }` | |

Needs-reassigning item shapes:

```json
{
  "counts": { "cases": 1, "tasks": 2 },
  "cases": [
    {
      "caseId": 50,
      "statusId": 3,
      "statusLabel": "Documents Pending",
      "assignedAs": "csr",
      "assignedTo": { "userId": 12, "name": "Ada Lovelace", "email": "staff@example.com", "deactivatedAt": "2026-01-02T10:00:00.000Z" },
      "needsReassigning": true
    }
  ],
  "tasks": [
    {
      "taskId": 70,
      "caseId": 50,
      "applicationId": null,
      "status": "open",
      "description": "Call customer",
      "dueBy": "2026-01-10",
      "assignedTo": { "userId": 12, "name": "Ada Lovelace", "email": "staff@example.com", "deactivatedAt": "2026-01-02T10:00:00.000Z" },
      "needsReassigning": true
    }
  ]
}
```

Errors: `400 VALIDATION_ERROR` with field `id`, `userId`, or `reason`; `404 NOT_FOUND`;
`409 USER_INACTIVE`, `409 USER_ALREADY_INACTIVE`, `409 USER_ALREADY_ACTIVE`,
`409 LAST_ADMIN`.

---

## Audit logs

Base: `/api/admin/audit-logs` (Admin only, auth required, read only)

### `GET /api/admin/audit-logs`

Query parameters (all optional, combined with AND; blank means no filter; repeated or
non-string value is a 400 for that field):

| Param | Rule |
| --- | --- |
| tableName | exact match |
| recordId | positive integer, digits only, ≤ `Number.MAX_SAFE_INTEGER` |
| actionType | exact match |
| performedBy | case-insensitive contains (`\`, `%`, `_` escaped) |
| from | real date `YYYY-MM-DD`, inclusive start |
| to | real date `YYYY-MM-DD`, inclusive whole day; `from` > `to` is 400 on `from` |
| page | positive integer, default 1, capped at 1000000 |
| limit | positive integer, default 50, max 200 |

Only `GET /` exists. Other methods fall through to the normal `404`. `DELETE` is not
defined and returns `404`.

Success `200`:

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": 226,
        "timestamp": "2026-01-02T10:00:00.000Z",
        "performedBy": "staff@example.com",
        "tableName": "case_status",
        "recordId": 3,
        "actionType": "UPDATE",
        "fieldChanged": "label",
        "oldValue": "Old Label",
        "newValue": "New Label",
        "oldState": null,
        "newState": null,
        "reason": null,
        "caseId": null,
        "applicationId": null,
        "taskId": null,
        "ipAddress": "127.0.0.1"
      }
    ],
    "page": 1,
    "limit": 50,
    "total": 226
  }
}
```

Rows whose `fieldChanged` is `password_hash`, `info_form_link` or `upload_link` return
`"[hidden]"` instead of non-null `oldValue`/`newValue` because they may hold secrets
or live customer links.

Errors: `400 VALIDATION_ERROR` with field equal to the bad query parameter; `401`,
`403`.
