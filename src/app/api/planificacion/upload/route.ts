import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireRole, authErrorResponse } from "@/utils/supabase/server";
import type { PlanificacionRecord } from "@/app/actions/planificacion";

const BUCKET_PLANIFICACIONES = "planificaciones-docentes";

const MAX_PDF_BYTES = 4 * 1024 * 1024; // 4 MB (seguro para Vercel + Storage)
const KEY_PLANIFICACIONES = "planificaciones_docentes_v1";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function isValidPdfMagicBytes(buf: Buffer): boolean {
  // %PDF- = 0x25 0x50 0x44 0x46 0x2D
  if (buf.length < 5) return false;
  return (
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  );
}

async function ensurePrivateBucket() {
  const { data: buckets } = await supabase.storage.listBuckets();
  const exists = (buckets || []).some((b) => b.name === BUCKET_PLANIFICACIONES);
  if (!exists) {
    await supabase.storage.createBucket(BUCKET_PLANIFICACIONES, {
      public: false,
      allowedMimeTypes: ["application/pdf"],
      fileSizeLimit: MAX_PDF_BYTES,
    });
  }
}

export async function POST(req: Request) {
  try {
    const { perfil } = await requireRole(["admin", "director", "profesor"]);
    const isDirector = perfil.rol === "admin" || perfil.rol === "director";

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const cursoId = String(formData.get("curso_id") || "").trim();
    const periodo = String(formData.get("periodo") || "").trim() || "Oct - Dic 2026";
    const notaMaestro = String(formData.get("nota_maestro") || "").trim();

    if (!file || !cursoId) {
      return NextResponse.json(
        { error: "Debes seleccionar un curso y un archivo PDF." },
        { status: 400 }
      );
    }

    // Candado 1: Extensión y MIME type
    const cleanFileName = file.name.replace(/[^a-zA-Z0-9._-\s]/g, "_").slice(0, 120);
    if (!cleanFileName.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf")) {
      return NextResponse.json(
        { error: "Solo se permiten archivos en formato PDF (.pdf)." },
        { status: 400 }
      );
    }

    // Candado 2: Peso máximo 4 MB
    if (file.size <= 0 || file.size > MAX_PDF_BYTES) {
      return NextResponse.json(
        { error: "El archivo PDF debe pesar menos de 4 MB." },
        { status: 400 }
      );
    }

    // Candado 3: Verificar Magic Bytes reales (%PDF-)
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (!isValidPdfMagicBytes(buffer)) {
      return NextResponse.json(
        { error: "El archivo no es un PDF válido (firma de archivo rechazada por seguridad)." },
        { status: 400 }
      );
    }

    // Verificar curso y permisos del docente
    const { data: curso } = await supabase
      .from("cursos")
      .select("id, nombre, profesor_id, profesor:perfiles_usuarios(nombre)")
      .eq("id", cursoId)
      .single();

    if (!curso) {
      return NextResponse.json({ error: "Curso no encontrado." }, { status: 404 });
    }

    if (!isDirector && curso.profesor_id !== perfil.id) {
      return NextResponse.json(
        { error: "Solo puedes subir planificaciones para tus propios cursos." },
        { status: 403 }
      );
    }

    // Candado 4: Bucket privado + nombre aleatorio UUID
    await ensurePrivateBucket();
    const fileId = crypto.randomUUID();
    const storagePath = `${curso.id}/${fileId}.pdf`;

    const { error: uploadErr } = await supabase.storage
      .from(BUCKET_PLANIFICACIONES)
      .upload(storagePath, buffer, {
        contentType: "application/pdf",
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json(
        { error: "Error subiendo PDF al almacenamiento seguro: " + uploadErr.message },
        { status: 500 }
      );
    }

    const profObj: any = curso.profesor;
    const profNombre = Array.isArray(profObj) ? profObj[0]?.nombre : profObj?.nombre;

    const record: PlanificacionRecord = {
      id: fileId,
      curso_id: curso.id,
      curso_nombre: curso.nombre,
      profesor_id: curso.profesor_id || perfil.id,
      profesor_nombre: profNombre || perfil.nombre,
      periodo,
      archivo_nombre: cleanFileName,
      storage_path: storagePath,
      archivo_tamano: file.size,
      nota_maestro: notaMaestro || null,
      estado: "PENDIENTE",
      comentario_director: null,
      revisado_por: null,
      revisado_at: null,
      created_at: new Date().toISOString(),
    };

    const { data: cfg } = await supabase
      .from("configuracion")
      .select("valor")
      .eq("clave", KEY_PLANIFICACIONES)
      .maybeSingle();

    let current: PlanificacionRecord[] = [];
    if (cfg?.valor) {
      try {
        const parsed = JSON.parse(cfg.valor);
        if (Array.isArray(parsed)) current = parsed;
      } catch {
        current = [];
      }
    }

    const nextPayload = JSON.stringify([record, ...current]);
    if (cfg) {
      await supabase.from("configuracion").update({ valor: nextPayload }).eq("clave", KEY_PLANIFICACIONES);
    } else {
      await supabase.from("configuracion").insert({ clave: KEY_PLANIFICACIONES, valor: nextPayload });
    }

    return NextResponse.json({ success: true, record });
  } catch (err) {
    const authRes = authErrorResponse(err);
    if (authRes) return authRes;
    const msg = err instanceof Error ? err.message : "Error interno subiendo PDF.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
