import crypto from "crypto";

function getSecret(): string {
  return (
    process.env.PONCHE_TOKEN_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "crossover-ponche-dev-secret-2026"
  );
}

export function crearTokenConfigPin(profesorId: string, expHours = 72): string {
  const payload = {
    pid: profesorId,
    exp: Date.now() + expHours * 60 * 60 * 1000,
  };
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verificarTokenConfigPin(token: string): {
  valid: boolean;
  profesorId?: string;
  error?: string;
} {
  try {
    const parts = (token || "").trim().split(".");
    if (parts.length !== 2) {
      return { valid: false, error: "Enlace inválido o incompleto." };
    }
    const [data, sig] = parts;
    const expectedSig = crypto
      .createHmac("sha256", getSecret())
      .update(data)
      .digest("base64url");

    const sigBuf = Buffer.from(sig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { valid: false, error: "Firma del enlace inválida." };
    }

    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as {
      pid?: string;
      exp?: number;
    };

    if (!parsed.pid || !parsed.exp) {
      return { valid: false, error: "Enlace corrupto." };
    }
    if (Date.now() > parsed.exp) {
      return {
        valid: false,
        error: "Este enlace ha expirado (validez de 72 horas). Solicita uno nuevo a Dirección.",
      };
    }

    return { valid: true, profesorId: parsed.pid };
  } catch {
    return { valid: false, error: "No se pudo validar el enlace." };
  }
}
