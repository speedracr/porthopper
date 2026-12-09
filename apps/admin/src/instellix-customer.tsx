import { useEffect, useState, type FormEvent } from "react";
import { useRevalidator } from "react-router";
import type { Customer } from "../../../packages/shared/customers";
import { countryName } from "../../../packages/shared/countries";

const fields = [
  ["firstname", "Given name"], ["lastname", "Family name"], ["street", "Street"],
  ["streetNo", "Street number"], ["city", "City"], ["zip", "Postal code"],
] as const;

export function InstellixCustomer({ customer }: { customer: Customer }) {
  const path = `/api/admin/customers/${encodeURIComponent(customer.id)}/instellix`;
  const [settings, setSettings] = useState<{ target: string | null; pending: boolean }>();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { revalidate } = useRevalidator();
  useEffect(() => {
    const controller = new AbortController();
    void fetch(path, { signal: controller.signal }).then(async (response) => {
      if (response.ok) setSettings(await response.json());
      else setError("Unable to load Instellix settings.");
    }).catch(() => { if (!controller.signal.aborted) setError("Unable to load Instellix settings."); });
    return () => controller.abort();
  }, [path]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const body = JSON.stringify(Object.fromEntries(new FormData(event.currentTarget)));
    setSaving(true);
    setError("");
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body });
      if (response.ok) await revalidate();
      else setError((await response.json()).error ?? "Unable to create customer in Instellix.");
    } catch { setError("Unable to create customer in Instellix. Retry to check the original request."); }
    finally { setSaving(false); }
  }

  if (!settings?.target) return error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null;
  return <section className="mt-6" aria-label="Instellix customer">
    {!open ? <button className="admin-action" type="button" onClick={() => setOpen(true)}>
      {settings.pending ? "Resume Instellix creation" : "Create in Instellix"}
    </button> : <form className="table-panel max-w-2xl space-y-4 p-5" onSubmit={submit}>
      <h2>{settings.pending ? "Resume Instellix creation" : "Create in Instellix"}</h2>
      <dl className="text-sm">
        <dt>Target environment</dt><dd className="break-all">Staging · {settings.target}</dd>
        {!settings.pending && <><dt className="mt-2">Billing contact</dt><dd>{customer.email} · {countryName(customer.billingCountry)}</dd></>}
      </dl>
      {!settings.pending && <fieldset className="grid gap-3 sm:grid-cols-2" disabled={saving}>
        {fields.map(([name, label]) => <label key={name} className="space-y-1 text-sm font-medium">
          <span>{label}</span><input name={name} required maxLength={100} className="w-full rounded-md border px-3 py-2" />
        </label>)}
      </fieldset>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="admin-action" disabled={saving} onClick={() => setOpen(false)}>Cancel</button>
        <button type="submit" className="admin-action admin-action-primary" disabled={saving}>{saving ? "Saving…" : settings.pending ? "Resume" : "Create customer"}</button>
      </div>
    </form>}
  </section>;
}
