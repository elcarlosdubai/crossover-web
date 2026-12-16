"use client";

import React, { useMemo, useState } from "react";
import {
  CursoPlanificacionInfo,
  DocenteSimple,
  EstadoPlanificacion,
  EvaluacionDocenteRecord,
  PlanificacionRecord,
  ProyectoCierreRecord,
  eliminarEvaluacionDocenteAction,
  eliminarPlanificacionAction,
  eliminarProyectoCierreAction,
  getPlanificacionDashboardData,
  guardarEvaluacionDocenteAction,
  guardarProyectoCierreAction,
  obtenerUrlPdfPlanificacionAction,
  revisarPlanificacionAction,
} from "@/app/actions/planificacion";
import PaginationBar from "@/components/ui/PaginationBar";

interface Props {
  initialCursos: CursoPlanificacionInfo[];
  initialDocentes: DocenteSimple[];
  initialPlanificaciones: PlanificacionRecord[];
  initialCierres: ProyectoCierreRecord[];
  initialEvaluaciones: EvaluacionDocenteRecord[];
  isDirector: boolean;
  hoy: string;
  perfilNombre: string;
}

const CRITERIOS_EVAL_DOCENTE = [
  { key: "c1_tiempo", label: "Inicio – Desarrollo – Cierre de cada clase en el tiempo establecido por horario", max: 10 },
  { key: "c2_asistencia", label: "Nunca ausentarse", max: 10 },
  { key: "c3_uniforme", label: "Siempre con su uniforme (impecable) y ser organizado/a", max: 10 },
  { key: "c4_comunicacion", label: "Comunicación efectiva (fluida) · hablar mucho inglés", max: 10 },
  { key: "c5_trabajos", label: "Trabajos escritos limpios y legibles", max: 5 },
  { key: "c6_disciplina", label: "Control de la disciplina y del manejo en el aula", max: 10 },
  { key: "c7_posicion", label: "Siempre cubre y controla su posición asignada", max: 5 },
  { key: "c8_entregas", label: "Entregar de forma oportuna planificación, reportes y otras entregas", max: 10 },
  { key: "c9_retencion", label: "Mantener la cantidad y calidad en los grupos de estudiantes y buenas referencias", max: 20 },
  { key: "c10_programa_tec", label: "Completar su programa de clase con efectividad y uso frecuente de la tecnología", max: 10 },
] as const;

function formatBytes(bytes: number): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatFechaRD(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("es-DO", {
      timeZone: "America/Santo_Domingo",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export default function PlanificacionClient({
  initialCursos,
  initialDocentes,
  initialPlanificaciones,
  initialCierres,
  initialEvaluaciones,
  isDirector,
  hoy,
}: Props) {
  const [tab, setTab] = useState<"planificacion" | "cierre" | "evaluacion">("planificacion");
  const [cursos, setCursos] = useState<CursoPlanificacionInfo[]>(initialCursos);
  const [docentes, setDocentes] = useState<DocenteSimple[]>(initialDocentes);
  const [planificaciones, setPlanificaciones] = useState<PlanificacionRecord[]>(initialPlanificaciones);
  const [cierres, setCierres] = useState<ProyectoCierreRecord[]>(initialCierres);
  const [evaluaciones, setEvaluaciones] = useState<EvaluacionDocenteRecord[]>(initialEvaluaciones);

  // Modal Evaluación Docente (Solo Director)
  const [evalModalOpen, setEvalModalOpen] = useState(false);
  const [evalForm, setEvalForm] = useState({
    id: undefined as string | undefined,
    profesor_id: initialDocentes[0]?.id || "",
    profesor_nombre: initialDocentes[0]?.nombre || "",
    curso_nombre: initialDocentes[0]?.cursosTexto || "Instituto",
    trimestre: "07/01 al 28/03/2026",
    c1_tiempo: 10,
    c2_asistencia: 10,
    c3_uniforme: 10,
    c4_comunicacion: 10,
    c5_trabajos: 5,
    c6_disciplina: 10,
    c7_posicion: 5,
    c8_entregas: 10,
    c9_retencion: 20,
    c10_programa_tec: 10,
    observaciones: "",
  });
  const [savingEval, setSavingEval] = useState(false);

  // Filtros & Paginación
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<"TODAS" | EstadoPlanificacion | "FALTANTES">("TODAS");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 15;

  // Modal subir planificación PDF
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadCursoId, setUploadCursoId] = useState(initialCursos[0]?.id || "");
  const [uploadPeriodo, setUploadPeriodo] = useState("Oct - Dic 2026");
  const [uploadNota, setUploadNota] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState("");

  // Modal revisión del Director sobre PDF
  const [reviewItem, setReviewItem] = useState<PlanificacionRecord | null>(null);
  const [reviewEstado, setReviewEstado] = useState<EstadoPlanificacion>("APROBADA");
  const [reviewComentario, setReviewComentario] = useState("");
  const [savingReview, setSavingReview] = useState(false);
  const [openingPdfId, setOpeningPdfId] = useState<string | null>(null);

  // Modal Proyecto de Cierre (Maestro o Director)
  const [cierreModalOpen, setCierreModalOpen] = useState(false);
  const [cierreForm, setCierreForm] = useState<{
    id?: string;
    curso_id: string;
    periodo: string;
    aula: string;
    horario: string;
    proyecto_cierre: string;
    fecha_realizacion: string;
    actividad: string;
    libro: string;
    unidades_proyectadas: string;
    jurado_evaluador: string;
    calificacion_100: string;
    observacion_director: string;
  }>({
    curso_id: initialCursos[0]?.id || "",
    periodo: "Oct - Dic 2026",
    aula: initialCursos[0]?.aula || "",
    horario: initialCursos[0]?.horario || "",
    proyecto_cierre: "",
    fecha_realizacion: hoy,
    actividad: "",
    libro: "",
    unidades_proyectadas: "",
    jurado_evaluador: "",
    calificacion_100: "",
    observacion_director: "",
  });
  const [savingCierre, setSavingCierre] = useState(false);

  const refreshAll = async () => {
    const res = await getPlanificacionDashboardData();
    if (res.success) {
      setCursos(res.cursos);
      setDocentes(res.docentes || []);
      setPlanificaciones(res.planificaciones);
      setCierres(res.cierres);
      setEvaluaciones(res.evaluaciones || []);
    }
  };

  const openNuevaEval = () => {
    const d = docentes[0];
    setEvalForm({
      id: undefined,
      profesor_id: d?.id || "",
      profesor_nombre: d?.nombre || "",
      curso_nombre: d?.cursosTexto || "Instituto",
      trimestre: "Oct - Dic 2026",
      c1_tiempo: 10,
      c2_asistencia: 10,
      c3_uniforme: 10,
      c4_comunicacion: 10,
      c5_trabajos: 5,
      c6_disciplina: 10,
      c7_posicion: 5,
      c8_entregas: 10,
      c9_retencion: 20,
      c10_programa_tec: 10,
      observaciones: "",
    });
    setEvalModalOpen(true);
  };

  const openEditarEval = (ev: EvaluacionDocenteRecord) => {
    setEvalForm({
      id: ev.id,
      profesor_id: ev.profesor_id,
      profesor_nombre: ev.profesor_nombre,
      curso_nombre: ev.curso_nombre,
      trimestre: ev.trimestre,
      c1_tiempo: ev.c1_tiempo,
      c2_asistencia: ev.c2_asistencia,
      c3_uniforme: ev.c3_uniforme,
      c4_comunicacion: ev.c4_comunicacion,
      c5_trabajos: ev.c5_trabajos,
      c6_disciplina: ev.c6_disciplina,
      c7_posicion: ev.c7_posicion,
      c8_entregas: ev.c8_entregas,
      c9_retencion: ev.c9_retencion,
      c10_programa_tec: ev.c10_programa_tec,
      observaciones: ev.observaciones || "",
    });
    setEvalModalOpen(true);
  };

  const handleSaveEval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evalForm.profesor_id) return;
    setSavingEval(true);
    const res = await guardarEvaluacionDocenteAction(evalForm);
    setSavingEval(false);
    if (res.success) {
      setEvalModalOpen(false);
      await refreshAll();
    } else {
      alert(res.error || "Error guardando evaluación.");
    }
  };

  const evalTotalLive =
    Number(evalForm.c1_tiempo || 0) +
    Number(evalForm.c2_asistencia || 0) +
    Number(evalForm.c3_uniforme || 0) +
    Number(evalForm.c4_comunicacion || 0) +
    Number(evalForm.c5_trabajos || 0) +
    Number(evalForm.c6_disciplina || 0) +
    Number(evalForm.c7_posicion || 0) +
    Number(evalForm.c8_entregas || 0) +
    Number(evalForm.c9_retencion || 0) +
    Number(evalForm.c10_programa_tec || 0);

  const selectedDocenteEval = docentes.find((d) => d.id === evalForm.profesor_id);
  const top3Evaluaciones = useMemo(() => [...evaluaciones].sort((a, b) => b.total_100 - a.total_100).slice(0, 3), [evaluaciones]);

  // Cursos sin planificación todavía
  const cursosFaltantes = useMemo(() => {
    const entregados = new Set(planificaciones.map((p) => p.curso_id));
    return cursos.filter((c) => !entregados.has(c.id));
  }, [cursos, planificaciones]);

  // KPIs
  const kpis = useMemo(() => {
    const aprobadas = planificaciones.filter((p) => p.estado === "APROBADA").length;
    const pendientes = planificaciones.filter((p) => p.estado === "PENDIENTE").length;
    const ajustes = planificaciones.filter((p) => p.estado === "REQUIERE_AJUSTES").length;
    return {
      totalCursos: cursos.length,
      entregadas: planificaciones.length,
      aprobadas,
      pendientes,
      ajustes,
      faltantes: cursosFaltantes.length,
      totalCierres: cierres.length,
    };
  }, [cursos, planificaciones, cursosFaltantes, cierres]);

  const planificacionesFiltradas = useMemo(() => {
    const q = busqueda.toLowerCase().trim();
    return planificaciones.filter((p) => {
      if (filtroEstado !== "TODAS" && filtroEstado !== "FALTANTES" && p.estado !== filtroEstado) return false;
      if (!q) return true;
      return `${p.curso_nombre} ${p.profesor_nombre} ${p.periodo} ${p.archivo_nombre}`.toLowerCase().includes(q);
    });
  }, [planificaciones, busqueda, filtroEstado]);

  const cierresFiltrados = useMemo(() => {
    const q = busqueda.toLowerCase().trim();
    if (!q) return cierres;
    return cierres.filter((c) =>
      `${c.curso_nombre} ${c.profesor_nombre} ${c.proyecto_cierre} ${c.periodo} ${c.libro}`.toLowerCase().includes(q)
    );
  }, [cierres, busqueda]);

  const cursosFaltantesFiltrados = useMemo(() => {
    const q = busqueda.toLowerCase().trim();
    if (!q) return cursosFaltantes;
    return cursosFaltantes.filter((c) =>
      `${c.nombre} ${c.profesor_nombre} ${c.horario || ""}`.toLowerCase().includes(q)
    );
  }, [cursosFaltantes, busqueda]);

  const planificacionesPaginadas = useMemo(
    () => planificacionesFiltradas.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [planificacionesFiltradas, page]
  );
  const cursosFaltantesPaginados = useMemo(
    () => cursosFaltantesFiltrados.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [cursosFaltantesFiltrados, page]
  );
  const cierresPaginados = useMemo(
    () => cierresFiltrados.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [cierresFiltrados, page]
  );
  const evaluacionesPaginadas = useMemo(
    () => evaluaciones.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [evaluaciones, page]
  );

  const handleOpenPdf = async (id: string) => {
    setOpeningPdfId(id);
    const res = await obtenerUrlPdfPlanificacionAction(id);
    setOpeningPdfId(null);
    if (res.success && res.url) {
      window.open(res.url, "_blank", "noopener,noreferrer");
    } else {
      alert(res.error || "No se pudo abrir el PDF.");
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadErr("");
    if (!uploadCursoId || !uploadFile) {
      setUploadErr("Selecciona el curso y el archivo PDF.");
      return;
    }
    if (!uploadFile.name.toLowerCase().endsWith(".pdf")) {
      setUploadErr("Solo se permiten archivos en formato PDF (.pdf).");
      return;
    }
    if (uploadFile.size > 4 * 1024 * 1024) {
      setUploadErr("El PDF no puede superar 4 MB.");
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", uploadFile);
      fd.append("curso_id", uploadCursoId);
      fd.append("periodo", uploadPeriodo);
      fd.append("nota_maestro", uploadNota);

      const res = await fetch("/api/planificacion/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setUploadErr(data.error || "No se pudo subir el archivo.");
      } else {
        setUploadOpen(false);
        setUploadFile(null);
        setUploadNota("");
        await refreshAll();
      }
    } catch {
      setUploadErr("Error de red subiendo el archivo.");
    } finally {
      setUploading(false);
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewItem) return;
    setSavingReview(true);
    const res = await revisarPlanificacionAction({
      id: reviewItem.id,
      estado: reviewEstado,
      comentario_director: reviewComentario,
    });
    setSavingReview(false);
    if (res.success) {
      setReviewItem(null);
      await refreshAll();
    } else {
      alert(res.error || "Error guardando revisión.");
    }
  };

  const openNuevoCierre = (cursoIdOverride?: string) => {
    const c = cursos.find((x) => x.id === (cursoIdOverride || cursos[0]?.id)) || cursos[0];
    setCierreForm({
      id: undefined,
      curso_id: c?.id || "",
      periodo: "Oct - Dic 2026",
      aula: c?.aula || "",
      horario: c?.horario || "",
      proyecto_cierre: "",
      fecha_realizacion: hoy,
      actividad: "",
      libro: "",
      unidades_proyectadas: "",
      jurado_evaluador: "",
      calificacion_100: "",
      observacion_director: "",
    });
    setCierreModalOpen(true);
  };

  const openEditarCierre = (item: ProyectoCierreRecord) => {
    setCierreForm({
      id: item.id,
      curso_id: item.curso_id,
      periodo: item.periodo,
      aula: item.aula || "",
      horario: item.horario || "",
      proyecto_cierre: item.proyecto_cierre,
      fecha_realizacion: item.fecha_realizacion,
      actividad: item.actividad,
      libro: item.libro,
      unidades_proyectadas: item.unidades_proyectadas,
      jurado_evaluador: item.jurado_evaluador || "",
      calificacion_100: item.calificacion_100 !== null && item.calificacion_100 !== undefined ? String(item.calificacion_100) : "",
      observacion_director: item.observacion_director || "",
    });
    setCierreModalOpen(true);
  };

  const handleSaveCierre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cierreForm.curso_id || !cierreForm.proyecto_cierre.trim()) return;
    setSavingCierre(true);
    const res = await guardarProyectoCierreAction({
      id: cierreForm.id,
      curso_id: cierreForm.curso_id,
      periodo: cierreForm.periodo,
      aula: cierreForm.aula,
      horario: cierreForm.horario,
      proyecto_cierre: cierreForm.proyecto_cierre,
      fecha_realizacion: cierreForm.fecha_realizacion,
      actividad: cierreForm.actividad,
      libro: cierreForm.libro,
      unidades_proyectadas: cierreForm.unidades_proyectadas,
      jurado_evaluador: isDirector ? cierreForm.jurado_evaluador : undefined,
      calificacion_100:
        isDirector && cierreForm.calificacion_100.trim() !== ""
          ? Number(cierreForm.calificacion_100)
          : null,
      observacion_director: isDirector ? cierreForm.observacion_director : undefined,
    });
    setSavingCierre(false);
    if (res.success) {
      setCierreModalOpen(false);
      await refreshAll();
    } else {
      alert(res.error || "Error guardando proyecto de cierre.");
    }
  };

  const selectedCursoCierre = cursos.find((c) => c.id === cierreForm.curso_id);
  const selectedCursoTienePlan = planificaciones.some((p) => p.curso_id === cierreForm.curso_id);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* ================= VISTA EN PANTALLA (Oculta al imprimir) ================= */}
      <div className="print:hidden space-y-6">
        {/* Header limpio */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Planificación &amp; Proyecto de Cierre
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isDirector
                ? "Revisa las planificaciones PDF enviadas por cada docente y evalúa los Closing Projects del trimestre."
                : "Sube tu planificación libre en PDF por sección y registra tu formulario de Closing Project."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex bg-slate-100 p-1 rounded-xl h-9 text-xs font-bold">
              <button
                type="button"
                onClick={() => { setPage(1); setTab("planificacion"); }}
                className={`px-3 h-7 rounded-lg cursor-pointer transition ${
                  tab === "planificacion" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                }`}
              >
                Planificaciones ({planificaciones.length})
              </button>
              <button
                type="button"
                onClick={() => { setPage(1); setTab("cierre"); }}
                className={`px-3 h-7 rounded-lg cursor-pointer transition ${
                  tab === "cierre" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                }`}
              >
                Closing Project ({cierres.length})
              </button>
              {isDirector && (
                <button
                  type="button"
                  onClick={() => { setPage(1); setTab("evaluacion"); }}
                  className={`px-3 h-7 rounded-lg cursor-pointer transition ${
                    tab === "evaluacion" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                  }`}
                >
                  Evaluación Docente ({evaluaciones.length})
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 4 KPIs Ejecutivos */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              {isDirector ? "Cursos Activos" : "Mis Cursos"}
            </span>
            <p className="text-2xl sm:text-3xl font-black text-slate-900">{kpis.totalCursos}</p>
          </div>
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Aprobadas</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">
                {kpis.entregadas} PDF
              </span>
            </div>
            <p className="text-2xl sm:text-3xl font-black text-emerald-700">{kpis.aprobadas}</p>
          </div>
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Por Revisar</span>
              {kpis.ajustes > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-[#990000]">
                  {kpis.ajustes} ajustes
                </span>
              )}
            </div>
            <p className="text-2xl sm:text-3xl font-black text-amber-700">{kpis.pendientes}</p>
          </div>
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#990000] uppercase tracking-wider">Closing Projects</span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">
                {kpis.faltantes} sin PDF
              </span>
            </div>
            <p className="text-2xl sm:text-3xl font-black text-slate-900">{kpis.totalCierres}</p>
          </div>
        </div>

        {/* ================= TAB 1: PLANIFICACIONES PDF ================= */}
        {tab === "planificacion" && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            {/* Barra única h-9 */}
            <div className="px-5 py-4 border-b border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl h-9 text-xs font-bold overflow-x-auto max-w-full">
                  {(
                    [
                      ["TODAS", `Todas (${planificaciones.length})`],
                      ["PENDIENTE", `Pendientes (${kpis.pendientes})`],
                      ["REQUIERE_AJUSTES", `Ajustes (${kpis.ajustes})`],
                      ["APROBADA", `Aprobadas (${kpis.aprobadas})`],
                      ["FALTANTES", `Faltan (${kpis.faltantes})`],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => { setPage(1); setFiltroEstado(val); }}
                      className={`px-2.5 h-7 rounded-lg cursor-pointer transition whitespace-nowrap ${
                        filtroEstado === val ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-60">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[16px]">
                    search
                  </span>
                  <input
                    type="text"
                    value={busqueda}
                    onChange={(e) => { setPage(1); setBusqueda(e.target.value); }}
                    placeholder="Buscar curso o docente..."
                    className="w-full h-9 pl-8 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-slate-400"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={cursos.length === 0}
                onClick={() => {
                  setUploadCursoId(cursos[0]?.id || "");
                  setUploadErr("");
                  setUploadFile(null);
                  setUploadOpen(true);
                }}
                className="px-3.5 h-9 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition whitespace-nowrap shrink-0 self-start xl:self-auto"
              >
                <span className="material-symbols-outlined text-[16px]">upload_file</span>
                <span>Subir Planificación (PDF)</span>
              </button>
            </div>

            {filtroEstado === "FALTANTES" ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase text-slate-400">
                      <th className="py-3 px-5">Curso / Sección</th>
                      <th className="py-3 px-4">Docente</th>
                      <th className="py-3 px-4 text-center">Horario</th>
                      <th className="py-3 px-5 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cursosFaltantesFiltrados.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-10 text-center text-emerald-700 font-bold">
                          {cursosFaltantes.length === 0
                            ? "Todos los cursos tienen su planificación entregada."
                            : "No hay cursos faltantes que coincidan con la búsqueda."}
                        </td>
                      </tr>
                    ) : (
                      cursosFaltantesPaginados.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-5 font-bold text-slate-900">{c.nombre}</td>
                          <td className="py-3.5 px-4 text-slate-700">{c.profesor_nombre}</td>
                          <td className="py-3.5 px-4 text-center text-slate-500">{c.horario || "—"}</td>
                          <td className="py-3.5 px-5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setUploadCursoId(c.id);
                                setUploadErr("");
                                setUploadFile(null);
                                setUploadOpen(true);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-red-50 text-slate-800 hover:text-[#990000] font-bold text-[11px] cursor-pointer transition"
                            >
                              Subir PDF
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                <div className="px-5 py-3 border-t border-slate-100">
                  <PaginationBar
                    page={page}
                    pageSize={PAGE_SIZE}
                    total={cursosFaltantesFiltrados.length}
                    onPageChange={setPage}
                    label="cursos faltantes"
                  />
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase text-slate-400">
                      <th className="py-3 px-5">Curso &amp; Período</th>
                      <th className="py-3 px-4">Docente</th>
                      <th className="py-3 px-4">Archivo PDF</th>
                      <th className="py-3 px-4 text-center">Estado</th>
                      <th className="py-3 px-4">Seguimiento / Comentario</th>
                      <th className="py-3 px-5 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {planificacionesFiltradas.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-400">
                          No hay planificaciones registradas con este filtro.
                        </td>
                      </tr>
                    ) : (
                      planificacionesPaginadas.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-5">
                            <p className="font-bold text-slate-900">{p.curso_nombre}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {p.periodo} · {formatFechaRD(p.created_at)}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 font-medium text-slate-700 whitespace-nowrap">
                            {p.profesor_nombre}
                          </td>
                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              disabled={openingPdfId === p.id}
                              onClick={() => handleOpenPdf(p.id)}
                              className="inline-flex items-center gap-1.5 text-[#990000] hover:underline font-bold cursor-pointer text-left"
                            >
                              <span className="material-symbols-outlined text-[16px]">picture_as_pdf</span>
                              <span className="max-w-[180px] truncate">{p.archivo_nombre}</span>
                            </button>
                            <p className="text-[10px] text-slate-400">{formatBytes(p.archivo_tamano)}</p>
                            {p.nota_maestro && (
                              <p className="text-[11px] text-slate-500 mt-0.5 italic">Nota: {p.nota_maestro}</p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            {p.estado === "APROBADA" ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Aprobada
                              </span>
                            ) : p.estado === "REQUIERE_AJUSTES" ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-[#990000] border border-rose-200">
                                Requiere ajustes
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                Pendiente
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 max-w-[240px]">
                            {p.comentario_director ? (
                              <div>
                                <p className="text-slate-700 font-medium leading-snug">{p.comentario_director}</p>
                                {p.revisado_por && (
                                  <p className="text-[10px] text-slate-400 mt-0.5">
                                    {p.revisado_por} · {formatFechaRD(p.revisado_at)}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenPdf(p.id)}
                                className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 inline-flex items-center justify-center cursor-pointer"
                                title="Ver PDF"
                              >
                                <span className="material-symbols-outlined text-[16px]">visibility</span>
                              </button>
                              {isDirector && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewItem(p);
                                    setReviewEstado(p.estado === "PENDIENTE" ? "APROBADA" : p.estado);
                                    setReviewComentario(p.comentario_director || "");
                                  }}
                                  className="px-2.5 h-8 rounded-lg border border-slate-200 bg-slate-900 hover:bg-black text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  Revisar
                                </button>
                              )}
                              {(isDirector || p.estado !== "APROBADA") && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (confirm("¿Eliminar este PDF de planificación?")) {
                                      const res = await eliminarPlanificacionAction(p.id);
                                      if (!res.success) alert(res.error);
                                      else await refreshAll();
                                    }
                                  }}
                                  className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                                  title="Eliminar"
                                >
                                  <span className="material-symbols-outlined text-[16px]">delete</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                <div className="px-5 py-3 border-t border-slate-100">
                  <PaginationBar
                    page={page}
                    pageSize={PAGE_SIZE}
                    total={planificacionesFiltradas.length}
                    onPageChange={setPage}
                    label="planificaciones"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2: CLOSING PROJECT ================= */}
        {tab === "cierre" && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-72">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[16px]">
                  search
                </span>
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => { setPage(1); setBusqueda(e.target.value); }}
                  placeholder="Buscar proyecto, docente o curso..."
                  className="w-full h-9 pl-8 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {cierresFiltrados.length > 0 && (
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">print</span>
                    <span>Imprimir Fichas</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={cursos.length === 0}
                  onClick={() => openNuevoCierre()}
                  className="px-3.5 h-9 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px]">add</span>
                  <span>Nuevo Closing Project</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase text-slate-400">
                    <th className="py-3 px-5">Docente &amp; Sección</th>
                    <th className="py-3 px-4">Proyecto de Cierre</th>
                    <th className="py-3 px-4 text-center">Libro / Unid.</th>
                    <th className="py-3 px-4 text-center">Alumnos</th>
                    <th className="py-3 px-4 text-center">Planif.</th>
                    <th className="py-3 px-4 text-center">Calif. /100</th>
                    <th className="py-3 px-5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cierresFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        No hay formularios de Closing Project registrados todavía.
                      </td>
                    </tr>
                  ) : (
                    cierresPaginados.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-5">
                          <p className="font-bold text-slate-900">{c.profesor_nombre}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {c.curso_nombre} {c.aula ? `· Aula ${c.aula}` : ""}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {c.periodo} · {c.horario || "—"}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 max-w-[240px]">
                          <p className="font-bold text-slate-900">{c.proyecto_cierre}</p>
                          <p className="text-[11px] text-slate-500 line-clamp-2">{c.actividad}</p>
                          <p className="text-[10px] text-[#990000] font-semibold mt-0.5">
                            Fecha: {c.fecha_realizacion}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <p className="font-bold text-slate-800">{c.libro || "—"}</p>
                          <p className="text-[10px] text-slate-400">Unid: {c.unidades_proyectadas || "—"}</p>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap font-mono">
                          <span className="font-bold text-emerald-700">{c.estudiantes_activos} act</span>
                          <span className="text-slate-300 mx-1">·</span>
                          <span className="font-bold text-slate-500">{c.estudiantes_retirados} ret</span>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              c.entrego_planificacion
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-amber-50 text-amber-800 border-amber-200"
                            }`}
                          >
                            {c.entrego_planificacion ? "Sí" : "No"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          {c.calificacion_100 !== null && c.calificacion_100 !== undefined ? (
                            <div>
                              <span className="font-mono font-black text-slate-900">{c.calificacion_100}/100</span>
                              {c.jurado_evaluador && (
                                <p className="text-[10px] text-slate-400 truncate max-w-[110px] mx-auto">
                                  {c.jurado_evaluador}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">Pendiente</span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditarCierre(c)}
                              className="px-2.5 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[11px] cursor-pointer"
                            >
                              {isDirector ? "Evaluar / Editar" : "Editar"}
                            </button>
                            {isDirector && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (confirm("¿Eliminar este Closing Project?")) {
                                    await eliminarProyectoCierreAction(c.id);
                                    await refreshAll();
                                  }
                                }}
                                className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                                title="Eliminar"
                              >
                                <span className="material-symbols-outlined text-[16px]">delete</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 border-t border-slate-100">
              <PaginationBar
                page={page}
                pageSize={PAGE_SIZE}
                total={cierresFiltrados.length}
                onPageChange={setPage}
                label="proyectos de cierre"
              />
            </div>
          </div>
        )}

        {/* ================= TAB 3: EVALUACIÓN DOCENTE DEL TRIMESTRE (SOLO DIRECTOR) ================= */}
        {tab === "evaluacion" && isDirector && (
          <div className="space-y-4">
            {/* Top 3 Maestros Reconocidos del Trimestre */}
            {top3Evaluaciones.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {top3Evaluaciones.map((ev, i) => (
                  <div
                    key={ev.id}
                    className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-red-50 text-[#990000] border border-red-200">
                        Top #{i + 1} Reconocimiento
                      </span>
                      <p className="font-black text-slate-900 text-sm mt-1 truncate">{ev.profesor_nombre}</p>
                      <p className="text-[11px] text-slate-500 truncate">{ev.trimestre}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-2xl font-black text-[#990000] font-mono leading-none">{ev.total_100}</p>
                      <span className="text-[10px] font-bold text-slate-400">/ 100 pts</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">Evaluación – Maestro del Trimestre</h2>
                  <p className="text-xs text-slate-500">
                    10 criterios (100 pts) · Los 3 puntajes más altos reciben reconocimiento el primer sábado del siguiente trimestre.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {evaluaciones.length > 0 && (
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-3 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">print</span>
                      <span>Imprimir Boletas</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={docentes.length === 0}
                    onClick={openNuevaEval}
                    className="px-3.5 h-9 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[16px]">add</span>
                    <span>Evaluar Maestro</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase text-slate-400">
                      <th className="py-3 px-4 text-center w-12">#</th>
                      <th className="py-3 px-4">Maestro</th>
                      <th className="py-3 px-4">Curso / Trimestre</th>
                      <th className="py-3 px-4 text-center">Calificación</th>
                      <th className="py-3 px-4">Observaciones</th>
                      <th className="py-3 px-5 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {evaluaciones.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-400">
                          Aún no hay evaluaciones docentes registradas para este trimestre.
                        </td>
                      </tr>
                    ) : (
                      evaluacionesPaginadas.map((ev, idx) => {
                        const rank = (page - 1) * PAGE_SIZE + idx;
                        return (
                        <tr key={ev.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-4 text-center font-mono font-bold text-slate-500">
                            {rank < 3 ? (
                              <span className="px-2 py-0.5 rounded-full bg-red-50 text-[#990000] border border-red-200 text-[10px] font-black">
                                #{rank + 1}
                              </span>
                            ) : (
                              rank + 1
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                            {ev.profesor_nombre}
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-medium text-slate-800 max-w-[260px] truncate">{ev.curso_nombre}</p>
                            <p className="text-[10px] text-slate-400">{ev.trimestre}</p>
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <span className="font-mono font-black text-sm text-slate-900">{ev.total_100}</span>
                            <span className="text-[10px] text-slate-400"> / 100</span>
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 max-w-[240px] truncate">
                            {ev.observaciones || "—"}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditarEval(ev)}
                                className="px-2.5 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[11px] cursor-pointer"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (confirm(`¿Eliminar la evaluación de ${ev.profesor_nombre}?`)) {
                                    await eliminarEvaluacionDocenteAction(ev.id);
                                    await refreshAll();
                                  }
                                }}
                                className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                                title="Eliminar"
                              >
                                <span className="material-symbols-outlined text-[16px]">delete</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <div className="px-5 py-3 border-t border-slate-100">
                <PaginationBar
                  page={page}
                  pageSize={PAGE_SIZE}
                  total={evaluaciones.length}
                  onPageChange={setPage}
                  label="evaluaciones"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ================= VISTA IMPRIMIBLE: CLOSING PROJECTS O EVALUACIÓN DOCENTE ================= */}
      <div className="hidden print:block text-slate-900 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
        <style>{`@media print { @page { size: letter portrait; margin: 10mm; } }`}</style>
        {tab === "evaluacion" && isDirector ? (
          <div className="space-y-6">
            {evaluaciones.map((ev, idx) => (
              <section
                key={ev.id}
                style={idx < evaluaciones.length - 1 ? { breakAfter: "page", pageBreakAfter: "always" } : undefined}
                className="space-y-3 text-[11px]"
              >
                <div className="border-b-2 border-[#990000] pb-2.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <img src="/rojo.png" alt="Crossover" className="h-9 w-auto object-contain" />
                    <div>
                      <p className="text-[9px] font-bold uppercase tracking-widest text-slate-500">
                        Centro Educativo Crossover · Instituto
                      </p>
                      <h2 className="text-sm font-black uppercase text-[#990000]">
                        Evaluación – Maestro del Trimestre
                      </h2>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-black text-slate-900">Calificación: {ev.total_100} / 100</p>
                    <p className="text-[10px] text-slate-500">Trimestre: {ev.trimestre}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-300 rounded-md px-3 py-2">
                  <div>
                    <span className="font-bold text-slate-600">Profe: </span>
                    <span className="font-black text-slate-900">{ev.profesor_nombre}</span>
                  </div>
                  <div>
                    <span className="font-bold text-slate-600">Curso: </span>
                    <span className="font-bold text-slate-900">{ev.curso_nombre}</span>
                  </div>
                </div>

                <table className="w-full text-left border-collapse text-[10px] border border-slate-400">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-400 text-[9px] font-bold uppercase">
                      <th className="py-1.5 px-2 border-r border-slate-300">Criterio de Evaluación</th>
                      <th className="py-1.5 px-2 border-r border-slate-300 text-center w-16">Máx.</th>
                      <th className="py-1.5 px-2 text-center w-20">Puntos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300">
                    {CRITERIOS_EVAL_DOCENTE.map((crit) => (
                      <tr key={crit.key}>
                        <td className="py-1.5 px-2 border-r border-slate-300">{crit.label}</td>
                        <td className="py-1.5 px-2 border-r border-slate-300 text-center font-mono">{crit.max} pts</td>
                        <td className="py-1.5 px-2 text-center font-mono font-bold">
                          {(ev as any)[crit.key]}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 font-black">
                      <td className="py-1.5 px-2 border-r border-slate-300 uppercase">Total General</td>
                      <td className="py-1.5 px-2 border-r border-slate-300 text-center font-mono">100 pts</td>
                      <td className="py-1.5 px-2 text-center font-mono text-[#990000]">{ev.total_100} / 100</td>
                    </tr>
                  </tbody>
                </table>

                <div className="space-y-1 text-[9.5px] text-slate-600 border border-slate-200 rounded-md p-2.5 bg-slate-50/70">
                  <p>
                    <strong>Nota 1:</strong> Son 3 profesores a reconocer por trimestre; los 3 con los porcentajes más altos serán reconocidos el primer sábado del inicio del próximo trimestre a las 12:00.
                  </p>
                  <p>
                    <strong>Nota 2:</strong> Los profesores reconocidos se publicarán en el mural de la dirección (opcional) y obtendrán certificado de reconocimiento más reconocimiento metálico.
                  </p>
                </div>

                <div className="border border-slate-300 rounded-md p-2.5 min-h-[54px]">
                  <span className="font-bold text-slate-600 text-[10px] uppercase block mb-1">Observaciones:</span>
                  <p className="text-[10.5px] text-slate-900">{ev.observaciones || "—"}</p>
                </div>

                <div className="pt-10 flex justify-end">
                  <div className="w-64 text-center">
                    <div className="border-t border-slate-800 pt-1.5 font-bold text-slate-900">
                      {ev.director_nombre || "Dirección"}
                    </div>
                    <p className="text-[9px] text-slate-500 uppercase tracking-wider">Director</p>
                  </div>
                </div>
              </section>
            ))}
          </div>
        ) : (
        <div className="space-y-5">
          {cierresFiltrados.map((c) => (
            <div
              key={c.id}
              className="border border-slate-300 rounded-lg p-4 space-y-2.5 text-[11px] break-inside-avoid"
            >
              <div className="flex items-center justify-between border-b-2 border-[#990000] pb-2 gap-4">
                <div className="flex items-center gap-2.5">
                  <img src="/rojo.png" alt="Crossover Institute" className="h-7 w-auto object-contain" />
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                    Institute
                  </span>
                </div>
                <div className="text-right">
                  <span className="font-bold text-slate-600">Closing project · Período: </span>
                  <span className="font-black text-slate-900 underline decoration-slate-400 underline-offset-4">
                    {c.periodo}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-5">
                  <span className="font-bold text-slate-600">Prof: </span>
                  <span className="font-bold text-slate-900">{c.profesor_nombre}</span>
                </div>
                <div className="col-span-3">
                  <span className="font-bold text-slate-600">Aula: </span>
                  <span className="font-bold text-slate-900">{c.aula || "—"}</span>
                </div>
                <div className="col-span-4">
                  <span className="font-bold text-slate-600">Horario: </span>
                  <span className="font-bold text-slate-900">{c.horario || "—"}</span>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-8">
                  <span className="font-bold text-slate-600">Proyecto de cierre: </span>
                  <span className="font-bold text-slate-900">{c.proyecto_cierre}</span>
                </div>
                <div className="col-span-4">
                  <span className="font-bold text-slate-600">Fecha de realización: </span>
                  <span className="font-bold text-slate-900">{c.fecha_realizacion}</span>
                </div>
              </div>

              <div>
                <span className="font-bold text-slate-600">Actividad: </span>
                <span className="text-slate-900">{c.actividad}</span>
              </div>

              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-3">
                  <span className="font-bold text-slate-600">Libro: </span>
                  <span className="font-bold text-slate-900">{c.libro || "—"}</span>
                </div>
                <div className="col-span-3">
                  <span className="font-bold text-slate-600">Unid. proyectadas: </span>
                  <span className="font-bold text-slate-900">{c.unidades_proyectadas || "—"}</span>
                </div>
                <div className="col-span-3">
                  <span className="font-bold text-slate-600">Estud. activos: </span>
                  <span className="font-bold text-slate-900">{c.estudiantes_activos}</span>
                </div>
                <div className="col-span-3">
                  <span className="font-bold text-slate-600">Retirados: </span>
                  <span className="font-bold text-slate-900">{c.estudiantes_retirados}</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <div>
                  <span className="font-bold text-slate-600">¿Entregó planificación del trimestre? </span>
                  <span className="font-black text-slate-900">
                    {c.entrego_planificacion ? "Sí" : "No"}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-4 pt-2 border-t border-slate-200">
                <div className="col-span-8">
                  <span className="font-bold text-slate-600">Jurado evaluador: </span>
                  <span className="font-bold text-slate-900">
                    {c.jurado_evaluador || "______________________________"}
                  </span>
                </div>
                <div className="col-span-4 text-right">
                  <span className="font-bold text-slate-600">Calificación de 100: </span>
                  <span className="font-black text-[#990000]">
                    {c.calificacion_100 !== null && c.calificacion_100 !== undefined
                      ? `${c.calificacion_100} / 100`
                      : "________"}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
        )}
      </div>

      {/* ================= MODAL EVALUACIÓN DOCENTE (SOLO DIRECTOR) ================= */}
      {evalModalOpen && isDirector && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveEval} className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  Evaluación – Maestro del Trimestre
                </h3>
                <p className="text-xs text-slate-500">10 criterios oficiales · Suma automática sobre 100 puntos</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="px-3 py-1 rounded-xl bg-red-50 border border-red-200 font-mono font-black text-sm text-[#990000]">
                  {Math.round(evalTotalLive * 10) / 10} / 100
                </span>
                <button type="button" onClick={() => setEvalModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Maestro *</label>
                <select
                  required
                  value={evalForm.profesor_id}
                  onChange={(e) => {
                    const d = docentes.find((x) => x.id === e.target.value);
                    setEvalForm({
                      ...evalForm,
                      profesor_id: e.target.value,
                      profesor_nombre: d?.nombre || "",
                      curso_nombre: d?.cursosTexto || "Instituto",
                    });
                  }}
                  className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900"
                >
                  {docentes.map((d) => (
                    <option key={d.id} value={d.id}>{d.nombre}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Curso(s)</label>
                <input
                  type="text"
                  value={evalForm.curso_nombre}
                  onChange={(e) => setEvalForm({ ...evalForm, curso_nombre: e.target.value })}
                  className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Trimestre *</label>
                <input
                  type="text"
                  required
                  value={evalForm.trimestre}
                  onChange={(e) => setEvalForm({ ...evalForm, trimestre: e.target.value })}
                  placeholder="07/01 al 28/03/2026"
                  className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
            </div>

            {selectedDocenteEval && (
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                <span>
                  Referencia del sistema: <strong className="text-emerald-700">{selectedDocenteEval.activos} activos</strong> ·{" "}
                  <strong>{selectedDocenteEval.retirados} retirados</strong>
                </span>
                <span>
                  Planificación PDF:{" "}
                  <strong className={selectedDocenteEval.tienePlanificacion ? "text-emerald-700" : "text-amber-700"}>
                    {selectedDocenteEval.tienePlanificacion ? "Entregada" : "Pendiente"}
                  </strong>
                </span>
              </div>
            )}

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-[42vh] overflow-y-auto">
              {CRITERIOS_EVAL_DOCENTE.map((crit, idx) => (
                <div key={crit.key} className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white">
                  <div className="text-xs text-slate-800 font-medium">
                    <span className="font-mono font-bold text-slate-400 mr-1.5">{idx + 1}.</span>
                    {crit.label}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min="0"
                      max={crit.max}
                      step="0.5"
                      value={(evalForm as any)[crit.key]}
                      onChange={(e) =>
                        setEvalForm({
                          ...evalForm,
                          [crit.key]: Math.min(crit.max, Math.max(0, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-16 h-8 text-center rounded-lg border border-slate-200 bg-slate-50 font-mono font-black text-xs text-slate-900"
                    />
                    <span className="text-[11px] font-mono text-slate-400 w-10">/{crit.max}</span>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Observaciones</label>
              <textarea
                rows={2}
                value={evalForm.observaciones}
                onChange={(e) => setEvalForm({ ...evalForm, observaciones: e.target.value })}
                placeholder="Observaciones del Director sobre el desempeño del trimestre..."
                className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEvalModalOpen(false)}
                className="px-4 h-9 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingEval}
                className="px-4 h-9 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingEval ? "Guardando..." : "Guardar Evaluación"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= MODAL SUBIR PDF PLANIFICACIÓN ================= */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleUploadSubmit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">Subir Planificación (PDF)</h3>
                <p className="text-xs text-slate-500">Formato libre · Solo PDF genuino · Máx. 4 MB</p>
              </div>
              <button type="button" onClick={() => setUploadOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Curso / Sección *</label>
              <select
                required
                value={uploadCursoId}
                onChange={(e) => setUploadCursoId(e.target.value)}
                className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800"
              >
                {cursos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre} {isDirector ? `· ${c.profesor_nombre}` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Período / Trimestre *</label>
              <input
                type="text"
                required
                value={uploadPeriodo}
                onChange={(e) => setUploadPeriodo(e.target.value)}
                placeholder="Ej: Oct - Dic 2026"
                className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Archivo PDF *</label>
              <input
                type="file"
                accept="application/pdf,.pdf"
                required
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-red-50 file:text-[#990000] hover:file:bg-red-100 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nota opcional para Dirección</label>
              <input
                type="text"
                value={uploadNota}
                onChange={(e) => setUploadNota(e.target.value)}
                placeholder="Ej: Planificación unidades 1 a 6"
                className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800"
              />
            </div>

            {uploadErr && (
              <p className="text-xs font-bold text-[#990000] bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                {uploadErr}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="px-4 h-9 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="px-4 h-9 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {uploading ? "Subiendo..." : "Subir PDF"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= MODAL REVISIÓN DEL DIRECTOR ================= */}
      {reviewItem && isDirector && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveReview} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">Revisar Planificación</h3>
                <p className="text-xs text-slate-500">
                  {reviewItem.profesor_nombre} · {reviewItem.curso_nombre}
                </p>
              </div>
              <button type="button" onClick={() => setReviewItem(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Estado de revisión</label>
              <select
                value={reviewEstado}
                onChange={(e) => setReviewEstado(e.target.value as EstadoPlanificacion)}
                className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900"
              >
                <option value="APROBADA">Aprobada</option>
                <option value="REQUIERE_AJUSTES">Requiere ajustes</option>
                <option value="PENDIENTE">Pendiente</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Comentario formal / Seguimiento (visible para el maestro)
              </label>
              <textarea
                rows={3}
                value={reviewComentario}
                onChange={(e) => setReviewComentario(e.target.value)}
                placeholder="Ej: Aprobada. / Falta detallar práctica de Unidad 5."
                className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewItem(null)}
                className="px-4 h-9 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingReview}
                className="px-4 h-9 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingReview ? "Guardando..." : "Guardar Revisión"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= MODAL CLOSING PROJECT ================= */}
      {cierreModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveCierre} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {cierreForm.id ? "Closing Project · Editar / Evaluar" : "Registrar Closing Project"}
                </h3>
                <p className="text-xs text-slate-500">Formulario oficial de proyecto de cierre de Crossover Institute</p>
              </div>
              <button type="button" onClick={() => setCierreModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Curso / Sección *</label>
              <select
                required
                disabled={Boolean(cierreForm.id)}
                value={cierreForm.curso_id}
                onChange={(e) => {
                  const found = cursos.find((c) => c.id === e.target.value);
                  setCierreForm({
                    ...cierreForm,
                    curso_id: e.target.value,
                    aula: found?.aula || cierreForm.aula,
                    horario: found?.horario || cierreForm.horario,
                  });
                }}
                className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900"
              >
                {cursos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre} {isDirector ? `· ${c.profesor_nombre}` : ""}
                  </option>
                ))}
              </select>
            </div>

            {/* Datos automáticos del sistema */}
            {selectedCursoCierre && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span>
                  Activos: <strong className="text-emerald-700">{selectedCursoCierre.activos}</strong> · Retirados:{" "}
                  <strong className="text-slate-700">{selectedCursoCierre.retirados}</strong>
                </span>
                <span>
                  ¿Entregó planificación?:{" "}
                  <strong className={selectedCursoTienePlan ? "text-emerald-700" : "text-amber-700"}>
                    {selectedCursoTienePlan ? "Sí (automático)" : "No todavía"}
                  </strong>
                </span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Período *</label>
                <input
                  type="text"
                  required
                  value={cierreForm.periodo}
                  onChange={(e) => setCierreForm({ ...cierreForm, periodo: e.target.value })}
                  placeholder="Oct - Dic"
                  className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Aula</label>
                <input
                  type="text"
                  value={cierreForm.aula}
                  onChange={(e) => setCierreForm({ ...cierreForm, aula: e.target.value })}
                  placeholder="303"
                  className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Horario</label>
                <input
                  type="text"
                  value={cierreForm.horario}
                  onChange={(e) => setCierreForm({ ...cierreForm, horario: e.target.value })}
                  placeholder="8:30 - 12:00"
                  className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Proyecto de cierre *</label>
                <input
                  type="text"
                  required
                  value={cierreForm.proyecto_cierre}
                  onChange={(e) => setCierreForm({ ...cierreForm, proyecto_cierre: e.target.value })}
                  placeholder="Ej: Knowledge Challenge"
                  className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Fecha de realización *</label>
                <input
                  type="date"
                  required
                  value={cierreForm.fecha_realizacion}
                  onChange={(e) => setCierreForm({ ...cierreForm, fecha_realizacion: e.target.value })}
                  className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Actividad *</label>
              <input
                type="text"
                required
                value={cierreForm.actividad}
                onChange={(e) => setCierreForm({ ...cierreForm, actividad: e.target.value })}
                placeholder="Ej: Competencia grupal de conocimiento"
                className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Libro</label>
                <input
                  type="text"
                  value={cierreForm.libro}
                  onChange={(e) => setCierreForm({ ...cierreForm, libro: e.target.value })}
                  placeholder="Ej: BI3 / BK2"
                  className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Unidades proyectadas</label>
                <input
                  type="text"
                  value={cierreForm.unidades_proyectadas}
                  onChange={(e) => setCierreForm({ ...cierreForm, unidades_proyectadas: e.target.value })}
                  placeholder="Ej: 6 ó 5-6"
                  className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
            </div>

            {/* Sección exclusiva de evaluación del Director */}
            {isDirector && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <p className="text-[11px] font-black uppercase tracking-wider text-[#990000]">
                  Evaluación de Dirección
                </p>
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Jurado evaluador</label>
                    <input
                      type="text"
                      value={cierreForm.jurado_evaluador}
                      onChange={(e) => setCierreForm({ ...cierreForm, jurado_evaluador: e.target.value })}
                      placeholder="Nombre del jurado"
                      className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Calif. /100</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={cierreForm.calificacion_100}
                      onChange={(e) => setCierreForm({ ...cierreForm, calificacion_100: e.target.value })}
                      placeholder="95"
                      className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-center"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Observación de Dirección</label>
                  <input
                    type="text"
                    value={cierreForm.observacion_director}
                    onChange={(e) => setCierreForm({ ...cierreForm, observacion_director: e.target.value })}
                    placeholder="Comentario opcional del cierre"
                    className="w-full px-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCierreModalOpen(false)}
                className="px-4 h-9 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingCierre}
                className="px-4 h-9 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingCierre ? "Guardando..." : "Guardar"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
