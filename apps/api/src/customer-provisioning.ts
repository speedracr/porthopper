import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Hono } from "hono";
import type { createIntegration } from "./integration.ts";

const fields = ["firstname", "lastname", "street", "streetNo", "city", "zip"] as const;
const path = "/api/admin/customers/:id/instellix";
type Player = { email: string; billingCountry: string; instellixCustomerReference: string | null };
type Pending = { target: string; ident: string; payload: string };

export function registerCustomerProvisioning(app: Hono, db: DatabaseSync, integration: ReturnType<typeof createIntegration>) {
  const config = integration.customerCreation;
  const player = db.prepare("SELECT email, billingCountry, instellixCustomerReference FROM customers WHERE id = ?");
  const pending = db.prepare("SELECT target, ident, payload FROM customer_provisioning WHERE customerId = ?");
  const claim = db.prepare("INSERT INTO customer_provisioning VALUES (?, ?, ?, ?) ON CONFLICT(customerId) DO NOTHING");
  const link = db.prepare(`UPDATE customers SET instellixCustomerReference = ? WHERE id = ?
    AND instellixCustomerReference IS NULL AND NOT EXISTS (SELECT 1 FROM customers WHERE instellixCustomerReference = ?)`);
  const active = new Set<string>();

  app.get(path, (c) => c.json({ target: config?.target ?? null, pending: Boolean(pending.get(c.req.param("id"))) }));
  app.post(path, async (c) => {
    if (!config) return c.json({ error: "Staging customer creation is disabled." }, 403);
    if (c.req.header("content-type")?.split(";")[0] !== "application/json") return c.json({ error: "Expected JSON." }, 415);
    const id = c.req.param("id");
    const body: unknown = await c.req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return c.json({ error: "Invalid request." }, 400);
    const current = player.get(id) as Player | undefined;
    if (!current) return c.json({ error: "Customer not found." }, 404);
    if (current.instellixCustomerReference) return c.json({ ident: current.instellixCustomerReference });
    if (active.has(id)) return c.json({ error: "Customer creation is already in progress." }, 409);
    active.add(id);
    try {
      const ident = `${config.namespace}-${id}`;
      let attempt = pending.get(id) as Pending | undefined;
      if (!attempt) {
        if (!/^[^@]+@[^@]+\.example$/i.test(current.email)) return c.json({ error: "Use a fictional .example email address." }, 422);
        const address: Record<string, string> = {};
        for (const field of fields) {
          const value = (body as Record<string, unknown>)[field];
          if (typeof value !== "string" || !value.trim() || value.trim().length > 100) {
            return c.json({ error: "Enter complete billing name and address details (up to 100 characters per field)." }, 422);
          }
          address[field] = value.trim();
        }
        const payload = JSON.stringify({ ident, customerType: "B2C", addresses: [{ ...address,
          addressIdent: randomUUID(), addressType: "INVOICE", email: current.email, country: current.billingCountry,
        }] });
        claim.run(id, config.target, ident, payload);
        attempt = pending.get(id) as Pending;
      }
      if (attempt.target !== config.target || attempt.ident !== ident) return c.json({ error: "The pending request belongs to a different target or namespace." }, 409);
      const payload = JSON.parse(attempt.payload) as { addresses: { addressIdent: string }[] };
      const found = await integration.findProvisionedCustomer(ident);
      if (found.status === 200) {
        const data = found.data as { ident?: unknown; addresses?: { addressIdent?: unknown }[] } | null;
        if (data?.ident !== ident || !Array.isArray(data.addresses) || !data.addresses.some((a) => a?.addressIdent === payload.addresses[0].addressIdent)) {
          return c.json({ error: "That identifier already exists but does not match this creation request." }, 409);
        }
      } else if (found.status === 404) {
        const created = await integration.createBillingCustomer(payload);
        if (created.status !== 201) return c.json({ error: `Instellix create failed (HTTP ${created.status}). Verify staging access and customer-management-write.` }, 502);
        if ((created.data as { ident?: unknown } | null)?.ident !== ident) return c.json({ error: "Instellix returned an unexpected identifier. Retry to check the original request." }, 502);
      } else {
        return c.json({ error: `Instellix lookup failed (HTTP ${found.status}). Verify customer-management-read.` }, 502);
      }
      if (!link.run(ident, id, ident).changes && (player.get(id) as Player).instellixCustomerReference !== ident) {
        return c.json({ error: "The local customer mapping conflicts with an existing link." }, 409);
      }
      return c.json({ ident });
    } catch {
      return c.json({ error: "Instellix request could not be completed. Retry to check the original request." }, 502);
    } finally { active.delete(id); }
  });
}
