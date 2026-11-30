"use server";

import { requireRole } from "@/utils/supabase/server";

const BOT_SERVICE_URL = (process.env.WHATSAPP_SERVICE_URL || "https://sys.crossoverrd.com").replace(/\/$/, "");
const BOT_API_SECRET = process.env.WHATSAPP_API_SECRET || "";

export interface WaStatusResult {
  status: "disconnected" | "connecting" | "qr_ready" | "connected";
  qrCodeDataUrl: string | null;
  phoneNumber: string | null;
  lastConnected: string | null;
  error?: string;
}

export async function getEstadoWhatsAppAction(): Promise<WaStatusResult> {
  try {
    await requireRole(["admin", "director", "recepcion", "caja"]);
    if (!BOT_API_SECRET) {
      return {
        status: "disconnected",
        qrCodeDataUrl: null,
        phoneNumber: null,
        lastConnected: null,
        error: "WHATSAPP_API_SECRET no configurado en el servidor.",
      };
    }

    const res = await fetch(`${BOT_SERVICE_URL}/status`, {
      headers: { "x-api-secret": BOT_API_SECRET },
      cache: "no-store",
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return {
        status: "disconnected",
        qrCodeDataUrl: null,
        phoneNumber: null,
        lastConnected: null,
        error: `Error del servicio (${res.status}): ${txt}`,
      };
    }

    return await res.json();
  } catch (err: any) {
    return {
      status: "disconnected",
      qrCodeDataUrl: null,
      phoneNumber: null,
      lastConnected: null,
      error: err.message || "Error consultando WhatsApp",
    };
  }
}

export async function conectarWhatsAppAction(): Promise<WaStatusResult> {
  try {
    await requireRole(["admin"]);
    if (!BOT_API_SECRET) {
      return {
        status: "disconnected",
        qrCodeDataUrl: null,
        phoneNumber: null,
        lastConnected: null,
        error: "WHATSAPP_API_SECRET no configurado en el servidor.",
      };
    }

    const res = await fetch(`${BOT_SERVICE_URL}/connect`, {
      method: "POST",
      headers: { "x-api-secret": BOT_API_SECRET },
      cache: "no-store",
    });
    return await res.json();
  } catch (err: any) {
    return {
      status: "disconnected",
      qrCodeDataUrl: null,
      phoneNumber: null,
      lastConnected: null,
      error: err.message,
    };
  }
}

export async function desconectarWhatsAppAction(): Promise<WaStatusResult> {
  try {
    await requireRole(["admin"]);
    if (!BOT_API_SECRET) {
      return {
        status: "disconnected",
        qrCodeDataUrl: null,
        phoneNumber: null,
        lastConnected: null,
        error: "WHATSAPP_API_SECRET no configurado en el servidor.",
      };
    }

    const res = await fetch(`${BOT_SERVICE_URL}/disconnect`, {
      method: "POST",
      headers: { "x-api-secret": BOT_API_SECRET },
      cache: "no-store",
    });
    return await res.json();
  } catch (err: any) {
    return {
      status: "disconnected",
      qrCodeDataUrl: null,
      phoneNumber: null,
      lastConnected: null,
      error: err.message,
    };
  }
}

export async function enviarPruebaWhatsAppAction(telefono: string, mensaje?: string) {
  try {
    await requireRole(["admin", "director"]);
    if (!BOT_API_SECRET) {
      return { success: false, error: "WHATSAPP_API_SECRET no configurado en el servidor." };
    }

    const res = await fetch(`${BOT_SERVICE_URL}/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-secret": BOT_API_SECRET,
      },
      body: JSON.stringify({
        telefono,
        mensaje: mensaje || "🚀 ¡Conexión exitosa! Este es un mensaje de prueba oficial desde el Centro de Mando Crossover.",
      }),
      cache: "no-store",
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
