"use client";

import { inspectionLabels } from "@/lib/lead-options";

import { useState, useRef } from "react";
import { events } from "@/lib/analytics";
import { CONTACT_EMAIL } from "@/lib/constants";

interface FormData {
  company: string;
  contact: string;
  email: string;
  region: string;
  inspectionType: string;
  scope: string;
  timeframe: string;
  message: string;
  /** Honeypot – dold för besökare, fylls bara i av bottar. */
  website: string;
}

const initialForm: FormData = {
  company: "",
  contact: "",
  email: "",
  region: "",
  inspectionType: "",
  scope: "",
  timeframe: "",
  message: "",
  website: "",
};

const timeframeLabels: Record<string, string> = {
  akut: "Akut (inom dagar)",
  "1-4veckor": "1–4 veckor",
  "1-3manader": "1–3 månader",
  planering: "Under planering",
  upphandling: "Inför upphandling",
};

/** Ifyllda fält med svenska etiketter, i visningsordning. */
function leadRows(form: FormData): [string, string][] {
  const rows: [string, string][] = [
    ["Företag", form.company],
    ["Kontaktperson", form.contact],
    ["E-post", form.email],
    ["Region / nätområde", form.region],
    ["Typ av inspektion", inspectionLabels[form.inspectionType] || form.inspectionType],
    ["Omfattning", form.scope],
    ["Önskad tidsram", timeframeLabels[form.timeframe] || form.timeframe],
    ["Meddelande", form.message],
  ];
  return rows.filter(([, value]) => value.trim() !== "");
}

/**
 * Reservväg 1: om serverns utskick fallerar skickas förfrågan direkt från
 * webbläsaren till FormSubmit. Webbläsaren skickar själv Origin/Referer,
 * vilket är det FormSubmit är byggt för, och går inte via Vercels IP-adresser.
 */
async function sendViaBrowser(form: FormData): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const inspection =
      inspectionLabels[form.inspectionType] || form.inspectionType || "Ej angiven";
    const res = await fetch(
      `https://formsubmit.co/ajax/${encodeURIComponent(CONTACT_EMAIL)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          _subject: `Ny förfrågan: ${form.company} — ${inspection}`,
          _replyto: form.email,
          _captcha: "false",
          _template: "table",
          ...Object.fromEntries(leadRows(form)),
        }),
        signal: controller.signal,
      }
    );
    const data = (await res.json().catch(() => null)) as { success?: unknown } | null;
    return res.ok && String(data?.success) === "true";
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Reservväg 2: om allt annat fallerar ska besökaren inte förlora sin text.
 * Bygger en mailto-länk med allt ifyllt innehåll.
 */
function buildMailtoHref(form: FormData): string {
  const body = leadRows(form)
    .map(([label, value]) => `${label}: ${value}`)
    .join("\n");

  const subject = `Förfrågan${form.company ? `: ${form.company}` : ""}`;

  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;
}

const inputClass =
  "mt-1.5 block min-h-[44px] w-full border border-slate-200 bg-white px-4 py-3 text-sm text-surface-900 transition-colors placeholder:text-surface-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";

export default function LeadForm({ initialInspection = "" }: { initialInspection?: string }) {
  const [form, setForm] = useState<FormData>({ ...initialForm, inspectionType: initialInspection });
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  // Detaljfälten är valfria och dolda som standard för ett kortare formulär.
  // Öppna direkt om besökaren kom från en tjänstesida med förvald tjänst.
  const [showDetails, setShowDetails] = useState(Boolean(initialInspection));
  const hasTrackedStart = useRef(false);

  function handleChange(
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) {
    if (!hasTrackedStart.current && e.target.name !== "website") {
      events.formStart();
      hasTrackedStart.current = true;
    }
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("submitting");
    setErrorMsg("");

    try {
      let res: Response | null = null;
      let data: { success?: boolean; error?: string } | null = null;
      try {
        res = await fetch("/api/lead", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        data = await res.json().catch(() => null);
      } catch {
        // Nätverksfel mot vår egen server – reservvägen nedan tar över.
      }

      if (!res?.ok || data?.success !== true) {
        // 4xx = fel i formuläret – visa felet. Annars har servern inte fått
        // iväg mejlet, så prova att skicka direkt från webbläsaren.
        const isInputError = !!res && res.status >= 400 && res.status < 500;
        if (isInputError || !(await sendViaBrowser(form))) {
          throw new Error(
            data?.error || "Något gick fel. Försök igen eller kontakta oss direkt."
          );
        }
      }

      if (!form.website) events.formSubmit();
      setStatus("success");
      setForm({ ...initialForm, inspectionType: initialInspection });
      hasTrackedStart.current = false;
    } catch (err) {
      setStatus("error");
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Något gick fel. Försök igen."
      );
    }
  }

  if (status === "success") {
    return (
      <div role="status" tabIndex={-1} ref={(node) => node?.focus()} className="border border-brand-200 bg-brand-50 p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center border border-brand-200 bg-white">
          <svg className="h-7 w-7 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h3 className="mt-5 text-lg font-semibold text-surface-900">
          Tack för er förfrågan
        </h3>
        <p className="mt-2 text-sm text-surface-600">
          Vi har tagit emot ert meddelande och återkommer så snart vi kan.
        </p>
        <div className="mt-6 border border-slate-200 bg-white p-5 text-left text-sm">
          <p className="font-medium text-surface-900">Nästa steg:</p>
          <ul className="mt-3 space-y-2 text-surface-500">
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1 w-1 flex-shrink-0 bg-brand-500" />
              Vi granskar er förfrågan och eventuella GIS-underlag
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1 w-1 flex-shrink-0 bg-brand-500" />
              Vi kontaktar er för en genomgång av behov och omfattning
            </li>
            <li className="flex items-start gap-2">
              <span className="mt-1.5 h-1 w-1 flex-shrink-0 bg-brand-500" />
              Ni får en offert anpassad efter ert specifika uppdrag
            </li>
          </ul>
        </div>
        <button
          type="button"
          className="btn-secondary mt-6"
          onClick={() => setStatus("idle")}
        >
          Skicka en ny förfrågan
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" aria-busy={status === "submitting"}>
      {status === "error" && (
        <div className="border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">
          <p>{errorMsg}</p>
          <p className="mt-2">
            Du kan också{" "}
            <a href={buildMailtoHref(form)} className="font-medium underline">
              skicka förfrågan som e-post
            </a>{" "}
            – dina uppgifter följer med i mejlet.
          </p>
        </div>
      )}

      {/* Honeypot: dold för besökare och skärmläsare, synlig för bottar. */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="website">Lämna detta fält tomt</label>
        <input
          type="text"
          id="website"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={form.website}
          onChange={handleChange}
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="company" className="block text-sm font-medium text-surface-700">
            Företag <span className="text-red-500">*</span>
          </label>
          <input type="text" id="company" name="company" autoComplete="organization" maxLength={200} required value={form.company} onChange={handleChange} className={inputClass} placeholder="Företagsnamn" />
        </div>
        <div>
          <label htmlFor="contact" className="block text-sm font-medium text-surface-700">
            Namn <span className="text-red-500">*</span>
          </label>
          <input type="text" id="contact" name="contact" autoComplete="name" maxLength={200} required value={form.contact} onChange={handleChange} className={inputClass} placeholder="Namn" />
        </div>
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-surface-700">
            E-post <span className="text-red-500">*</span>
          </label>
          <input type="email" id="email" name="email" autoComplete="email" maxLength={254} required value={form.email} onChange={handleChange} className={inputClass} placeholder="namn@foretag.se" />
        </div>
      </div>

      <div>
        <label htmlFor="message" className="block text-sm font-medium text-surface-700">
          Meddelande
        </label>
        <textarea id="message" name="message" maxLength={3000} rows={4} value={form.message} onChange={handleChange} className={inputClass} placeholder="Beskriv kort ert behov. Skicka inte känsliga anläggningsuppgifter här; kontakta oss först om lämplig överföring." />
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowDetails((open) => !open)}
          aria-expanded={showDetails}
          aria-controls="lead-details"
          className="text-sm font-medium text-brand-600 hover:text-brand-700"
        >
          {showDetails ? "− Dölj detaljer" : "+ Lägg till detaljer (valfritt)"}
        </button>
        {!showDetails && (
          <p className="mt-1 text-xs text-surface-500">
            Region, typ av inspektion, omfattning och tidsram
          </p>
        )}
      </div>

      <div id="lead-details" hidden={!showDetails} className="space-y-5">
        <div>
          <label htmlFor="region" className="block text-sm font-medium text-surface-700">
            Nätområde / Region
          </label>
          <input type="text" id="region" name="region" value={form.region} onChange={handleChange} className={inputClass} placeholder="Kommun, region eller nätområde" />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="inspectionType" className="block text-sm font-medium text-surface-700">
              Typ av inspektion
            </label>
            <select id="inspectionType" name="inspectionType" value={form.inspectionType} onChange={handleChange} className={inputClass}>
              <option value="">Välj typ</option>
              {Object.entries(inspectionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="scope" className="block text-sm font-medium text-surface-700">
              Omfattning
            </label>
            <input type="text" id="scope" name="scope" value={form.scope} onChange={handleChange} className={inputClass} placeholder="Sträcka eller antal objekt, om känt" />
          </div>
        </div>

        <div>
          <label htmlFor="timeframe" className="block text-sm font-medium text-surface-700">
            Önskad tidsram
          </label>
          <select id="timeframe" name="timeframe" value={form.timeframe} onChange={handleChange} className={inputClass}>
            <option value="">Välj tidsram</option>
            <option value="akut">Akut (inom dagar)</option>
            <option value="1-4veckor">1–4 veckor</option>
            <option value="1-3manader">1–3 månader</option>
            <option value="planering">Under planering</option>
            <option value="upphandling">Inför upphandling</option>
          </select>
        </div>
      </div>

      <p className="text-xs text-surface-500">
        Vi använder era uppgifter för att hantera er förfrågan.{" "}
        Vi sparar era uppgifter i enlighet med vår{" "}
        <a href="/integritetspolicy" className="text-brand-600 underline hover:text-brand-700">
          integritetspolicy
        </a>
        .
      </p>

      <button
        type="submit"
        disabled={status === "submitting"}
        className="btn-primary w-full justify-center disabled:cursor-not-allowed disabled:opacity-60"
      >
        {status === "submitting" ? "Skickar..." : "Skicka förfrågan"}
      </button>
    </form>
  );
}
