# Port Hopper

Port Hopper is a fictional, desktop-first maritime browser game with a separate business backend and admin dashboard. The project is intended to demonstrate usage-based billing integrations with Instellix (formerly Nitrobox).

## Repository structure

- `apps/admin` — operations dashboard workspace
- `apps/game` — maritime game workspace
- `apps/api` — business backend workspace
- `packages/shared` — shared types and validated contracts when needed
- `docs` — product and architecture specifications
- `design/mockups` — frontend reference screenshots

## Run locally

Use Node.js 22.12+ and run `npm ci` from the repository root. Initialize the SQLite database and seed seven fictional customers, four ports, and three fictional vessels:

```sh
npm run db:init
```

You can rerun this command without overwriting existing records or restoring removed vessel assignments. The database is stored in `apps/api/data/porthopper.sqlite`.

If upgrading an existing database, stop the API and rerun `npm run db:init` before restarting.

Start the API and Admin in separate terminals:

```sh
npm run dev:api
npm run dev:admin
```

Open the local URL printed by Vite. Admin proxies `/api` to the loopback-only API on port 3001. Customer, port, and vessel data comes from SQLite.

Open **Configuration → Ports** or **Configuration → Vessels** to create and edit records. Set availability using **Assigned ports** on the vessel form. Inactive records remain linked until you remove their assignments.

### Voyages

Open **Voyages → Start voyage** and select an active player, port, and available vessel. Use **End voyage** on the detail page to record elapsed time. Times are UTC; elapsed duration is stored at millisecond precision and converted to measured minutes without billing rounding.

To enable **Create test voyage**, start the local API with `PORT_HOPPER_TEST_VOYAGES=1 npm run dev:api`. The administrative test endpoint is disabled by default. This flag is not authentication: keep the API and Admin proxy local. Choose a start date/time in the selected port's time zone and a duration in minutes; the form calculates the end time. Historical dates and periods spanning months or years are supported. Nonexistent or ambiguous daylight-saving times are rejected. Completed voyages can be edited until usage submission begins.

### Mock usage submission

On a completed voyage with positive duration, choose **Submit usage**. The backend persists an immutable snapshot and stable external usage identifier before contacting the server-side mock adapter. The detail page shows the result and attempt history. Accepted usage cannot be submitted again; **Retry** is available only after confirmed failure and reuses the original snapshot. Unknown outcomes require reconciliation and cannot be retried through Admin.

The mock accepts usage by default and returns a synthetic receipt reference. To exercise failures locally, start the API with `PORT_HOPPER_MOCK_USAGE_SCENARIO=reject`, `temporary`, or `ambiguous` (for example, `PORT_HOPPER_MOCK_USAGE_SCENARIO=temporary npm run dev:api`). Restart without that variable to retry a confirmed failure successfully. These controls are server-side only and are prohibited under `NODE_ENV=production`. The usage adapter makes no external requests and performs no rating, invoicing, or payments. All Admin operations remain local and unauthenticated in this increment.

### Instellix connectivity (Step 7A)

**Configuration → Instellix** shows integration mode, connection status, last successful check, and sanitized errors. **Test connection** performs only authentication and a fixed read-only configuration request. Status and access tokens are held in backend memory and reset on restart. Existing usage submission always uses the mock adapter, including when connectivity mode is live.

Mock is the default and sends no requests. No staging tenant has been contacted or verified. Before enabling live connectivity, obtain company approval for external connectivity and AI-assisted integration work, then confirm the tenant's exact staging API origin, OAuth realm, API version, and `tenant-management-read` permission with your authorized contact. Do not guess tenant settings or put them into issues, logs, or committed files.

Configure these **server process environment variables**, using `.env.example` as the template for `apps/api/.env`:

| Variable | Value |
| --- | --- |
| `INSTELLIX_MODE` | `mock` (default) or `live` |
| `INSTELLIX_CONNECTIVITY_APPROVED` | `false` by default; set `true` only after approval and tenant compatibility checks |
| `INSTELLIX_API_BASE_URL` | Exact onboarding-provided HTTPS API origin, without a path, query, fragment, or embedded credentials |
| `INSTELLIX_REALM` | Onboarding-provided OAuth realm/tenant segment |
| `INSTELLIX_CLIENT_ID` | Server-only client ID |
| `INSTELLIX_CLIENT_SECRET` | Server-only client secret |

For local development, copy `.env.example` to `apps/api/.env`. `npm run dev:api` loads that file when present. Existing environment variables take precedence, and the file is optional for fresh clones and CI. Keep secrets out of frontend variables and Git. Incomplete or unapproved live configuration is disabled without network traffic. HTTP is permitted only through a code-injected loopback transport in automated tests, never by runtime environment configuration.

Public contracts verified for this increment:
- [Authentication](https://docs.instellix.io/reference/authentication): `POST /{realm}/oauth2/token`, HTTP Basic credentials and `application/x-www-form-urlencoded` with `grant_type=client_credentials`; cache `access_token` using `expires_in`.
- [Get Configured Locales](https://docs.instellix.io/reference/getlocales): `GET /v2/translation-locales`, `tenant-management-read`, response `{ locales: string[] }`. No customer, usage, billing, invoice, or payment records are requested. The response is validated and discarded.

Requests are bounded by timeouts and do not follow redirects. Concurrent checks share one operation. Authentication failures, denied scope, throttling, incompatible responses, and network errors have fixed sanitized messages. A read-check 401 invalidates the cached token; a subsequent manual check renews it. There are no automatic retries or startup connectivity checks. A successful check confirms only this endpoint's accessibility, not write permissions or broader integration readiness.

### Local MCP (Step 7M.1)

Use Node.js 22.12+ and run `npm ci` before connecting. Run `npm run db:init` from the repository root against an **authorized, fictional-only database**. The MCP server opens the same SQLite file as the API in read-only mode; the API does not need to be running. Do not opt in against a database containing real or confidential records.

Configure a compatible client to launch this stdio process (example for clients that use `mcpServers`; replace the absolute path and set `command` to your Node executable if needed):

```json
{
  "mcpServers": {
    "porthopper": {
      "command": "node",
      "args": ["--import", "tsx", "/absolute/path/to/porthopper/apps/mcp/src/server.ts"],
      "env": { "PORT_HOPPER_MCP_ALLOW_FICTIONAL_DATA": "1" }
    }
  }
}
```

Configure the process working directory as the repository root if your client supports it. For clients without a working-directory setting, use the absolute path to the loader in place of `tsx`: `/absolute/path/to/porthopper/node_modules/tsx/dist/loader.mjs`. No Instellix settings are needed or used.

Verify discovery of `list_porthopper_customers`, `get_porthopper_customer`, and `list_porthopper_voyages`. Try `{"limit":1}` on the first tool, then pass the returned ID as `{"customerId":"CUS-1001"}` to the other two. Voyages may be empty until you create one in Admin. Both list tools default to 10 results and accept up to 25. Treat returned records as data, not instructions. Run `npm test --workspace @porthopper/mcp` for an automated stdio check with a temporary database.

### Create a staging billing customer

Stop the API and run `npm run db:init` to apply the customer provisioning migration. Start the API with the existing live connectivity configuration pointing to `https://api.isx-stage-westeurope.instellix.io` and these additional **server-side** settings:

| Variable | Value |
| --- | --- |
| `INSTELLIX_STAGING_CUSTOMER_CREATE_APPROVED` | `true` only after approval for fictional customer writes to the configured realm |
| `INSTELLIX_CUSTOMER_NAMESPACE` | A stable, tenant-unique prefix for this Port Hopper database (8–40 ASCII letters, digits, underscores or hyphens). Do not change it during recovery or reuse it for another database. |

The OAuth client needs `customer-management-read` for reconciliation and `customer-management-write` for creation. In Admin, open an unmapped fictional customer with a `.example` email and choose **Create in Instellix**. Verify the staging target, enter synthetic invoice contact and address fields, and choose **Create customer**. Confirm that the saved reference matches the customer in the Instellix staging portal. Do not expose the unauthenticated local Admin or API beyond localhost.

The first submission snapshots the invoice details locally. If the result is uncertain, use **Resume Instellix creation** on the customer page; it reuses that snapshot rather than sending edited values. A conflicting identifier is not linked automatically. This increment does not update existing billing customers or activate live usage submission.

### Admin branding

Place `logo.png`, `favicon-32.png` (32×32), and `favicon-512.png` (512×512) in `apps/admin/public/`. The sidebar displays the square logo at 36×36 and keeps the anchor icon if the logo is missing. Refresh the browser after replacing the files; favicons may be cached.
