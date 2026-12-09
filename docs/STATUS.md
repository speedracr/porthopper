# Port Hopper: Project Status

## Current state

Steps 1–6 provide persistent customer, catalog and voyage management, historical sessions, measured usage snapshots, and mock usage submission with safe retries and conservative unknown-outcome handling.

Step 7A provides a local Admin connectivity check and sanitized trace. The user confirmed staging connectivity after the OAuth request changed to URL-encoded form data. Usage submission remains mock, even when the connectivity check is live.

Latest increment: **Step 7M.1 — local MCP proof of concept**. The official SDK serves three read-only stdio tools for listing customers, getting a customer by ID, and listing recent voyages with submission status. The server opens the existing SQLite database read-only and requires explicit opt-in for authorized fictional data. It exposes minimal fields and does not start the API, use Instellix credentials, or make network requests. Client configuration and verification are in the README.

## Verification

MCP tests cover startup opt-in, stdio tool discovery, persisted records, filtering, and input errors using a temporary SQLite database. Workspace type checks and the existing API tests passed.

## Latest: staging customer creation

Unmapped Admin customers can provision a fictional B2C billing customer on the approved staging origin. A separate write flag and database-specific namespace are required. The server persists the original invoice request and stable identifier before creation. On retry it checks the exact identifier and verifies the invoice address identifier before accepting an existing remote record. The local mapping is never overwritten. Mock usage and MCP are unchanged.

21 API tests passed, including a simulated upstream commit followed by a connection drop and successful reconciliation without a second create. Workspace type checks and the Admin build passed. No live write or portal check was performed by the agent. Verify staging write scope and response compatibility using the README procedure.

Next: verify one fictional customer in staging, then allow selecting one existing contract for that mapped customer. Customer updates, general linking, and live usage remain separate increments.
