"use server";

import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/utils/supabase/server";
import { getTodayRD } from "@/lib/dateRD";
import { crearTokenConfigPin, verificarTokenConfigPin } from "@/lib/poncheToken";
import { enviarEmailConfirmacion } from "@/lib/email";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://dummy.supabase.co";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "dummy";
const supabase = createClient(supabaseUrl, supabaseKey);

const ROLES_PONCHE = ["admin", "director", "recepcion"];
const CONFIG_KEY_PONCHES = "ponches_docentes_registros";

export type TipoPonche = "CLASE" | "WORKSHOP" | "SUSTITUTO" | "EXTRA";
export type EstadoPonche = "A_TIEMPO" | "TARDE" | "AUSENTE" | "SIN_SALIDA";

export interface PoncheRecord {
  id: string;
  profesor_id: string;
  profesor_nombre: string;
  fecha: string;
  hora_entrada: string | null;
  hora_salida: string | null;
  horas_trabajadas: number;
  tipo: TipoPonche;
  estado: EstadoPonche;
  minutos_tarde: number;
  nivel_materia: string | null;
  observaciones: string | null;
  created_at: string;
}

export interface MaestroPoncheConfig {
  id: string;
  nombre: string;
  email: string;
  codigo_ponche: string;
  pin_ponche: string;
  tarifa_hora: number;
  cursos: { id: string; nombre: string; tipo: string; dias_semana?: number[]; hora_inicio?: string; hora_fin?: string }[];
}

function getNowRD(): { fecha: string; hora24: string; mins: number; dayNum: number } {
  const now = new Date();
  const fecha = getTodayRD();
  const timeStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Santo_Domingo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  const [hh, mm] = timeStr.split(":").map(Number);
  const dayStr = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santo_Domingo",
    weekday: "short",
  }).format(now);
  const mapDay: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    fecha,
    hora24: timeStr,
    mins: (hh || 0) * 60 + (mm || 0),
    dayNum: mapDay[dayStr] ?? now.getDay(),
  };
}

function timeToMinutes(t?: string | null): number | null {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function calcDiffHours(entrada?: string | null, salida?: string | null): number {
  const m1 = timeToMinutes(entrada);
  const m2 = timeToMinutes(salida);
  if (m1 === null || m2 === null || m2 <= m1) return 0;
  return Math.round(((m2 - m1) / 60) * 100) / 100;
}

function getDayOfWeekFromDate(fecha: string): number {
  const dt = new Date(`${fecha}T12:00:00`);
  return isNaN(dt.getTime()) ? new Date().getDay() : dt.getDay();
}

// Calcula las horas base pagables según el horario oficial de las secciones del día.
// Ej: entra 08:17 para clase 08:30-12:00 -> cuenta desde 08:30 hasta 12:00 (3.5h).
// Cualquier tiempo después de 12:00 queda como extra pendiente de aprobación del director.
function calcScheduledHours(
  entrada: string | null | undefined,
  salida: string | null | undefined,
  cursos: MaestroPoncheConfig["cursos"],
  fecha: string,
  tipo: TipoPonche
): number {
  const raw = calcDiffHours(entrada, salida);
  if (raw <= 0) return 0;
  if (tipo === "WORKSHOP" || tipo === "EXTRA") return raw;

  const m1 = timeToMinutes(entrada);
  const m2 = timeToMinutes(salida);
  if (m1 === null || m2 === null || m2 <= m1) return 0;

  const dayNum = getDayOfWeekFromDate(fecha);
  const bloques = (cursos || [])
    .filter((c) => Array.isArray(c.dias_semana) && c.dias_semana.includes(dayNum))
    .map((c) => ({ s: timeToMinutes(c.hora_inicio), e: timeToMinutes(c.hora_fin) }))
    .filter((b): b is { s: number; e: number } => b.s !== null && b.e !== null && b.e > b.s)
    .sort((a, b) => a.s - b.s);

  if (bloques.length === 0) return raw;

  // Fusionar bloques solapados para nunca contar dos veces
  const merged: { s: number; e: number }[] = [];
  for (const b of bloques) {
    const last = merged[merged.length - 1];
    if (last && b.s <= last.e) {
      last.e = Math.max(last.e, b.e);
    } else {
      merged.push({ ...b });
    }
  }

  let totalMins = 0;
  for (const b of merged) {
    // Tolerancia de 5 min: si llegó a tiempo (<= b.s + 5) cuenta desde b.s; si salió en hora (>= b.e - 5) cuenta hasta b.e
    const start = m1 <= b.s + 5 ? b.s : m1;
    const end = m2 >= b.e - 5 ? b.e : m2;
    if (end > start) {
      totalMins += end - start;
    }
  }

  // Si ponchó completamente fuera de horario (ej. reposición otro horario), usar tiempo real
  if (totalMins === 0) return raw;
  return Math.round((totalMins / 60) * 100) / 100;
}

// Almacenamiento híbrido: usa tabla ponches_docentes si existe, si no fallback seguro en configuracion
async function readAllPonches(): Promise<{ useTable: boolean; rows: PoncheRecord[] }> {
  const { data, error } = await supabase
    .from("ponches_docentes")
    .select("*")
    .order("fecha", { ascending: true })
    .order("created_at", { ascending: true });

  if (!error) {
    return {
      useTable: true,
      rows: (data || []).map((r: any) => ({
        ...r,
        horas_trabajadas: Number(r.horas_trabajadas || 0),
        minutos_tarde: Number(r.minutos_tarde || 0),
      })),
    };
  }

  // Fallback en public.configuracion
  const { data: cfg } = await supabase
    .from("configuracion")
    .select("valor")
    .eq("clave", CONFIG_KEY_PONCHES)
    .maybeSingle();

  let parsed: PoncheRecord[] = [];
  if (cfg?.valor) {
    try {
      parsed = JSON.parse(cfg.valor);
    } catch {
      parsed = [];
    }
  }
  return { useTable: false, rows: parsed };
}

async function saveFallbackPonches(rows: PoncheRecord[]) {
  const payload = JSON.stringify(rows);
  const { data: existing } = await supabase
    .from("configuracion")
    .select("clave")
    .eq("clave", CONFIG_KEY_PONCHES)
    .maybeSingle();

  if (existing) {
    await supabase.from("configuracion").update({ valor: payload }).eq("clave", CONFIG_KEY_PONCHES);
  } else {
    await supabase.from("configuracion").insert({ clave: CONFIG_KEY_PONCHES, valor: payload });
  }
}

async function loadMaestrosConfig(): Promise<MaestroPoncheConfig[]> {
  const [{ data: perfiles }, { data: cursos }, { data: authData }] = await Promise.all([
    supabase.from("perfiles_usuarios").select("id, nombre, email, rol, activo").eq("rol", "profesor").eq("activo", true).order("nombre"),
    supabase.from("cursos").select("id, nombre, tipo, profesor_id, dias_semana, hora_inicio, hora_fin").eq("activo", true),
    supabase.auth.admin.listUsers(),
  ]);

  const authMap = new Map((authData?.users || []).map((u) => [u.id, u]));

  return (perfiles || []).map((p: any, idx: number) => {
    const meta = authMap.get(p.id)?.user_metadata || {};
    const defaultCode = `CK-${String(idx + 1).padStart(2, "0")}`;
    const defaultPin = String(1001 + idx).slice(-4);
    return {
      id: p.id,
      nombre: p.nombre,
      email: p.email,
      codigo_ponche: (meta.codigo_ponche || defaultCode).toUpperCase(),
      pin_ponche: String(meta.pin_ponche || defaultPin),
      tarifa_hora: Number(meta.tarifa_hora || 0),
      cursos: (cursos || []).filter((c: any) => c.profesor_id === p.id),
    };
  });
}

export async function getPoncheDashboardData(filters?: {
  fechaInicio?: string;
  fechaFin?: string;
  profesorId?: string;
}) {
  try {
    await requireRole(ROLES_PONCHE);
    const [maestros, store, dirRes] = await Promise.all([
      loadMaestrosConfig(),
      readAllPonches(),
      supabase
        .from("perfiles_usuarios")
        .select("nombre")
        .eq("rol", "director")
        .eq("activo", true)
        .order("nombre")
        .limit(1)
        .maybeSingle(),
    ]);

    const directorNombre = dirRes?.data?.nombre || "Dirección Académica";

    const fInicio = filters?.fechaInicio || "";
    const fFin = filters?.fechaFin || "";
    const pId = filters?.profesorId || "todos";

    const registros = store.rows
      .filter((r) => {
        if (fInicio && r.fecha < fInicio) return false;
        if (fFin && r.fecha > fFin) return false;
        if (pId && pId !== "todos" && r.profesor_id !== pId) return false;
        return true;
      })
      .sort((a, b) => {
        const cmpFecha = a.fecha.localeCompare(b.fecha);
        if (cmpFecha !== 0) return cmpFecha;
        return (a.hora_entrada || "").localeCompare(b.hora_entrada || "");
      });

    return {
      success: true,
      maestros,
      registros,
      hoy: getTodayRD(),
      directorNombre,
    };
  } catch (err: any) {
    return {
      success: false,
      maestros: [],
      registros: [],
      hoy: getTodayRD(),
      directorNombre: "Dirección Académica",
      error: err.message,
    };
  }
}

export async function registrarPoncheAction({
  identificador,
  tipo = "CLASE",
  observaciones,
  sustituidoId,
}: {
  identificador: string;
  tipo?: TipoPonche;
  observaciones?: string;
  sustituidoId?: string;
}) {
  try {
    await requireRole(ROLES_PONCHE);
    const clean = identificador.trim().replace(/^CROSSOVER-PONCHE:/i, "").trim();
    if (!clean) {
      return { success: false, error: "Ingresa tu PIN o código de ponche." };
    }

    const maestros = await loadMaestrosConfig();
    const maestro = maestros.find(
      (m) =>
        m.id === clean ||
        m.pin_ponche === clean ||
        m.codigo_ponche.toUpperCase() === clean.toUpperCase()
    );

    if (!maestro) {
      return { success: false, error: `No se encontró ningún docente con el código/PIN "${clean}".` };
    }

    const now = getNowRD();
    const store = await readAllPonches();

    // Buscar si ya tiene una entrada abierta hoy (sin hora_salida)
    const openToday = store.rows.find(
      (r) => r.profesor_id === maestro.id && r.fecha === now.fecha && r.hora_entrada && !r.hora_salida
    );

    if (openToday) {
      // Protección anti-doble-ponche (evita cerrar salida por accidente al marcar entrada dos veces)
      const entradaMins = timeToMinutes(openToday.hora_entrada);
      if (entradaMins !== null && now.mins >= entradaMins && now.mins - entradaMins < 5) {
        return {
          success: false,
          error: `${maestro.nombre}, ya registraste tu entrada a las ${openToday.hora_entrada}. Espera al menos 5 minutos antes de marcar salida.`,
        };
      }

      // MARCAR SALIDA: calcular horas base según horario asignado de la sección
      const horas = calcScheduledHours(
        openToday.hora_entrada,
        now.hora24,
        maestro.cursos,
        openToday.fecha,
        openToday.tipo
      );
      const updatedObs = observaciones?.trim()
        ? `${openToday.observaciones ? openToday.observaciones + " | " : ""}${observaciones.trim()}`
        : openToday.observaciones || "OK";

      if (store.useTable) {
        await supabase
          .from("ponches_docentes")
          .update({
            hora_salida: now.hora24,
            horas_trabajadas: horas,
            observaciones: updatedObs,
          })
          .eq("id", openToday.id);
      } else {
        const nextRows = store.rows.map((r) =>
          r.id === openToday.id
            ? { ...r, hora_salida: now.hora24, horas_trabajadas: horas, observaciones: updatedObs }
            : r
        );
        await saveFallbackPonches(nextRows);
      }

      revalidatePath("/admin/dashboard/ponche");
      return {
        success: true,
        evento: "SALIDA" as const,
        maestro: maestro.nombre,
        hora: now.hora24,
        horasTrabajadas: horas,
        estado: openToday.estado,
      };
    }

    // MARCAR ENTRADA
    // Buscar las secciones del maestro que tocan hoy y elegir la más cercana a la hora actual
    const cursosHoy = maestro.cursos.filter(
      (c) => Array.isArray(c.dias_semana) && c.dias_semana.includes(now.dayNum)
    );

    let cursoRef: (typeof cursosHoy)[0] | null = null;
    if (cursosHoy.length > 0) {
      // 1) En curso ahora, o 2) la hora_inicio más cercana a now.mins
      const inCourse = cursosHoy.find((c) => {
        const s = timeToMinutes(c.hora_inicio);
        const e = timeToMinutes(c.hora_fin);
        return s !== null && e !== null && now.mins >= s - 20 && now.mins <= e;
      });
      if (inCourse) {
        cursoRef = inCourse;
      } else {
        cursoRef = [...cursosHoy].sort((a, b) => {
          const sa = timeToMinutes(a.hora_inicio) ?? now.mins;
          const sb = timeToMinutes(b.hora_inicio) ?? now.mins;
          return Math.abs(sa - now.mins) - Math.abs(sb - now.mins);
        })[0];
      }
    }

    const titular = tipo === "SUSTITUTO" && sustituidoId
      ? maestros.find((m) => m.id === sustituidoId)
      : null;

    let nivelMateria = cursoRef
      ? `${cursoRef.tipo || "Instituto"} · ${cursoRef.nombre}`
      : cursosHoy.length === 0 && tipo === "CLASE"
      ? "Sin sección asignada hoy"
      : "Instituto · Inglés";

    if (titular) {
      const titCurso = titular.cursos.find((c) => Array.isArray(c.dias_semana) && c.dias_semana.includes(now.dayNum)) || titular.cursos[0];
      if (titCurso) nivelMateria = `${titCurso.tipo || "Instituto"} · ${titCurso.nombre}`;
    }

    let estado: EstadoPonche = "A_TIEMPO";
    let minutosTarde = 0;

    if (tipo === "CLASE" && cursoRef?.hora_inicio) {
      const startMins = timeToMinutes(cursoRef.hora_inicio);
      if (startMins !== null && now.mins > startMins + 5) {
        estado = "TARDE";
        minutosTarde = now.mins - startMins;
      }
    }

    const defaultObs =
      tipo === "WORKSHOP"
        ? "OK WORKSHOP"
        : titular
        ? `Sustituto de ${titular.nombre}`
        : null;

    const newRecord: PoncheRecord = {
      id: crypto.randomUUID(),
      profesor_id: maestro.id,
      profesor_nombre: maestro.nombre,
      fecha: now.fecha,
      hora_entrada: now.hora24,
      hora_salida: null,
      horas_trabajadas: 0,
      tipo,
      estado,
      minutos_tarde: minutosTarde,
      nivel_materia: nivelMateria,
      observaciones: observaciones?.trim() || defaultObs,
      created_at: new Date().toISOString(),
    };

    // Si es sustituto, marcar al titular como AUSENTE cubierto si no tiene registro hoy
    const titularRecord: PoncheRecord | null =
      titular && !store.rows.some((r) => r.profesor_id === titular.id && r.fecha === now.fecha)
        ? {
            id: crypto.randomUUID(),
            profesor_id: titular.id,
            profesor_nombre: titular.nombre,
            fecha: now.fecha,
            hora_entrada: null,
            hora_salida: null,
            horas_trabajadas: 0,
            tipo: "CLASE",
            estado: "AUSENTE",
            minutos_tarde: 0,
            nivel_materia: nivelMateria,
            observaciones: `Cubierto por ${maestro.nombre}`,
            created_at: new Date().toISOString(),
          }
        : null;

    if (store.useTable) {
      const toInsert: any[] = [
        {
          id: newRecord.id,
          profesor_id: newRecord.profesor_id,
          profesor_nombre: newRecord.profesor_nombre,
          fecha: newRecord.fecha,
          hora_entrada: newRecord.hora_entrada,
          hora_salida: null,
          horas_trabajadas: 0,
          tipo: newRecord.tipo,
          estado: newRecord.estado,
          minutos_tarde: newRecord.minutos_tarde,
          nivel_materia: newRecord.nivel_materia,
          observaciones: newRecord.observaciones,
        },
      ];
      if (titularRecord) {
        toInsert.push({
          id: titularRecord.id,
          profesor_id: titularRecord.profesor_id,
          profesor_nombre: titularRecord.profesor_nombre,
          fecha: titularRecord.fecha,
          hora_entrada: null,
          hora_salida: null,
          horas_trabajadas: 0,
          tipo: titularRecord.tipo,
          estado: titularRecord.estado,
          minutos_tarde: 0,
          nivel_materia: titularRecord.nivel_materia,
          observaciones: titularRecord.observaciones,
        });
      }
      await supabase.from("ponches_docentes").insert(toInsert);
    } else {
      const next = titularRecord ? [newRecord, titularRecord, ...store.rows] : [newRecord, ...store.rows];
      await saveFallbackPonches(next);
    }

    revalidatePath("/admin/dashboard/ponche");
    return {
      success: true,
      evento: "ENTRADA" as const,
      maestro: maestro.nombre,
      hora: now.hora24,
      estado,
      minutosTarde,
      seccion: nivelMateria,
    };
  } catch (err: any) {
    return { success: false, error: err.message || "Error al registrar ponche." };
  }
}

export async function guardarRegistroPoncheManualAction(data: {
  id?: string;
  profesor_id: string;
  profesor_nombre: string;
  fecha: string;
  hora_entrada: string | null;
  hora_salida: string | null;
  horas_aprobadas?: number | null;
  tipo: TipoPonche;
  estado: EstadoPonche;
  minutos_tarde?: number;
  nivel_materia?: string;
  observaciones?: string;
}) {
  try {
    await requireRole(["admin", "director"]);
    const [store, maestros] = await Promise.all([readAllPonches(), loadMaestrosConfig()]);
    const maestro = maestros.find((m) => m.id === data.profesor_id);
    const hasOverride =
      typeof data.horas_aprobadas === "number" &&
      !Number.isNaN(data.horas_aprobadas) &&
      data.horas_aprobadas >= 0;
    const horas =
      data.estado === "AUSENTE"
        ? 0
        : hasOverride
        ? Math.round(data.horas_aprobadas! * 100) / 100
        : calcScheduledHours(
            data.hora_entrada,
            data.hora_salida,
            maestro?.cursos || [],
            data.fecha,
            data.tipo
          );

    if (data.id) {
      if (store.useTable) {
        await supabase
          .from("ponches_docentes")
          .update({
            fecha: data.fecha,
            hora_entrada: data.hora_entrada || null,
            hora_salida: data.hora_salida || null,
            horas_trabajadas: horas,
            tipo: data.tipo,
            estado: data.estado,
            minutos_tarde: data.minutos_tarde || 0,
            nivel_materia: data.nivel_materia || null,
            observaciones: data.observaciones || null,
          })
          .eq("id", data.id);
      } else {
        const nextRows = store.rows.map((r) =>
          r.id === data.id
            ? {
                ...r,
                fecha: data.fecha,
                hora_entrada: data.hora_entrada || null,
                hora_salida: data.hora_salida || null,
                horas_trabajadas: horas,
                tipo: data.tipo,
                estado: data.estado,
                minutos_tarde: data.minutos_tarde || 0,
                nivel_materia: data.nivel_materia || null,
                observaciones: data.observaciones || null,
              }
            : r
        );
        await saveFallbackPonches(nextRows);
      }
    } else {
      const rec: PoncheRecord = {
        id: crypto.randomUUID(),
        profesor_id: data.profesor_id,
        profesor_nombre: data.profesor_nombre,
        fecha: data.fecha,
        hora_entrada: data.hora_entrada || null,
        hora_salida: data.hora_salida || null,
        horas_trabajadas: horas,
        tipo: data.tipo,
        estado: data.estado,
        minutos_tarde: data.minutos_tarde || 0,
        nivel_materia: data.nivel_materia || "Instituto · Inglés",
        observaciones: data.observaciones || null,
        created_at: new Date().toISOString(),
      };
      if (store.useTable) {
        await supabase.from("ponches_docentes").insert(rec);
      } else {
        await saveFallbackPonches([rec, ...store.rows]);
      }
    }

    revalidatePath("/admin/dashboard/ponche");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function eliminarPoncheAction(id: string) {
  try {
    await requireRole(["admin", "director"]);
    const store = await readAllPonches();
    if (store.useTable) {
      await supabase.from("ponches_docentes").delete().eq("id", id);
    } else {
      await saveFallbackPonches(store.rows.filter((r) => r.id !== id));
    }
    revalidatePath("/admin/dashboard/ponche");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function actualizarObservacionPoncheAction({
  id,
  observaciones,
  tipo,
}: {
  id: string;
  observaciones: string;
  tipo?: TipoPonche;
}) {
  try {
    await requireRole(["admin", "director"]);
    const store = await readAllPonches();
    const cleanObs = observaciones.trim();
    if (store.useTable) {
      const payload: Record<string, any> = { observaciones: cleanObs || null };
      if (tipo) payload.tipo = tipo;
      await supabase.from("ponches_docentes").update(payload).eq("id", id);
    } else {
      const updated = store.rows.map((r) =>
        r.id === id
          ? { ...r, observaciones: cleanObs || null, ...(tipo ? { tipo } : {}) }
          : r
      );
      await saveFallbackPonches(updated);
    }
    revalidatePath("/admin/dashboard/ponche");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function actualizarConfigMaestroPoncheAction({
  profesorId,
  codigoPonche,
  pinPonche,
  tarifaHora,
}: {
  profesorId: string;
  codigoPonche: string;
  pinPonche: string;
  tarifaHora: number;
}) {
  try {
    await requireRole(["admin", "director"]);
    const { data: userRes, error: getErr } = await supabase.auth.admin.getUserById(profesorId);
    if (getErr || !userRes?.user) {
      return { success: false, error: "Docente no encontrado en Auth." };
    }
    const meta = userRes.user.user_metadata || {};
    const { error: upErr } = await supabase.auth.admin.updateUserById(profesorId, {
      user_metadata: {
        ...meta,
        codigo_ponche: codigoPonche.trim().toUpperCase(),
        pin_ponche: pinPonche.trim(),
        tarifa_hora: Number(tarifaHora) || 0,
      },
    });
    if (upErr) return { success: false, error: upErr.message };
    revalidatePath("/admin/dashboard/ponche");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function validarSalidaKioscoAction(pinODocumento: string) {
  try {
    const { user } = await requireRole(ROLES_PONCHE);
    const clean = pinODocumento.trim();
    if (!clean) return { success: false, error: "Ingresa tu contraseña o PIN." };

    // Verificar contraseña real contra Supabase Auth
    const supabaseAnon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    const { error } = await supabaseAnon.auth.signInWithPassword({
      email: user.email!,
      password: clean,
    });

    if (!error) return { success: true };
    return { success: false, error: "Contraseña incorrecta." };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

async function verificarPinDisponible(pin: string, profesorId: string): Promise<string | null> {
  const { data: listRes } = await supabase.auth.admin.listUsers({ perPage: 500 });
  const clash = (listRes?.users || []).find(
    (u) => u.id !== profesorId && String(u.user_metadata?.pin_ponche || "").trim() === pin
  );
  if (clash) {
    return "Ese PIN ya está siendo utilizado por otro docente. Elige uno diferente.";
  }
  return null;
}

export async function actualizarPinMaestroPrivadoAction({
  profesorId,
  pinPonche,
}: {
  profesorId: string;
  pinPonche: string;
}) {
  try {
    await requireRole(["admin", "director"]);
    const pin = pinPonche.trim();
    if (!/^\d{4,6}$/.test(pin)) {
      return { success: false, error: "El PIN debe tener entre 4 y 6 dígitos numéricos." };
    }
    const clashErr = await verificarPinDisponible(pin, profesorId);
    if (clashErr) return { success: false, error: clashErr };

    const { data: userRes, error: getErr } = await supabase.auth.admin.getUserById(profesorId);
    if (getErr || !userRes?.user) {
      return { success: false, error: "Docente no encontrado en Auth." };
    }
    const meta = userRes.user.user_metadata || {};
    const { error: upErr } = await supabase.auth.admin.updateUserById(profesorId, {
      user_metadata: {
        ...meta,
        pin_ponche: pin,
      },
    });
    if (upErr) return { success: false, error: upErr.message };
    revalidatePath("/admin/dashboard/ponche");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function generarLinkPinAction({
  profesorId,
  origin,
}: {
  profesorId: string;
  origin: string;
}) {
  try {
    await requireRole(["admin", "director"]);
    const token = crearTokenConfigPin(profesorId, 72);
    const base = (origin || process.env.NEXT_PUBLIC_SITE_URL || "https://crossoverrd.com").replace(/\/$/, "");
    return {
      success: true,
      url: `${base}/ponche/configurar-pin?token=${encodeURIComponent(token)}`,
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function enviarInvitacionPinAction({
  profesorId,
  origin,
  emailDestino,
  guardarEmail,
}: {
  profesorId: string;
  origin: string;
  emailDestino?: string;
  guardarEmail?: boolean;
}) {
  try {
    await requireRole(["admin", "director"]);
    const { data: userRes, error: getErr } = await supabase.auth.admin.getUserById(profesorId);
    if (getErr || !userRes?.user) {
      return { success: false, error: "Docente no encontrado." };
    }

    const email = (emailDestino || userRes.user.email || "").trim().toLowerCase();
    if (!email || !email.includes("@") || email.endsWith(".local")) {
      return {
        success: false,
        needsEmail: true,
        error: "Ingresa un correo electrónico real (ej: maestro@gmail.com) para enviar el enlace.",
      };
    }

    if (guardarEmail && emailDestino) {
      await supabase.auth.admin.updateUserById(profesorId, {
        email,
        email_confirm: true,
      });
      await supabase.from("perfiles_usuarios").update({ email }).eq("id", profesorId);
      revalidatePath("/admin/dashboard/ponche");
    }

    const nombre =
      userRes.user.user_metadata?.nombre_completo ||
      userRes.user.user_metadata?.full_name ||
      email.split("@")[0];
    const codigoPonche =
      userRes.user.user_metadata?.codigo_ponche ||
      `CK-${profesorId.slice(0, 4).toUpperCase()}`;

    const token = crearTokenConfigPin(profesorId, 72);
    const base = (origin || process.env.NEXT_PUBLIC_SITE_URL || "https://crossoverrd.com").replace(/\/$/, "");
    const link = `${base}/ponche/configurar-pin?token=${encodeURIComponent(token)}`;

    const customHtml = `
      <!DOCTYPE html>
      <html lang="es">
      <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
          <tr>
            <td style="background:#990000;padding:24px 28px;color:#ffffff;">
              <h1 style="margin:0;font-size:20px;font-weight:900;">CROSSOVER CENTRO EDUCATIVO</h1>
              <p style="margin:4px 0 0;font-size:12px;opacity:0.9;">Configuración de PIN y Carnet QR de Ponche</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 12px;font-size:15px;font-weight:700;">Hola, ${nombre}</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#475569;">
                Desde este enlace privado puedes crear tu <strong>PIN personal de 4 dígitos</strong> y descargar tu <strong>código QR de ponche</strong> para registrar tus entradas y salidas en el Kiosco del centro.
              </p>
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-bottom:20px;">
                <p style="margin:0;font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;">Tu código de docente</p>
                <p style="margin:4px 0 0;font-size:20px;font-weight:900;font-family:monospace;color:#0f172a;">${codigoPonche}</p>
              </div>
              <p style="text-align:center;margin:24px 0;">
                <a href="${link}" style="display:inline-block;background:#990000;color:#ffffff;text-decoration:none;font-weight:800;font-size:14px;padding:14px 28px;border-radius:12px;">
                  Crear mi PIN y Ver mi QR
                </a>
              </p>
              <p style="margin:0;font-size:12px;color:#64748b;line-height:1.5;">
                Este enlace es personal y expira en <strong>72 horas</strong>. Nadie más tendrá acceso a tu PIN. Si el botón no funciona, copia y pega este enlace en tu navegador:<br>
                <span style="word-break:break-all;color:#334155;">${link}</span>
              </p>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `;

    const mailRes = await enviarEmailConfirmacion({
      to: email,
      subject: "Configura tu PIN y descarga tu QR de Ponche · Crossover",
      nombre,
      curso: "Control de Ponche Docente",
      horario: codigoPonche,
      customHtml,
    });

    if (!mailRes.success) {
      return { success: false, error: mailRes.error || "No se pudo enviar el correo." };
    }

    return { success: true, email, url: link };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function configurarPinPorTokenAction({
  token,
  pin,
}: {
  token: string;
  pin: string;
}) {
  try {
    const check = verificarTokenConfigPin(token);
    if (!check.valid || !check.profesorId) {
      return { success: false, error: check.error || "Enlace inválido." };
    }

    const cleanPin = pin.trim();
    if (!/^\d{4,6}$/.test(cleanPin)) {
      return { success: false, error: "El PIN debe tener entre 4 y 6 dígitos numéricos." };
    }

    const clashErr = await verificarPinDisponible(cleanPin, check.profesorId);
    if (clashErr) return { success: false, error: clashErr };

    const { data: userRes, error: getErr } = await supabase.auth.admin.getUserById(check.profesorId);
    if (getErr || !userRes?.user) {
      return { success: false, error: "Usuario no encontrado." };
    }

    const meta = userRes.user.user_metadata || {};
    const { error: upErr } = await supabase.auth.admin.updateUserById(check.profesorId, {
      user_metadata: {
        ...meta,
        pin_ponche: cleanPin,
      },
    });
    if (upErr) return { success: false, error: upErr.message };

    revalidatePath("/admin/dashboard/ponche");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
