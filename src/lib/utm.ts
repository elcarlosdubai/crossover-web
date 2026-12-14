export interface UtmParams {
  utm_source?: string;
  utm_campaign?: string;
  utm_content?: string;
}

const STORAGE_KEY = "crossover_utm_v1";

function sanitizeUtmValue(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 60);
  return cleaned || undefined;
}

export function captureAndGetUtm(search?: string): UtmParams {
  if (typeof window === "undefined") return {};
  try {
    const queryStr = typeof search === "string" ? search : window.location.search;
    const params = new URLSearchParams(queryStr);
    const fromUrl: UtmParams = {
      utm_source: sanitizeUtmValue(params.get("utm_source")),
      utm_campaign: sanitizeUtmValue(params.get("utm_campaign")),
      utm_content: sanitizeUtmValue(params.get("utm_content")),
    };

    const hasUrlUtm = Boolean(fromUrl.utm_source || fromUrl.utm_campaign || fromUrl.utm_content);
    if (hasUrlUtm) {
      try {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(fromUrl));
      } catch {
        // Ignorar si el navegador bloquea sessionStorage
      }
      return fromUrl;
    }

    try {
      const saved = window.sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as UtmParams;
        return {
          utm_source: sanitizeUtmValue(parsed.utm_source),
          utm_campaign: sanitizeUtmValue(parsed.utm_campaign),
          utm_content: sanitizeUtmValue(parsed.utm_content),
        };
      }
    } catch {
      // Ignorar errores de parseo o storage bloqueado
    }

    return {};
  } catch {
    return {};
  }
}

export function getWhatsAppMessageForUtm(utm: UtmParams, fallbackMessage: string): string {
  try {
    if (utm.utm_source !== "youtube") return fallbackMessage;
    switch (utm.utm_content) {
      case "ingles_ninos":
        return "Hola, vi su video de Inglés para Niños en YouTube y quiero información sobre horarios y precios.";
      case "ingles_adolescentes":
        return "Hola, vi su video de Inglés para Adolescentes en YouTube y quiero información sobre horarios y precios.";
      case "ingles_adultos":
        return "Hola, vi su video de Inglés para Adultos en YouTube y quiero información sobre horarios y precios.";
      default:
        return "Hola, vi su video en YouTube y quiero información sobre los cursos de Crossover.";
    }
  } catch {
    return fallbackMessage;
  }
}

export function resolveLeadOrigin(utm: UtmParams, defaultOrigin = "instagram_bio"): string {
  try {
    if (utm.utm_source === "youtube") {
      return utm.utm_content ? `youtube_${utm.utm_content}`.slice(0, 60) : "youtube_ads";
    }
    if (utm.utm_source) {
      return utm.utm_content
        ? `${utm.utm_source}_${utm.utm_content}`.slice(0, 60)
        : utm.utm_source;
    }
    return defaultOrigin;
  } catch {
    return defaultOrigin;
  }
}
