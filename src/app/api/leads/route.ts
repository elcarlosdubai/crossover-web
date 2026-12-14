import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { generarHtmlInscripcion } from "@/lib/email";

// Usamos las credenciales de entorno para instanciar el cliente con permisos de servidor
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(supabaseUrl, supabaseServiceKey);

// Rate limit ligero en memoria por IP (máx 6 envíos cada 10 min por IP)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 6;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = (ipHits.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_REQUESTS) {
    ipHits.set(ip, prev);
    return true;
  }
  prev.push(now);
  ipHits.set(ip, prev);
  if (ipHits.size > 500) {
    for (const [k, v] of ipHits.entries()) {
      if (v.every((ts) => now - ts >= RATE_WINDOW_MS)) ipHits.delete(k);
    }
  }
  return false;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      nombre,
      apellidos,
      telefono,
      email,
      area,
      curso,
      horario,
      tipo,
      origen,
      website_url_hp,
      form_loaded_at,
    } = body;

    // 1. Honeypot: si un bot llenó el campo oculto, responder 200 silencioso sin guardar ni enviar mensajes
    if (typeof website_url_hp === "string" && website_url_hp.trim().length > 0) {
      return NextResponse.json({ success: true, ignored: true }, { status: 200 });
    }

    // 2. Tiempo mínimo de llenado (< 1.5s es envío automatizado; si no viene el timestamp, se permite)
    if (form_loaded_at !== undefined && form_loaded_at !== null) {
      const elapsed = Date.now() - Number(form_loaded_at);
      if (!Number.isNaN(elapsed) && elapsed >= 0 && elapsed < 1500) {
        return NextResponse.json({ success: true, ignored: true }, { status: 200 });
      }
    }

    // 3. Rate limiting suave por IP
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";
    if (ip !== "unknown" && isRateLimited(ip)) {
      return NextResponse.json(
        { error: "Demasiados intentos en poco tiempo. Espera unos minutos y vuelve a intentarlo." },
        { status: 429 }
      );
    }

    // Validación básica de campos requeridos
    if (!nombre || !telefono || !curso) {
      return NextResponse.json(
        { error: "Nombre, teléfono y curso son requeridos." },
        { status: 400 }
      );
    }

    const phoneDigits = String(telefono).replace(/\D/g, "");
    if (phoneDigits.length < 7) {
      return NextResponse.json(
        { error: "Por favor ingresa un número de teléfono válido." },
        { status: 400 }
      );
    }

    const safeOrigen =
      typeof origen === "string"
        ? origen.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 60) || "instagram_bio"
        : "instagram_bio";

    const payload = {
      nombres_aspirante: nombre.trim(),
      apellidos_aspirante: (apellidos || "").trim(),
      nombre_tutor: `${nombre.trim()} ${(apellidos || "").trim()}`.trim(),
      telefono_tutor: telefono.trim(),
      email_tutor: email ? email.trim() : null,
      area: area || null,
      curso_solicitado: curso.trim(),
      horario: horario ? horario.trim() : null,
      estado: "NUEVA",
      origen: safeOrigen,
      notas_internas: tipo === "pedir_info" ? "Solicitó información previa" : "Pre-inscripción directa",
    };

    const { data: lead, error: errLead } = await supabase
      .from("preinscripciones")
      .insert([payload])
      .select()
      .single();

    if (errLead) {
      console.error("Error al insertar en Supabase (preinscripciones):", errLead);
      return NextResponse.json(
        { error: "No se pudo guardar la pre-inscripción en la base de datos." },
        { status: 500 }
      );
    }

    // ==============================================================
    // ENCOLADO ASÍNCRONO EN CENTRO DE MANDO (0.2s RESPUESTA INMEDIATA)
    // ==============================================================
    const studentName = `${lead.nombres_aspirante} ${lead.apellidos_aspirante || ""}`.trim();
    const courseName = lead.curso_solicitado || "Curso Técnico";
    const scheduleName = lead.horario || "Por coordinar";
    const now = new Date();

    // 1. Mensaje oficial de WhatsApp
    const waText = `¡Hola ${studentName}! 🎓 Bienvenido a Centro Educativo Crossover.\n\nHemos registrado tu pre-inscripción para *${courseName}* en horario *${scheduleName}*.\n\n📍 Sede: Av. Las Palmas #58, Herrera, Santo Domingo Oeste, RD.\n\nTu plaza está apartada provisionalmente. Respóndenos para coordinar los detalles.`;

    // 2. Tarea de llamada telefónica asignada a recepción para 24 horas después
    const callDate = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

    const registrosDisparadores: any[] = [
      {
        canal: "whatsapp",
        tipo_evento: "inscripcion",
        destinatario_nombre: studentName,
        destinatario_contacto: lead.telefono_tutor,
        asunto_o_titulo: `Bienvenida Pre-Inscripción: ${courseName}`,
        contenido_preview: waText,
        estado: "pendiente",
        motivo_error: null,
        responsable: "Bot Oficial WhatsApp",
        created_at: now.toISOString(),
      },
      {
        canal: "llamada",
        tipo_evento: "seguimiento",
        destinatario_nombre: studentName,
        destinatario_contacto: lead.telefono_tutor,
        asunto_o_titulo: `Llamada de Bienvenida y Cierre - ${courseName}`,
        contenido_preview: "Confirmar interés, resolver dudas de pago y formalizar inscripción presencial.",
        estado: "pendiente",
        responsable: "Recepción",
        created_at: callDate,
      }
    ];

    // 3. Email oficial con HTML pregenerado
    if (lead.email_tutor) {
      const emailSubject = `¡Pre-Inscripción Recibida! — ${courseName} (Crossover)`;
      const emailHtml = generarHtmlInscripcion({
        nombre: studentName,
        curso: courseName,
        horario: scheduleName,
      });

      registrosDisparadores.push({
        canal: "email",
        tipo_evento: "inscripcion",
        destinatario_nombre: studentName,
        destinatario_contacto: lead.email_tutor,
        asunto_o_titulo: emailSubject,
        contenido_preview: emailHtml, // HTML oficial ya empaquetado
        estado: "pendiente",
        motivo_error: null,
        responsable: "SMTP info@crossoverrd.com",
        created_at: now.toISOString(),
      });
    }

    // Insertar en la cola de Centro de Mando (despachado por crossover-whatsapp-service 24/7)
    await supabase.from("registro_comunicaciones").insert(registrosDisparadores);

    // Responder de inmediato al alumno (200ms)
    return NextResponse.json(
      { success: true, lead },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("Error inesperado en /api/leads:", err);
    return NextResponse.json(
      { error: "Error interno del servidor." },
      { status: 500 }
    );
  }
}
