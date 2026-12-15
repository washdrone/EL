declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

export const GA_MEASUREMENT_ID =
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || "";

export function trackEvent(
  eventName: string,
  parameters?: Record<string, string | number | boolean>
) {
  if (typeof window !== "undefined" && window.gtag) {
    try {
      if (localStorage.getItem("griddrone_cookie_consent") === "accepted") window.gtag("event", eventName, parameters);
    } catch { /* Analytics must not interrupt delivery. */ }
  }
}

/** Push a custom dataLayer event (useful for GTM triggers) */
export function pushDataLayer(data: Record<string, unknown>) {
  if (typeof window !== "undefined") {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(data);
  }
}

export const events = {
  formStart: () => trackEvent("form_start", { form_name: "lead_capture" }),
  formSubmit: () => trackEvent("generate_lead", { form_name: "lead_capture" }),
  clickEmail: () => trackEvent("click_email"),
  clickPhone: () => trackEvent("click_phone"),
  clickBook: () => trackEvent("click_book"),
  scrollDepth: (percent: number) =>
    trackEvent("scroll_depth", { percent_scrolled: percent }),
};
