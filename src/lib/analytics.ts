const GOOGLE_ADS_CONVERSIONS: Record<string, string> = {
  whatsapp_click: "AW-10981815036/wRHJCJSYhMsdEPzlxPQo",
  generate_lead: "AW-10981815036/5AdWCK--jssdEPzlxPQo",
};

export function pushDataLayerEvent(
  event: string,
  params: Record<string, string | number | boolean | undefined> = {}
) {
  if (typeof window === "undefined") return;
  try {
    const cleanParams: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined) cleanParams[k] = v;
    }

    const w = window as unknown as {
      dataLayer?: Array<unknown>;
      gtag?: (...args: unknown[]) => void;
    };
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({
      event,
      ...cleanParams,
    });

    const sendTo = GOOGLE_ADS_CONVERSIONS[event];
    if (sendTo) {
      if (typeof w.gtag !== "function") {
        w.gtag = function () {
          // eslint-disable-next-line prefer-rest-params
          w.dataLayer?.push(arguments);
        };
      }
      w.gtag("event", "conversion", {
        send_to: sendTo,
        value: 1.0,
        currency: "USD",
      });
    }
  } catch {
    // Nunca bloquear la navegación o envío del formulario si dataLayer/gtag falla
  }
}
