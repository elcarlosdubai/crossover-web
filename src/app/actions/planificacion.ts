"use server";

import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/utils/supabase/server";
import { getTodayRD } from "@/lib/dateRD";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://dummy.supabase.co";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "dummy";
const supabase = createClient(supabaseUrl, supabaseKey);

const ROLES_ALL = ["admin", "director", "profesor"];
const ROLES_DIR = ["admin", "director"];

const BUCKET_PLANIFICACIONES = "planificaciones-docentes";
const KEY_PLANIFICACIONES = "planificaciones_docentes_v1";
const KEY_CIERRES = "proyectos_cierre_v1";
const KEY_EVALUACIONES = "evaluaciones_docentes_v1";

export type EstadoPlanificacion = "PENDIENTE" | "REQUIERE_AJUSTES" | "APROBADA";

export interface EvaluacionDocenteRecord {
  id: string;
  profesor_id: string;
  profesor_nombre: string;
  curso_nombre: string;
  trimestre: string;
  c1_tiempo: number; // 10
  c2_asistencia: number; // 10
  c3_uniforme: number; // 10
  c4_comunicacion: number; // 10
  c5_trabajos: number; // 5
  c6_disciplina: number; // 10
  c7_posicion: number; // 5
  c8_entregas: number; // 10
  c9_retencion: number; // 20
  c10_programa_tec: number; // 10
  total_100: number;
  observaciones: string | null;
  director_nombre: string;
  updated_at: string;
  created_at: string;
}

export interface DocenteSimple {
  id: string;
  nombre: string;
  cursosTexto: string;
  activos: number;
  retirados: number;
  tienePlanificacion: boolean;
}

export interface PlanificacionRecord {
  id: string;
  curso_id: string;
  curso_nombre: string;
  profesor_id: string;
  profesor_nombre: string;
  periodo: string;
  archivo_nombre: string;
  storage_path: string;
  archivo_tamano: number;
  nota_maestro: string | null;
  estado: EstadoPlanificacion;
  comentario_director: string | null;
  revisado_por: string | null;
  revisado_at: string | null;
  created_at: string;
}

export interface ProyectoCierreRecord {
  id: string;
  curso_id: string;
  curso_nombre: string;
  profesor_id: string;
  profesor_nombre: string;
  aula: string;
  horario: string;
  periodo: string;
  proyecto_cierre: string;
  fecha_realizacion: string;
  actividad: string;
  libro: string;
  unidades_proyectadas: string;
  estudiantes_activos: number;
  estudiantes_retirados: number;
  entrego_planificacion: boolean;
  jurado_evaluador: string | null;
  calificacion_100: number | null;
  observacion_director: string | null;
  updated_at: string;
  created_at: string;
}

export interface CursoPlanificacionInfo {
  id: string;
  nombre: string;
  tipo: string;
  profesor_id: string | null;
  profesor_nombre: string;
  aula: string;
  horario: string;
  activos: number;
  retirados: number;
}

async function readConfigList<T>(clave: string): Promise<T[]> {
  const { data } = await supabase
    .from("configuracion")
    .select("valor")
    .eq("clave", clave)
    .maybeSingle();

  if (!data?.valor) return [];
  try {
    const parsed = JSON.parse(data.valor);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeConfigList<T>(clave: string, list: T[]) {
  const payload = JSON.stringify(list);
  const { data: existing } = await supabase
    .from("configuracion")
    .select("clave")
    .eq("clave", clave)
    .maybeSingle();

  if (existing) {
    await supabase.from("configuracion").update({ valor: payload }).eq("clave", clave);
  } else {
    await supabase.from("configuracion").insert({ clave, valor: payload });
  }
}

function extractAulaFromNombre(nombre: string): string {
  const m = nombre.match(/Aula\s+([A-Za-z0-9-]+)/i);
  return m ? m[1] : "";
}

function formatHorarioCurso(c: { hora_inicio?: string | null; hora_fin?: string | null; nombre?: string }): string {
  if (c.hora_inicio && c.hora_fin) {
    return `${c.hora_inicio.slice(0, 5)} - ${c.hora_fin.slice(0, 5)}`;
  }
  const m = (c.nombre || "").match(/(\d{1,2}:\d{2}\s*(?:AM|PM)?\s*-\s*\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
  return m ? m[1] : "";
}

export async function getPlanificacionDashboardData() {
  try {
    const { perfil } = await requireRole(ROLES_ALL);
    const isDirector = perfil.rol === "admin" || perfil.rol === "director";

    let cursosQuery = supabase
      .from("cursos")
      .select("id, nombre, tipo, profesor_id, hora_inicio, hora_fin, profesor:perfiles_usuarios(nombre)")
      .eq("activo", true)
      .order("nombre", { ascending: true });

    if (!isDirector) {
      cursosQuery = cursosQuery.eq("profesor_id", perfil.id);
    }

    const [{ data: cursosRaw }, { data: estRaw }, { data: profsRaw }, planificacionesAll, cierresAll, evaluacionesAll] = await Promise.all([
      cursosQuery,
      supabase.from("estudiantes").select("curso_id, estado"),
      isDirector
        ? supabase.from("perfiles_usuarios").select("id, nombre").eq("rol", "profesor").eq("activo", true).order("nombre")
        : Promise.resolve({ data: [] as any[] }),
      readConfigList<PlanificacionRecord>(KEY_PLANIFICACIONES),
      readConfigList<ProyectoCierreRecord>(KEY_CIERRES),
      isDirector ? readConfigList<EvaluacionDocenteRecord>(KEY_EVALUACIONES) : Promise.resolve([] as EvaluacionDocenteRecord[]),
    ]);

    const countMap = new Map<string, { activos: number; retirados: number }>();
    for (const e of estRaw || []) {
      const prev = countMap.get(e.curso_id) || { activos: 0, retirados: 0 };
      if (e.estado === "ACTIVO") prev.activos += 1;
      else if (e.estado === "RETIRADO" || e.estado === "INACTIVO") prev.retirados += 1;
      countMap.set(e.curso_id, prev);
    }

    const cursos: CursoPlanificacionInfo[] = (cursosRaw || []).map((c: any) => {
      const counts = countMap.get(c.id) || { activos: 0, retirados: 0 };
      return {
        id: c.id,
        nombre: c.nombre,
        tipo: c.tipo || "Instituto",
        profesor_id: c.profesor_id || null,
        profesor_nombre: c.profesor?.nombre || "Sin asignar",
        aula: extractAulaFromNombre(c.nombre || ""),
        horario: formatHorarioCurso(c),
        activos: counts.activos,
        retirados: counts.retirados,
      };
    });

    const allowedCursoIds = new Set(cursos.map((c) => c.id));

    const planificaciones = (isDirector
      ? planificacionesAll
      : planificacionesAll.filter((p) => p.profesor_id === perfil.id || allowedCursoIds.has(p.curso_id))
    ).sort((a, b) => b.created_at.localeCompare(a.created_at));

    // Sincronizar conteos y estado de planificación en cierres
    const cursosMap = new Map(cursos.map((c) => [c.id, c]));
    const cierres = (isDirector
      ? cierresAll
      : cierresAll.filter((c) => c.profesor_id === perfil.id || allowedCursoIds.has(c.curso_id))
    )
      .map((c) => {
        const info = cursosMap.get(c.curso_id);
        const tienePlan = planificacionesAll.some((p) => p.curso_id === c.curso_id);
        return {
          ...c,
          estudiantes_activos: info ? info.activos : c.estudiantes_activos,
          estudiantes_retirados: info ? info.retirados : c.estudiantes_retirados,
          entrego_planificacion: tienePlan || c.entrego_planificacion,
        };
      })
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

    const docentes: DocenteSimple[] = isDirector
      ? (profsRaw || []).map((p: any) => {
          const susCursos = cursos.filter((c) => c.profesor_id === p.id);
          return {
            id: p.id,
            nombre: p.nombre,
            cursosTexto: susCursos.map((c) => c.nombre).join(" / ") || "Instituto",
            activos: susCursos.reduce((acc, c) => acc + c.activos, 0),
            retirados: susCursos.reduce((acc, c) => acc + c.retirados, 0),
            tienePlanificacion: planificacionesAll.some((pl) => pl.profesor_id === p.id),
          };
        })
      : [];

    const evaluaciones = [...evaluacionesAll].sort((a, b) => b.total_100 - a.total_100);

    return {
      success: true,
      perfil,
      isDirector,
      cursos,
      docentes,
      planificaciones,
      cierres,
      evaluaciones,
      hoy: getTodayRD(),
    };
  } catch (err: any) {
    return {
      success: false,
      perfil: null,
      isDirector: false,
      cursos: [] as CursoPlanificacionInfo[],
      docentes: [] as DocenteSimple[],
      planificaciones: [] as PlanificacionRecord[],
      cierres: [] as ProyectoCierreRecord[],
      evaluaciones: [] as EvaluacionDocenteRecord[],
      hoy: getTodayRD(),
      error: err.message || "Error cargando módulo de planificación.",
    };
  }
}

export async function obtenerUrlPdfPlanificacionAction(planificacionId: string) {
  try {
    const { perfil } = await requireRole(ROLES_ALL);
    const isDirector = perfil.rol === "admin" || perfil.rol === "director";
    const list = await readConfigList<PlanificacionRecord>(KEY_PLANIFICACIONES);
    const item = list.find((p) => p.id === planificacionId);
    if (!item) return { success: false, error: "Documento no encontrado." };

    if (!isDirector && item.profesor_id !== perfil.id) {
      return { success: false, error: "No tienes permiso para ver este documento." };
    }

    const { data, error } = await supabase.storage
      .from(BUCKET_PLANIFICACIONES)
      .createSignedUrl(item.storage_path, 300);

    if (error || !data?.signedUrl) {
      return { success: false, error: error?.message || "No se pudo generar el enlace seguro." };
    }

    return { success: true, url: data.signedUrl, nombre: item.archivo_nombre };
  } catch (err: any) {
    return { success: false, error: err.message || "Error abriendo PDF." };
  }
}

export async function revisarPlanificacionAction({
  id,
  estado,
  comentario_director,
}: {
  id: string;
  estado: EstadoPlanificacion;
  comentario_director: string;
}) {
  try {
    const { perfil } = await requireRole(ROLES_DIR);
    const list = await readConfigList<PlanificacionRecord>(KEY_PLANIFICACIONES);
    const exists = list.some((p) => p.id === id);
    if (!exists) return { success: false, error: "Planificación no encontrada." };

    const updated = list.map((p) =>
      p.id === id
        ? {
            ...p,
            estado,
            comentario_director: comentario_director.trim() || null,
            revisado_por: perfil.nombre,
            revisado_at: new Date().toISOString(),
          }
        : p
    );

    await writeConfigList(KEY_PLANIFICACIONES, updated);
    revalidatePath("/admin/dashboard/planificacion");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Error guardando revisión." };
  }
}

export async function eliminarPlanificacionAction(id: string) {
  try {
    const { perfil } = await requireRole(ROLES_ALL);
    const isDirector = perfil.rol === "admin" || perfil.rol === "director";
    const list = await readConfigList<PlanificacionRecord>(KEY_PLANIFICACIONES);
    const target = list.find((p) => p.id === id);
    if (!target) return { success: false, error: "Registro no encontrado." };

    if (!isDirector) {
      if (target.profesor_id !== perfil.id) {
        return { success: false, error: "No puedes eliminar archivos de otro docente." };
      }
      if (target.estado === "APROBADA") {
        return { success: false, error: "No puedes eliminar una planificación ya aprobada por Dirección." };
      }
    }

    if (target.storage_path) {
      await supabase.storage.from(BUCKET_PLANIFICACIONES).remove([target.storage_path]);
    }

    await writeConfigList(
      KEY_PLANIFICACIONES,
      list.filter((p) => p.id !== id)
    );
    revalidatePath("/admin/dashboard/planificacion");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Error eliminando planificación." };
  }
}

export async function guardarProyectoCierreAction(data: {
  id?: string;
  curso_id: string;
  periodo: string;
  aula?: string;
  horario?: string;
  proyecto_cierre: string;
  fecha_realizacion: string;
  actividad: string;
  libro: string;
  unidades_proyectadas: string;
  jurado_evaluador?: string;
  calificacion_100?: number | null;
  observacion_director?: string;
}) {
  try {
    const { perfil } = await requireRole(ROLES_ALL);
    const isDirector = perfil.rol === "admin" || perfil.rol === "director";

    const { data: curso } = await supabase
      .from("cursos")
      .select("id, nombre, profesor_id, hora_inicio, hora_fin, profesor:perfiles_usuarios(nombre)")
      .eq("id", data.curso_id)
      .single();

    if (!curso) return { success: false, error: "Curso no encontrado." };
    if (!isDirector && curso.profesor_id !== perfil.id) {
      return { success: false, error: "Solo puedes registrar proyectos de cierre en tus propios cursos." };
    }

    const [{ data: ests }, planificaciones, cierres] = await Promise.all([
      supabase.from("estudiantes").select("estado").eq("curso_id", curso.id),
      readConfigList<PlanificacionRecord>(KEY_PLANIFICACIONES),
      readConfigList<ProyectoCierreRecord>(KEY_CIERRES),
    ]);

    const activos = (ests || []).filter((e: any) => e.estado === "ACTIVO").length;
    const retirados = (ests || []).filter((e: any) => e.estado === "RETIRADO" || e.estado === "INACTIVO").length;
    const entregoPlan = planificaciones.some((p) => p.curso_id === curso.id);
    const profObj: any = curso.profesor;
    const profNombre = Array.isArray(profObj) ? profObj[0]?.nombre : profObj?.nombre;

    const nowIso = new Date().toISOString();

    if (data.id) {
      const updated = cierres.map((c) => {
        if (c.id !== data.id) return c;
        return {
          ...c,
          periodo: data.periodo.trim(),
          aula: (data.aula ?? c.aula).trim(),
          horario: (data.horario ?? c.horario).trim(),
          proyecto_cierre: data.proyecto_cierre.trim(),
          fecha_realizacion: data.fecha_realizacion.trim(),
          actividad: data.actividad.trim(),
          libro: data.libro.trim(),
          unidades_proyectadas: data.unidades_proyectadas.trim(),
          estudiantes_activos: activos,
          estudiantes_retirados: retirados,
          entrego_planificacion: entregoPlan || c.entrego_planificacion,
          jurado_evaluador: isDirector ? (data.jurado_evaluador?.trim() || null) : c.jurado_evaluador,
          calificacion_100: isDirector
            ? data.calificacion_100 !== undefined && data.calificacion_100 !== null && !Number.isNaN(Number(data.calificacion_100))
              ? Math.min(100, Math.max(0, Number(data.calificacion_100)))
              : null
            : c.calificacion_100,
          observacion_director: isDirector ? (data.observacion_director?.trim() || null) : c.observacion_director,
          updated_at: nowIso,
        };
      });
      await writeConfigList(KEY_CIERRES, updated);
    } else {
      const rec: ProyectoCierreRecord = {
        id: crypto.randomUUID(),
        curso_id: curso.id,
        curso_nombre: curso.nombre,
        profesor_id: curso.profesor_id || perfil.id,
        profesor_nombre: profNombre || perfil.nombre,
        aula: (data.aula || extractAulaFromNombre(curso.nombre)).trim(),
        horario: (data.horario || formatHorarioCurso(curso)).trim(),
        periodo: data.periodo.trim() || "Oct - Dic 2026",
        proyecto_cierre: data.proyecto_cierre.trim(),
        fecha_realizacion: data.fecha_realizacion.trim(),
        actividad: data.actividad.trim(),
        libro: data.libro.trim(),
        unidades_proyectadas: data.unidades_proyectadas.trim(),
        estudiantes_activos: activos,
        estudiantes_retirados: retirados,
        entrego_planificacion: entregoPlan,
        jurado_evaluador: isDirector ? (data.jurado_evaluador?.trim() || null) : null,
        calificacion_100:
          isDirector && data.calificacion_100 !== undefined && data.calificacion_100 !== null
            ? Math.min(100, Math.max(0, Number(data.calificacion_100)))
            : null,
        observacion_director: isDirector ? (data.observacion_director?.trim() || null) : null,
        updated_at: nowIso,
        created_at: nowIso,
      };
      await writeConfigList(KEY_CIERRES, [rec, ...cierres]);
    }

    revalidatePath("/admin/dashboard/planificacion");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Error guardando proyecto de cierre." };
  }
}

export async function eliminarProyectoCierreAction(id: string) {
  try {
    await requireRole(ROLES_DIR);
    const cierres = await readConfigList<ProyectoCierreRecord>(KEY_CIERRES);
    await writeConfigList(
      KEY_CIERRES,
      cierres.filter((c) => c.id !== id)
    );
    revalidatePath("/admin/dashboard/planificacion");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Error eliminando proyecto de cierre." };
  }
}

function clampPts(val: number, max: number): number {
  const n = Number(val);
  if (Number.isNaN(n) || n < 0) return 0;
  return Math.min(max, Math.round(n * 10) / 10);
}

export async function guardarEvaluacionDocenteAction(data: {
  id?: string;
  profesor_id: string;
  profesor_nombre: string;
  curso_nombre: string;
  trimestre: string;
  c1_tiempo: number;
  c2_asistencia: number;
  c3_uniforme: number;
  c4_comunicacion: number;
  c5_trabajos: number;
  c6_disciplina: number;
  c7_posicion: number;
  c8_entregas: number;
  c9_retencion: number;
  c10_programa_tec: number;
  observaciones?: string;
}) {
  try {
    const { perfil } = await requireRole(ROLES_DIR);
    const list = await readConfigList<EvaluacionDocenteRecord>(KEY_EVALUACIONES);

    const c1 = clampPts(data.c1_tiempo, 10);
    const c2 = clampPts(data.c2_asistencia, 10);
    const c3 = clampPts(data.c3_uniforme, 10);
    const c4 = clampPts(data.c4_comunicacion, 10);
    const c5 = clampPts(data.c5_trabajos, 5);
    const c6 = clampPts(data.c6_disciplina, 10);
    const c7 = clampPts(data.c7_posicion, 5);
    const c8 = clampPts(data.c8_entregas, 10);
    const c9 = clampPts(data.c9_retencion, 20);
    const c10 = clampPts(data.c10_programa_tec, 10);
    const total = Math.round((c1 + c2 + c3 + c4 + c5 + c6 + c7 + c8 + c9 + c10) * 10) / 10;
    const nowIso = new Date().toISOString();

    if (data.id) {
      const updated = list.map((ev) =>
        ev.id === data.id
          ? {
              ...ev,
              profesor_id: data.profesor_id,
              profesor_nombre: data.profesor_nombre.trim(),
              curso_nombre: data.curso_nombre.trim(),
              trimestre: data.trimestre.trim(),
              c1_tiempo: c1,
              c2_asistencia: c2,
              c3_uniforme: c3,
              c4_comunicacion: c4,
              c5_trabajos: c5,
              c6_disciplina: c6,
              c7_posicion: c7,
              c8_entregas: c8,
              c9_retencion: c9,
              c10_programa_tec: c10,
              total_100: total,
              observaciones: data.observaciones?.trim() || null,
              director_nombre: perfil.nombre,
              updated_at: nowIso,
            }
          : ev
      );
      await writeConfigList(KEY_EVALUACIONES, updated);
    } else {
      const rec: EvaluacionDocenteRecord = {
        id: crypto.randomUUID(),
        profesor_id: data.profesor_id,
        profesor_nombre: data.profesor_nombre.trim(),
        curso_nombre: data.curso_nombre.trim() || "Instituto",
        trimestre: data.trimestre.trim() || "Oct - Dic 2026",
        c1_tiempo: c1,
        c2_asistencia: c2,
        c3_uniforme: c3,
        c4_comunicacion: c4,
        c5_trabajos: c5,
        c6_disciplina: c6,
        c7_posicion: c7,
        c8_entregas: c8,
        c9_retencion: c9,
        c10_programa_tec: c10,
        total_100: total,
        observaciones: data.observaciones?.trim() || null,
        director_nombre: perfil.nombre,
        updated_at: nowIso,
        created_at: nowIso,
      };
      await writeConfigList(KEY_EVALUACIONES, [rec, ...list]);
    }

    revalidatePath("/admin/dashboard/planificacion");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Error guardando evaluación docente." };
  }
}

export async function eliminarEvaluacionDocenteAction(id: string) {
  try {
    await requireRole(ROLES_DIR);
    const list = await readConfigList<EvaluacionDocenteRecord>(KEY_EVALUACIONES);
    await writeConfigList(
      KEY_EVALUACIONES,
      list.filter((e) => e.id !== id)
    );
    revalidatePath("/admin/dashboard/planificacion");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Error eliminando evaluación." };
  }
}
