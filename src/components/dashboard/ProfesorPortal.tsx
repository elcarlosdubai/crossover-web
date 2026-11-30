"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  getResumenCursosDocente,
  getDetalleCursoDocente,
  guardarAsistenciaDocente,
  guardarCalificacionesDocente,
  getObservacionesDocente,
  agregarObservacionDocente,
  solicitarSeguimientoRecepcion,
} from "@/app/actions/docente";
import {
  getSabanaAsistenciaCurso,
  guardarSabanaAsistencia,
} from "@/app/actions/asistencia";
import { getExpedienteCompletoEstudiante } from "@/app/actions/estudiantes";
import { getTodayRD } from "@/lib/dateRD";
import PaginationBar from "@/components/ui/PaginationBar";

interface ProfesorPortalProps {
  userEmail: string;
  userName: string;
  userRole: string;
  initialCursos?: any[];
}

function getNearestValidClassDate(diasSemana?: number[], baseIso?: string): string {
  const base = baseIso || getTodayRD();
  if (!Array.isArray(diasSemana) || diasSemana.length === 0) return base;
  const [y, m, d] = base.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  for (let offset = 0; offset < 7; offset++) {
    const check = new Date(dt.getTime() - offset * 86400000);
    if (diasSemana.includes(check.getUTCDay())) {
      return check.toISOString().slice(0, 10);
    }
  }
  return base;
}

function isDateValidForCurso(fechaIso: string, diasSemana?: number[]): boolean {
  if (!Array.isArray(diasSemana) || diasSemana.length === 0) return true;
  const [y, m, d] = fechaIso.split("-").map(Number);
  if (!y || !m || !d) return true;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return diasSemana.includes(dt.getUTCDay());
}

function toMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const [h, m] = timeStr.split(":").map(Number);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function pickBestCursoForNow(list: any[], todayDayNum: number): any {
  if (!list || list.length === 0) return null;
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const todayCursos = list.filter(
    (c: any) => Array.isArray(c.dias_semana) && c.dias_semana.includes(todayDayNum)
  );
  if (todayCursos.length === 0) return list[0];

  // 1. En curso ahora (con 15 min de margen antes)
  const inProgress = todayCursos.find((c: any) => {
    const start = toMinutes(c.hora_inicio);
    const end = toMinutes(c.hora_fin);
    if (start === null || end === null) return false;
    return nowMins >= start - 15 && nowMins <= end;
  });
  if (inProgress) return inProgress;

  // 2. Próximo en empezar hoy
  const upcoming = todayCursos
    .map((c: any) => ({ c, start: toMinutes(c.hora_inicio) }))
    .filter((x) => x.start !== null && x.start >= nowMins)
    .sort((a, b) => (a.start as number) - (b.start as number));
  if (upcoming.length > 0) return upcoming[0].c;

  // 3. Cualquiera de hoy
  return todayCursos[0];
}

type EstadoAsistencia = "PRESENTE" | "TARDANZA" | "AUSENTE" | "EXCUSADO";
type MainTab = "asistencia" | "sabana" | "notas" | "estudiantes";
type ExpedienteTab = "resumen" | "calificaciones" | "asistencia";

const DIAS_NOMBRE = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

function getInitials(name: string) {
  const parts = (name || "CR").trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "CR";
}

function formatDias(diasSemana?: number[]) {
  if (!Array.isArray(diasSemana) || diasSemana.length === 0) return "Horario regular";
  return diasSemana.map((d) => DIAS_NOMBRE[d]?.slice(0, 3) || "").filter(Boolean).join(", ");
}

export default function ProfesorPortal({ userEmail, userName, userRole, initialCursos }: ProfesorPortalProps) {
  const todayDayNum = new Date().getDay();
  const todayIso = getTodayRD();

  // Cursos del profesor
  const [cursos, setCursos] = useState<any[]>(initialCursos || []);
  const [loadingCursos, setLoadingCursos] = useState(!(initialCursos && initialCursos.length > 0));
  const [activeCursoId, setActiveCursoId] = useState<string | null>(null);

  // Pestaña principal activa
  const [mainTab, setMainTab] = useState<MainTab>("asistencia");

  // Detalle del curso activo
  const [cursoDetalle, setCursoDetalle] = useState<any>(null);
  const [estudiantes, setEstudiantes] = useState<any[]>([]);
  const [asistenciaResumen, setAsistenciaResumen] = useState<Record<string, { total: number; presentes: number; pct: number }>>({});
  const [loadingDetalle, setLoadingDetalle] = useState(false);

  // Pase de lista
  const [listaFecha, setListaFecha] = useState(todayIso);
  const [asistenciaMap, setAsistenciaMap] = useState<Record<string, { estado: EstadoAsistencia; obs: string }>>({});
  const [savingLista, setSavingLista] = useState(false);

  // Sábana mensual
  const nowDate = new Date();
  const [sabanaMes, setSabanaMes] = useState(nowDate.getMonth() + 1);
  const [sabanaAnio, setSabanaAnio] = useState(nowDate.getFullYear());
  const [sabanaData, setSabanaData] = useState<any>(null);
  const [loadingSabana, setLoadingSabana] = useState(false);
  const [sabanaEdit, setSabanaEdit] = useState<{
    estudianteId: string;
    estudianteNombre: string;
    fecha: string;
    estado: EstadoAsistencia;
    obs: string;
  } | null>(null);

  // Calificaciones
  const [activePeriodo, setActivePeriodo] = useState(1);
  const [notasDraft, setNotasDraft] = useState<Record<string, Record<string, number>>>({});
  const [savingNotas, setSavingNotas] = useState(false);
  const [soloPresentesNotas, setSoloPresentesNotas] = useState(false);

  // Buscador y paginación en las listas del aula
  const [searchStudent, setSearchStudent] = useState("");
  const [studentPage, setStudentPage] = useState(1);
  const PAGE_SIZE_AULA = 15;

  // Modal Expediente 360 Completo (Idéntico al Gestor de Estudiantes del sistema)
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [expedienteData, setExpedienteData] = useState<any>(null);
  const [loadingExpediente, setLoadingExpediente] = useState(false);
  const [activeExpTab, setActiveExpTab] = useState<ExpedienteTab>("resumen");
  const [newObsText, setNewObsText] = useState("");
  const [savingObs, setSavingObs] = useState(false);

  // Modal Aviso a Recepción
  const [avisoModalOpen, setAvisoModalOpen] = useState(false);
  const [avisoMotivo, setAvisoMotivo] = useState("");
  const [avisoEstudianteId, setAvisoEstudianteId] = useState<string | null>(null);
  const [savingAviso, setSavingAviso] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<{ id: number; msg: string; type: "success" | "error" | "info" }[]>([]);
  const showToast = (msg: string, type: "success" | "error" | "info" = "success") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3500);
  };

  // Cargar lista de cursos asignados al docente
  const loadCursos = async () => {
    let data = initialCursos && initialCursos.length > 0 ? initialCursos : null;
    if (!data) {
      setLoadingCursos(true);
      data = await getResumenCursosDocente(userEmail, userRole);
      setCursos(data || []);
    }

    if (data && data.length > 0) {
      // Priorizar el curso por día y hora actual
      const targetCurso = pickBestCursoForNow(data, todayDayNum) || data[0];
      const targetFecha = getNearestValidClassDate(targetCurso.dias_semana, todayIso);
      setActiveCursoId(targetCurso.id);
      setListaFecha(targetFecha);
      await loadCursoDetalleAndSabana(targetCurso.id, targetFecha, sabanaAnio, sabanaMes);
    }
    setLoadingCursos(false);
  };

  useEffect(() => {
    loadCursos();
  }, [userEmail, userRole]);

  // Cargar estudiantes, asistencias y notas de un curso (sin bloquear por sábana mensual)
  const loadCursoDetalleAndSabana = async (cursoId: string, fecha: string, anio: number, mes: number) => {
    setLoadingDetalle(true);
    setLoadingSabana(true);

    // Disparar sábana en paralelo sin bloquear la vista principal del aula
    const sabanaPromise = getSabanaAsistenciaCurso(cursoId, anio, mes).then((sabanaRes) => {
      if (sabanaRes?.success) {
        setSabanaData(sabanaRes);
      } else {
        setSabanaData(null);
      }
      setLoadingSabana(false);
    });

    const detalleRes = await getDetalleCursoDocente(cursoId, fecha);

    if (detalleRes) {
      setCursoDetalle(detalleRes.curso);
      setEstudiantes(detalleRes.estudiantes || []);
      setAsistenciaResumen((detalleRes as any).asistenciaResumen || {});

      const nextMap: Record<string, { estado: EstadoAsistencia; obs: string }> = {};
      (detalleRes.estudiantes || []).forEach((est: any) => {
        const match = (detalleRes.asistenciasHoy || []).find((a: any) => a.estudiante_id === est.id);
        nextMap[est.id] = {
          estado: (match?.estado as EstadoAsistencia) || "PRESENTE",
          obs: match?.observaciones || "",
        };
      });
      setAsistenciaMap(nextMap);

      // Mapear notas existentes por periodo
      const nDraft: Record<string, Record<string, number>> = {};
      (detalleRes.calificaciones || []).forEach((cal: any) => {
        const p = cal.periodo || 1;
        const key = `${cal.estudiante_id}::${p}`;
        if (!nDraft[key]) nDraft[key] = {};
        const val = cal.nota !== undefined && cal.nota !== null ? Number(cal.nota) : Number(cal.calificacion || 0);
        nDraft[key][cal.criterio_id] = val;
      });
      setNotasDraft(nDraft);
    }

    setLoadingDetalle(false);
    void sabanaPromise;
  };

  const handleChangeCurso = async (newCursoId: string) => {
    setActiveCursoId(newCursoId);
    const chosen = cursos.find((c: any) => c.id === newCursoId);
    const targetFecha = getNearestValidClassDate(chosen?.dias_semana, todayIso);
    setListaFecha(targetFecha);
    setStudentPage(1);
    await loadCursoDetalleAndSabana(newCursoId, targetFecha, sabanaAnio, sabanaMes);
  };

  const handleListaFechaChange = async (newDate: string) => {
    setListaFecha(newDate);
    if (activeCursoId) {
      const res = await getDetalleCursoDocente(activeCursoId, newDate);
      if (res) {
        const nextMap: Record<string, { estado: EstadoAsistencia; obs: string }> = {};
        (res.estudiantes || []).forEach((est: any) => {
          const match = (res.asistenciasHoy || []).find((a: any) => a.estudiante_id === est.id);
          nextMap[est.id] = {
            estado: (match?.estado as EstadoAsistencia) || "PRESENTE",
            obs: match?.observaciones || "",
          };
        });
        setAsistenciaMap(nextMap);
        showToast(`Lista cargada para ${newDate}`, "info");
      }
    }
  };

  // Marcar todos presentes
  const handleMarkAllPresent = () => {
    setAsistenciaMap((prev) => {
      const next: Record<string, { estado: EstadoAsistencia; obs: string }> = {};
      Object.keys(prev).forEach((id) => {
        next[id] = { estado: "PRESENTE", obs: "" };
      });
      return next;
    });
    showToast("Todos marcados como Presente", "info");
  };

  // Guardar lista y notificar a recepción
  const handleSaveAttendance = async () => {
    if (!activeCursoId) return;
    setSavingLista(true);
    const payload = estudiantes.map((est) => ({
      estudiante_id: est.id,
      estado: asistenciaMap[est.id]?.estado || "PRESENTE",
      observaciones: asistenciaMap[est.id]?.obs || undefined,
    }));

    const res = await guardarAsistenciaDocente(activeCursoId, listaFecha, payload);
    setSavingLista(false);
    if (res.success) {
      const aus = payload.filter((p) => p.estado === "AUSENTE").length;
      showToast(
        aus > 0
          ? `Lista guardada (${listaFecha}). ${aus} ausencia(s) enviadas a Recepción.`
          : `Lista de ${cursoDetalle?.nombre || "curso"} guardada con éxito.`,
        "success"
      );
      if (activeCursoId) {
        const sRes = await getSabanaAsistenciaCurso(activeCursoId, sabanaAnio, sabanaMes);
        if (sRes?.success) setSabanaData(sRes);
      }
    } else {
      showToast(res.error || "Error guardando asistencia", "error");
    }
  };

  // Guardar celda en sábana
  const handleSaveSabanaCell = async () => {
    if (!sabanaEdit || !activeCursoId) return;
    const res = await guardarSabanaAsistencia(activeCursoId, [
      {
        estudiante_id: sabanaEdit.estudianteId,
        fecha: sabanaEdit.fecha,
        estado: sabanaEdit.estado,
        observaciones: sabanaEdit.obs || undefined,
      },
    ]);
    if (res.success) {
      showToast(`Asistencia de ${sabanaEdit.estudianteNombre} (${sabanaEdit.fecha}) actualizada.`, "success");
      setSabanaEdit(null);
      const sRes = await getSabanaAsistenciaCurso(activeCursoId, sabanaAnio, sabanaMes);
      if (sRes?.success) setSabanaData(sRes);
    } else {
      showToast(res.error || "No se pudo actualizar la celda", "error");
    }
  };

  const exportSabanaCSV = () => {
    if (!sabanaData) return;
    const headers = ["Matricula", "Estudiante", ...sabanaData.fechasClase, "Faltas", "% Asistencia"];
    const rows = (sabanaData.estudiantes || []).map((est: any) => {
      const cols = sabanaData.fechasClase.map((f: string) => est.registros[f]?.estado || "PENDIENTE");
      return [
        est.matricula,
        `"${est.nombres} ${est.apellidos}"`,
        ...cols,
        est.resumen?.ausentes || 0,
        `${est.resumen?.porcentaje ?? 100}%`,
      ].join(",");
    });
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sabana-${cursoDetalle?.nombre || "curso"}.csv`;
    a.click();
    showToast("Sábana descargada en CSV.", "success");
  };

  // Cálculos de notas y asistencia histórica unificada con el Director
  const getStudentAsistenciaPct = (estId: string) => {
    if (asistenciaResumen[estId]) {
      return asistenciaResumen[estId].pct;
    }
    const match = (sabanaData?.estudiantes || []).find((s: any) => s.id === estId);
    return match?.resumen?.porcentaje ?? 100;
  };

  const calcAutoAsistenciaPts = (estId: string, porcentaje: number) => {
    const pct = getStudentAsistenciaPct(estId);
    return Math.round((pct / 100) * porcentaje);
  };

  const calcStudentTotal = (estId: string, periodo: number) => {
    const criterios = cursoDetalle?.criterios || [];
    const draft = notasDraft[`${estId}::${periodo}`] || {};
    let total = 0;
    criterios.forEach((cr: any) => {
      if (cr.es_asistencia_automatica) {
        total += calcAutoAsistenciaPts(estId, Number(cr.porcentaje) || 0);
      } else {
        total += Number(draft[cr.id] || 0);
      }
    });
    return Math.round(total);
  };

  const handleGradeChange = (estId: string, criterioId: string, rawVal: string, maxPts: number) => {
    let val = parseFloat(rawVal);
    if (isNaN(val)) val = 0;
    if (val < 0) val = 0;
    if (val > maxPts) val = maxPts;

    const key = `${estId}::${activePeriodo}`;
    setNotasDraft((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [criterioId]: val,
      },
    }));
  };

  const handleSaveGrades = async () => {
    if (!cursoDetalle) return;
    setSavingNotas(true);
    const criteriosManuales = (cursoDetalle.criterios || []).filter((c: any) => !c.es_asistencia_automatica);
    const payload: { estudiante_id: string; criterio_id: string; calificacion: number; periodo: number }[] = [];

    estudiantes.forEach((est) => {
      const draft = notasDraft[`${est.id}::${activePeriodo}`] || {};
      criteriosManuales.forEach((cr: any) => {
        if (draft[cr.id] !== undefined) {
          payload.push({
            estudiante_id: est.id,
            criterio_id: cr.id,
            calificacion: Number(draft[cr.id]),
            periodo: activePeriodo,
          });
        }
      });
    });

    if (payload.length === 0) {
      setSavingNotas(false);
      showToast("No hay notas modificadas para guardar.", "info");
      return;
    }

    const res = await guardarCalificacionesDocente(payload);
    setSavingNotas(false);
    if (res.success) {
      showToast(`Calificaciones del período ${activePeriodo} guardadas con éxito.`, "success");
    } else {
      showToast(res.error || "Error guardando calificaciones", "error");
    }
  };

  // Abrir Expediente 360 Oficial del Estudiante
  const handleAbrirExpediente = async (estId: string) => {
    setSelectedStudentId(estId);
    setActiveExpTab("resumen");
    setLoadingExpediente(true);
    const res = await getExpedienteCompletoEstudiante(estId);
    setExpedienteData(res);
    setLoadingExpediente(false);
  };

  const handleAddObservation = async () => {
    if (!selectedStudentId || !newObsText.trim() || !expedienteData?.estudiante) return;
    setSavingObs(true);
    const est = expedienteData.estudiante;
    const nombreEst = `${est.nombres} ${est.apellidos}`.trim();
    const res = await agregarObservacionDocente(selectedStudentId, nombreEst, userName, newObsText.trim());
    setSavingObs(false);
    if (res.success) {
      setNewObsText("");
      const updated = await getExpedienteCompletoEstudiante(selectedStudentId);
      setExpedienteData(updated);
      showToast("Observación guardada en el expediente oficial.", "success");
    } else {
      showToast(res.error || "Error guardando observación", "error");
    }
  };

  // Enviar Aviso a Recepción
  const handleEnviarAviso = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!avisoMotivo.trim()) {
      showToast("Por favor escribe el recado o motivo para recepción.", "error");
      return;
    }
    setSavingAviso(true);

    let estNombre = "General del Aula";
    let tutorTel = "";
    if (avisoEstudianteId) {
      const match = estudiantes.find((e) => e.id === avisoEstudianteId) || expedienteData?.estudiante;
      if (match) {
        estNombre = `${match.nombres} ${match.apellidos}`.trim();
        tutorTel = match.tutor_telefono || "";
      }
    }

    const res = await solicitarSeguimientoRecepcion(
      cursoDetalle?.nombre || "Aula",
      estNombre,
      tutorTel,
      userName,
      avisoMotivo.trim()
    );

    setSavingAviso(false);
    if (res.success) {
      showToast("Aviso enviado a la bandeja de Recepción en vivo.", "success");
      setAvisoModalOpen(false);
      setAvisoMotivo("");
      setAvisoEstudianteId(null);
    } else {
      showToast(res.error || "Error al enviar aviso a recepción", "error");
    }
  };

  // KPIs calculados
  const presentesCount = useMemo(() => {
    return estudiantes.filter((e) => asistenciaMap[e.id]?.estado === "PRESENTE").length;
  }, [estudiantes, asistenciaMap]);

  const ausentesCount = useMemo(() => {
    return estudiantes.filter((e) => asistenciaMap[e.id]?.estado === "AUSENTE").length;
  }, [estudiantes, asistenciaMap]);

  const asistenciaPct = estudiantes.length > 0 ? Math.round((presentesCount / estudiantes.length) * 100) : 100;

  const gradesSummary = useMemo(() => {
    if (estudiantes.length === 0) return { avg: 0, aprobados: 0, riesgo: 0 };
    const totals = estudiantes.map((e) => calcStudentTotal(e.id, activePeriodo));
    const avg = Math.round(totals.reduce((a, b) => a + b, 0) / totals.length);
    const aprobados = totals.filter((t) => t >= 70).length;
    return { avg, aprobados, riesgo: totals.length - aprobados };
  }, [estudiantes, notasDraft, activePeriodo, sabanaData, cursoDetalle]);

  const periodosList = useMemo(() => {
    const total = Number(cursoDetalle?.total_periodos) || 3;
    const nombres = Array.isArray(cursoDetalle?.nombres_periodos) ? cursoDetalle.nombres_periodos : [];
    return Array.from({ length: total }, (_, idx) => ({
      num: idx + 1,
      label: nombres[idx] || `Período ${idx + 1}`,
    }));
  }, [cursoDetalle]);

  const filteredStudents = useMemo(() => {
    const q = searchStudent.toLowerCase().trim();
    return estudiantes.filter((est) => {
      if (mainTab === "notas" && soloPresentesNotas) {
        const estado = asistenciaMap[est.id]?.estado;
        if (estado !== "PRESENTE") return false;
      }
      if (!q) return true;
      const fullName = `${est.nombres} ${est.apellidos} ${est.matricula || ""}`.toLowerCase();
      return fullName.includes(q);
    });
  }, [estudiantes, searchStudent, mainTab, soloPresentesNotas, asistenciaMap]);

  const paginatedStudents = useMemo(() => {
    const start = (studentPage - 1) * PAGE_SIZE_AULA;
    return filteredStudents.slice(start, start + PAGE_SIZE_AULA);
  }, [filteredStudents, studentPage]);

  return (
    <div className="w-full max-w-7xl mx-auto space-y-4 sm:space-y-6 pb-12">
      {/* TOASTS */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-2xl shadow-lg border text-xs font-bold flex items-center gap-2 ${
              t.type === "error"
                ? "bg-red-50 border-red-200 text-red-800"
                : t.type === "info"
                ? "bg-slate-900 border-slate-800 text-white"
                : "bg-emerald-50 border-emerald-200 text-emerald-900"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">
              {t.type === "error" ? "error" : "check_circle"}
            </span>
            <span>{t.msg}</span>
          </div>
        ))}
      </div>

      {/* TOP HEADER LIMPIO Y DIRECTO AL GRUPO (SIN TEXTOS DE RELLENO) */}
      <header className="bg-white border border-slate-200/80 rounded-2xl sm:rounded-3xl shadow-xs px-4 sm:px-6 py-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#990000] via-red-600 to-rose-500 text-white flex items-center justify-center font-black text-lg shadow-md shadow-red-900/20 shrink-0">
              C
            </div>
            
            {/* Selector de Aula / Curso Directo */}
            <div className="flex items-center bg-slate-50 border border-slate-200/90 rounded-2xl px-3 py-2 min-w-0 flex-1 sm:flex-initial">
              <span className="text-[11px] font-bold text-slate-400 mr-2 shrink-0 uppercase tracking-wider">Aula:</span>
              <select
                value={activeCursoId || ""}
                onChange={(e) => handleChangeCurso(e.target.value)}
                className="bg-transparent font-extrabold text-xs sm:text-sm text-slate-900 focus:outline-none cursor-pointer truncate max-w-full sm:max-w-md"
              >
                {cursos.map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre} {c.dias_semana ? `· ${formatDias(c.dias_semana)}` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Botón Acción: Aviso a Recepción */}
          <button
            type="button"
            onClick={() => {
              setAvisoEstudianteId(null);
              setAvisoModalOpen(true);
            }}
            className="flex items-center justify-center gap-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[#990000] font-bold text-xs px-3.5 py-2 rounded-2xl transition cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[16px]">campaign</span>
            <span>Aviso a Recepción</span>
          </button>
        </div>
      </header>

      {/* FILA 1: 4 TARJETAS FINTECH ADAPTABLES */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* CARD 1: PASE DE LISTA HOY */}
        <button
          type="button"
          onClick={() => setMainTab("asistencia")}
          className="text-left bg-white p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-2xs relative overflow-hidden group hover:border-emerald-300 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-400">Pase de Lista</span>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-xs sm:text-sm">
              ✓
            </div>
          </div>
          <div className="mt-2 sm:mt-3 flex items-baseline gap-1.5 sm:gap-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">{presentesCount}</span>
            <span className="text-[10px] sm:text-xs font-bold text-emerald-800 bg-emerald-50 px-1.5 sm:px-2 py-0.5 rounded-md border border-emerald-200/60">
              {asistenciaPct}%
            </span>
          </div>
          <div className="mt-2.5 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div className="bg-emerald-500 h-1.5 rounded-full transition-all" style={{ width: `${asistenciaPct}%` }} />
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-1.5 truncate">
            {estudiantes.length} en este grupo
          </p>
        </button>

        {/* CARD 2: AUSENCIAS REPORTADAS */}
        <button
          type="button"
          onClick={() => setMainTab("asistencia")}
          className="text-left bg-white p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-2xs relative overflow-hidden group hover:border-rose-300 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-400">Ausencias</span>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-rose-100 text-[#990000] flex items-center justify-center font-bold text-xs sm:text-sm">
              ⚠️
            </div>
          </div>
          <div className="mt-2 sm:mt-3 flex items-baseline gap-1.5 sm:gap-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">{ausentesCount}</span>
            <span className="text-[10px] sm:text-xs font-bold text-rose-700 bg-rose-50 px-1.5 sm:px-2 py-0.5 rounded-md border border-rose-200/60">
              {ausentesCount > 0 ? "En Recepción" : "Sin faltas"}
            </span>
          </div>
          <div className="mt-2.5 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div className="bg-rose-500 h-1.5 rounded-full transition-all" style={{ width: ausentesCount > 0 ? "100%" : "0%" }} />
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-1.5 truncate">
            Recepción gestiona hoy
          </p>
        </button>

        {/* CARD 3: PROMEDIO DE NOTAS */}
        <button
          type="button"
          onClick={() => setMainTab("notas")}
          className="text-left bg-white p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-2xs relative overflow-hidden group hover:border-blue-300 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-400">Promedio</span>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs sm:text-sm">
              📊
            </div>
          </div>
          <div className="mt-2 sm:mt-3 flex items-baseline gap-1.5 sm:gap-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">{gradesSummary.avg}</span>
            <span className="text-[10px] sm:text-xs font-bold text-blue-700 bg-blue-50 px-1.5 sm:px-2 py-0.5 rounded-md border border-blue-200/60">
              P-{activePeriodo}
            </span>
          </div>
          <div className="mt-2.5 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div className="bg-blue-600 h-1.5 rounded-full transition-all" style={{ width: `${Math.min(100, gradesSummary.avg)}%` }} />
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-1.5 truncate">
            {gradesSummary.aprobados} aprobados · {gradesSummary.riesgo} riesgo
          </p>
        </button>

        {/* CARD 4: MIS GRUPOS */}
        <button
          type="button"
          onClick={() => setMainTab("estudiantes")}
          className="text-left bg-white p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-2xs relative overflow-hidden group hover:border-amber-300 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-400">Mis Grupos</span>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-xs sm:text-sm">
              🏫
            </div>
          </div>
          <div className="mt-2 sm:mt-3 flex items-baseline gap-1.5 sm:gap-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">{cursos.length}</span>
            <span className="text-[10px] sm:text-xs font-bold text-amber-800 bg-amber-50 px-1.5 sm:px-2 py-0.5 rounded-md border border-amber-200/60">
              Asignados
            </span>
          </div>
          <div className="mt-2.5 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div className="bg-amber-500 h-1.5 rounded-full" style={{ width: "100%" }} />
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-1.5 truncate">
            {cursoDetalle?.nombre || "Grupo actual"}
          </p>
        </button>
      </div>

      {/* FILA 2: MESA DE TRABAJO PRINCIPAL DEL MAESTRO */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* HEADER DE LA MESA CON SWITCHER DE PESTAÑAS */}
        <div className="p-4 sm:p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
              Gestión de Aula:{" "}
              <span className="text-[#990000]">
                {loadingCursos || loadingDetalle
                  ? "Sincronizando..."
                  : cursoDetalle?.nombre || (cursos.length === 0 ? "Sin cursos asignados" : "Selecciona un curso")}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pasa lista rápida, registra calificaciones o abre el expediente oficial 360 del estudiante.
            </p>
          </div>

          {/* Pill Switcher con scroll horizontal en móvil */}
          <div className="overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
            <div className="inline-flex bg-slate-100 p-1 rounded-2xl border border-slate-200/80 text-xs font-bold gap-1 min-w-max">
              <button
                type="button"
                onClick={() => setMainTab("asistencia")}
                className={`px-3.5 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
                  mainTab === "asistencia" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <span>Pase de Lista (Hoy)</span>
                {ausentesCount > 0 && (
                  <span className="bg-rose-100 text-rose-800 text-[10px] px-1.5 py-0.5 rounded-full font-black">
                    {ausentesCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setMainTab("sabana")}
                className={`px-3.5 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
                  mainTab === "sabana" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <span>Sábana Mensual</span>
              </button>

              <button
                type="button"
                onClick={() => setMainTab("notas")}
                className={`px-3.5 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
                  mainTab === "notas" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <span>Calificaciones</span>
              </button>

              <button
                type="button"
                onClick={() => setMainTab("estudiantes")}
                className={`px-3.5 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
                  mainTab === "estudiantes" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <span>Directorio de Estudiantes ({estudiantes.length})</span>
              </button>
            </div>
          </div>
        </div>

        {/* CONTENIDO DE PESTAÑAS */}
        <div className="p-3.5 sm:p-6">
          {loadingCursos || loadingDetalle ? (
            <div className="space-y-3 py-4 animate-pulse">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-12 bg-slate-100 rounded-2xl w-full" />
              ))}
            </div>
          ) : cursos.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 bg-slate-50 rounded-2xl border border-slate-200">
              Aún no tienes cursos asignados en este horario. Pide a Dirección que te asigne tu sección.
            </div>
          ) : (
            <>
              {mainTab !== "sabana" && (
                <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="relative w-full sm:w-80">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[18px]">
                      search
                    </span>
                    <input
                      type="text"
                      value={searchStudent}
                      onChange={(e) => {
                        setStudentPage(1);
                        setSearchStudent(e.target.value);
                      }}
                      placeholder="Buscar alumno o matrícula en el aula..."
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#990000]"
                    />
                  </div>

                  {mainTab === "notas" && (
                    <button
                      type="button"
                      onClick={() => {
                        setStudentPage(1);
                        setSoloPresentesNotas((prev) => !prev);
                      }}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer self-start sm:self-auto ${
                        soloPresentesNotas
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {soloPresentesNotas ? "✓ Solo presentes hoy" : "Filtrar: Solo presentes hoy"}
                    </button>
                  )}
                </div>
              )}
              {/* ================= PESTAÑA 1: PASE DE LISTA RÁPIDO ================= */}
              {mainTab === "asistencia" && (
                <div className="space-y-4">
                  {!isDateValidForCurso(listaFecha, cursoDetalle?.dias_semana) ? (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-amber-900">
                        Este curso se imparte los <strong>{formatDias(cursoDetalle?.dias_semana)}</strong>. La fecha seleccionada ({listaFecha}) está fuera de su horario regular.
                      </span>
                      <button
                        type="button"
                        onClick={() => handleListaFechaChange(getNearestValidClassDate(cursoDetalle?.dias_semana, todayIso))}
                        className="px-3 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] self-start sm:self-auto cursor-pointer transition"
                      >
                        Ir al último día de clase
                      </button>
                    </div>
                  ) : !isDateValidForCurso(todayIso, cursoDetalle?.dias_semana) ? (
                    <div className="bg-sky-50 border border-sky-200 rounded-2xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-sky-900">
                        Hoy no hay clase programada para este grupo (horario: <strong>{formatDias(cursoDetalle?.dias_semana)}</strong>). Mostrando el último día de clase: <strong className="font-mono">{listaFecha}</strong>.
                      </span>
                    </div>
                  ) : null}

                  {/* Barra de Acciones */}
                  <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold">
                        <span className="text-slate-400">Fecha:</span>
                        <input
                          type="date"
                          value={listaFecha}
                          onChange={(e) => handleListaFechaChange(e.target.value)}
                          className="text-slate-900 bg-transparent focus:outline-none cursor-pointer text-xs"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={handleMarkAllPresent}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <span>✓</span>
                        <span>Todos Presentes</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={savingLista}
                      onClick={handleSaveAttendance}
                      className="w-full sm:w-auto px-4 sm:px-5 py-2.5 sm:py-2 bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold rounded-xl transition shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <span>💾</span>
                      <span>{savingLista ? "Guardando..." : "Guardar Lista & Notificar a Recepción"}</span>
                    </button>
                  </div>

                  {/* 1. Vista Móvil: Tarjetas Táctiles (< 640px) */}
                  <div className="block sm:hidden space-y-2.5">
                    {paginatedStudents.map((est, idx) => {
                      const cur = asistenciaMap[est.id] || { estado: "PRESENTE", obs: "" };
                      const pct = getStudentAsistenciaPct(est.id);
                      const fullName = `${est.nombres} ${est.apellidos}`;

                      return (
                        <div key={est.id} className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono text-xs font-black text-slate-400 w-4">{idx + 1}</span>
                              <div>
                                <p
                                  onClick={() => handleAbrirExpediente(est.id)}
                                  className="font-bold text-slate-900 text-xs cursor-pointer hover:text-[#990000]"
                                >
                                  {fullName}
                                </p>
                                <p className="text-[10px] text-slate-400 font-mono">
                                  {est.matricula} · {est.tutor_nombre || "Tutor"}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                pct < 75 ? "bg-rose-50 text-rose-700 border border-rose-200" : "bg-emerald-50 text-emerald-800"
                              }`}
                            >
                              {pct}%
                            </span>
                          </div>

                          <div className="grid grid-cols-4 gap-1.5 pt-1">
                            {(["PRESENTE", "TARDANZA", "AUSENTE", "EXCUSADO"] as const).map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() =>
                                  setAsistenciaMap((prev) => ({
                                    ...prev,
                                    [est.id]: { estado: st, obs: prev[est.id]?.obs || "" },
                                  }))
                                }
                                className={`py-2 rounded-xl text-xs font-bold transition flex items-center justify-center ${
                                  cur.estado === st
                                    ? st === "PRESENTE"
                                      ? "bg-emerald-600 text-white"
                                      : st === "TARDANZA"
                                      ? "bg-amber-500 text-white"
                                      : st === "AUSENTE"
                                      ? "bg-rose-600 text-white"
                                      : "bg-sky-600 text-white"
                                    : "bg-slate-100 text-slate-600 border border-slate-200"
                                }`}
                              >
                                {st.slice(0, 1)}
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px]">
                            <input
                              type="text"
                              value={cur.obs}
                              onChange={(e) =>
                                setAsistenciaMap((prev) => ({
                                  ...prev,
                                  [est.id]: { ...prev[est.id], obs: e.target.value },
                                }))
                              }
                              placeholder="Nota rápida..."
                              className="text-xs px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 w-3/5 focus:outline-none focus:border-[#990000]"
                            />
                            <button
                              type="button"
                              onClick={() => handleAbrirExpediente(est.id)}
                              className="font-bold text-[#990000] hover:underline"
                            >
                              Expediente ➔
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* 2. Vista Tablet & PC: Tabla Elegante (>= 640px) */}
                  <div className="hidden sm:block border border-slate-200/90 rounded-2xl overflow-hidden bg-white">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[620px]">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                          <tr>
                            <th className="py-3 px-3 text-center w-10">#</th>
                            <th className="py-3 px-4">Estudiante &amp; Expediente</th>
                            <th className="py-3 px-3 text-center">Récord %</th>
                            <th className="py-3 px-3 text-center">Estado Hoy</th>
                            <th className="py-3 px-3">Observación Rápida</th>
                            <th className="py-3 px-4 text-center w-28">Expediente</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {paginatedStudents.map((est, idx) => {
                            const cur = asistenciaMap[est.id] || { estado: "PRESENTE", obs: "" };
                            const pct = getStudentAsistenciaPct(est.id);
                            const fullName = `${est.nombres} ${est.apellidos}`;

                            return (
                              <tr key={est.id} className="hover:bg-slate-50/70 transition">
                                <td className="py-3 px-3 text-center font-mono text-slate-400 font-bold">{idx + 1}</td>
                                <td className="py-3 px-4">
                                  <p
                                    onClick={() => handleAbrirExpediente(est.id)}
                                    className="font-bold text-slate-900 cursor-pointer hover:text-[#990000] hover:underline"
                                  >
                                    {fullName}
                                  </p>
                                  <p className="text-[11px] text-slate-400 font-mono">
                                    {est.matricula} · Tutor: {est.tutor_nombre || "N/A"}
                                  </p>
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                      pct < 75 ? "bg-rose-50 text-rose-700 border border-rose-200" : "bg-emerald-50 text-emerald-800"
                                    }`}
                                  >
                                    {pct}%
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <div className="inline-flex rounded-xl p-0.5 bg-slate-100 gap-1 text-[11px]">
                                    {(["PRESENTE", "TARDANZA", "AUSENTE", "EXCUSADO"] as const).map((st) => (
                                      <button
                                        key={st}
                                        type="button"
                                        onClick={() =>
                                          setAsistenciaMap((prev) => ({
                                            ...prev,
                                            [est.id]: { estado: st, obs: prev[est.id]?.obs || "" },
                                          }))
                                        }
                                        className={`px-2.5 py-1 rounded-lg transition ${
                                          cur.estado === st
                                            ? st === "PRESENTE"
                                              ? "bg-emerald-600 text-white font-bold"
                                              : st === "TARDANZA"
                                              ? "bg-amber-500 text-white font-bold"
                                              : st === "AUSENTE"
                                              ? "bg-rose-600 text-white font-bold"
                                              : "bg-sky-600 text-white font-bold"
                                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                                        }`}
                                      >
                                        {st.slice(0, 1)}
                                      </button>
                                    ))}
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <input
                                    type="text"
                                    value={cur.obs}
                                    onChange={(e) =>
                                      setAsistenciaMap((prev) => ({
                                        ...prev,
                                        [est.id]: { ...prev[est.id], obs: e.target.value },
                                      }))
                                    }
                                    placeholder="Nota rápida..."
                                    className="w-full text-xs px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:border-[#990000]"
                                  />
                                </td>
                                <td className="py-3 px-4 text-center">
                                  <div className="flex items-center justify-center gap-1.5">
                                    {cur.estado === "PRESENTE" && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSearchStudent(`${est.nombres} ${est.apellidos}`);
                                          setStudentPage(1);
                                          setMainTab("notas");
                                        }}
                                        className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold transition cursor-pointer"
                                        title="Calificar a este estudiante"
                                      >
                                        Calificar
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleAbrirExpediente(est.id)}
                                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer"
                                    >
                                      Expediente
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <PaginationBar
                    page={studentPage}
                    pageSize={PAGE_SIZE_AULA}
                    total={filteredStudents.length}
                    onPageChange={setStudentPage}
                    label="estudiantes"
                  />
                </div>
              )}

              {/* ================= PESTAÑA 2: SÁBANA MENSUAL ================= */}
              {mainTab === "sabana" && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3.5 sm:p-4 rounded-2xl border border-slate-200">
                    <div className="flex items-center gap-2 text-xs">
                      <select
                        value={sabanaMes}
                        onChange={(e) => {
                          const m = Number(e.target.value);
                          setSabanaMes(m);
                          if (activeCursoId) loadCursoDetalleAndSabana(activeCursoId, listaFecha, sabanaAnio, m);
                        }}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white font-bold text-slate-800"
                      >
                        {[
                          "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
                          "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
                        ].map((m, i) => (
                          <option key={m} value={i + 1}>
                            {m} {sabanaAnio}
                          </option>
                        ))}
                      </select>
                      <span className="text-slate-400">· {sabanaData?.fechasClase?.length || 0} sesiones de clase</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="flex-1 sm:flex-none px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center justify-center gap-1"
                      >
                        <span>🖨️</span>
                        <span>Imprimir</span>
                      </button>
                      <button
                        type="button"
                        onClick={exportSabanaCSV}
                        className="flex-1 sm:flex-none px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center justify-center gap-1"
                      >
                        <span>📥</span>
                        <span>Descargar CSV</span>
                      </button>
                    </div>
                  </div>

                  {loadingSabana ? (
                    <div className="p-8 text-center text-xs text-slate-500">Cargando sábana mensual...</div>
                  ) : !sabanaData || (sabanaData.fechasClase || []).length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-2xl border border-slate-200">
                      No hay fechas programadas de clase para este mes.
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse min-w-[540px]">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                            <tr>
                              <th className="py-3 px-4">Estudiante</th>
                              {sabanaData.fechasClase.map((f: string) => (
                                <th key={f} className="py-3 px-2.5 text-center font-mono">
                                  {f.slice(8)}/{f.slice(5, 7)}
                                </th>
                              ))}
                              <th className="py-3 px-2.5 text-center font-bold text-rose-600">Faltas</th>
                              <th className="py-3 px-4 text-right">Asistencia Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(sabanaData.estudiantes || []).map((est: any) => {
                              const pct = est.resumen?.porcentaje ?? 100;
                              const aus = est.resumen?.ausentes || 0;
                              return (
                                <tr key={est.id} className="hover:bg-slate-50/70 transition">
                                  <td
                                    className="py-3 px-4 font-bold text-slate-800 cursor-pointer hover:text-[#990000]"
                                    onClick={() => handleAbrirExpediente(est.id)}
                                  >
                                    {est.nombres} {est.apellidos}
                                  </td>
                                  {sabanaData.fechasClase.map((f: string) => {
                                    const reg = est.registros?.[f]?.estado || "PENDIENTE";
                                    const obs = est.registros?.[f]?.observaciones || "";
                                    const badgeStyles: Record<string, string> = {
                                      PRESENTE: "bg-emerald-50 text-emerald-700 border-emerald-200",
                                      TARDANZA: "bg-amber-50 text-amber-700 border-amber-200",
                                      AUSENTE: "bg-rose-50 text-rose-700 border-rose-200",
                                      EXCUSADO: "bg-sky-50 text-sky-700 border-sky-200",
                                      PENDIENTE: "bg-slate-50 text-slate-400 border-slate-200",
                                    };
                                    return (
                                      <td key={f} className="py-3 px-2.5 text-center">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSabanaEdit({
                                              estudianteId: est.id,
                                              estudianteNombre: `${est.nombres} ${est.apellidos}`,
                                              fecha: f,
                                              estado: (reg === "PENDIENTE" ? "PRESENTE" : reg) as EstadoAsistencia,
                                              obs,
                                            })
                                          }
                                          className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-[11px] font-black border hover:scale-110 transition ${
                                            badgeStyles[reg] || badgeStyles.PENDIENTE
                                          }`}
                                          title={obs || reg}
                                        >
                                          {reg.slice(0, 1)}
                                        </button>
                                      </td>
                                    );
                                  })}
                                  <td
                                    className={`py-3 px-2.5 text-center font-black ${
                                      aus > 0 ? "text-rose-600" : "text-slate-400"
                                    }`}
                                  >
                                    {aus}
                                  </td>
                                  <td className="py-3 px-4 text-right">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                        pct < 75 ? "bg-rose-50 text-rose-700 border border-rose-200" : "bg-emerald-50 text-emerald-800"
                                      }`}
                                    >
                                      {pct}%
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Modal Edición Rápida Celda Sábana */}
                  {sabanaEdit && (
                    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
                      <div className="bg-white rounded-3xl max-w-sm w-full p-5 space-y-4 border border-slate-200 shadow-2xl">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                          <div>
                            <h4 className="text-sm font-bold text-slate-900">Modificar Asistencia</h4>
                            <p className="text-xs text-slate-500 font-mono mt-0.5">
                              {sabanaEdit.estudianteNombre} · {sabanaEdit.fecha}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSabanaEdit(null)}
                            className="w-7 h-7 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center font-bold text-xs"
                          >
                            ✕
                          </button>
                        </div>

                        <div className="space-y-3 text-xs">
                          <div>
                            <label className="block font-bold text-slate-700 mb-1">Estado de Asistencia:</label>
                            <div className="grid grid-cols-2 gap-1.5">
                              {(["PRESENTE", "TARDANZA", "AUSENTE", "EXCUSADO"] as const).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => setSabanaEdit({ ...sabanaEdit, estado: st })}
                                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                                    sabanaEdit.estado === st
                                      ? "bg-slate-900 text-white border-slate-900"
                                      : "bg-slate-50 text-slate-700 border-slate-200"
                                  }`}
                                >
                                  {st}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <label className="block font-bold text-slate-700 mb-1">Motivo / Observación:</label>
                            <input
                              type="text"
                              value={sabanaEdit.obs}
                              onChange={(e) => setSabanaEdit({ ...sabanaEdit, obs: e.target.value })}
                              placeholder="Ej: Excusa médica, permiso familiar..."
                              className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#990000]"
                            />
                          </div>

                          <div className="pt-2 flex gap-2">
                            <button
                              type="button"
                              onClick={() => setSabanaEdit(null)}
                              className="w-1/2 py-2 rounded-xl border border-slate-200 font-bold text-slate-600"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveSabanaCell}
                              className="w-1/2 py-2 rounded-xl bg-[#990000] text-white font-bold"
                            >
                              Guardar
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ================= PESTAÑA 3: CALIFICACIONES ================= */}
              {mainTab === "notas" && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3.5 sm:p-4 rounded-2xl border border-slate-200">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-700">Período:</span>
                      <div className="flex bg-white rounded-xl border border-slate-200 p-0.5 text-xs font-bold">
                        {periodosList.map((p) => (
                          <button
                            key={p.num}
                            type="button"
                            onClick={() => setActivePeriodo(p.num)}
                            className={`px-3 py-1 rounded-lg transition ${
                              activePeriodo === p.num
                                ? "bg-slate-900 text-white"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3">
                      <span className="text-xs font-bold text-slate-600">
                        Promedio: <strong className="text-slate-900">{gradesSummary.avg} pts</strong>
                      </span>
                      <button
                        type="button"
                        disabled={savingNotas}
                        onClick={handleSaveGrades}
                        className="px-4 py-2 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold shadow-xs disabled:opacity-60"
                      >
                        {savingNotas ? "Guardando..." : "💾 Guardar Calificaciones"}
                      </button>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[580px]">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                          <tr>
                            <th className="py-3 px-4">Estudiante</th>
                            {(cursoDetalle?.criterios || []).map((cr: any) => (
                              <th key={cr.id} className="py-3 px-2 text-center">
                                <div>{cr.nombre}</div>
                                <div className="text-[10px] text-slate-400 font-normal">
                                  {cr.es_asistencia_automatica ? `Auto (${cr.porcentaje} pts)` : `Máx ${cr.porcentaje}`}
                                </div>
                              </th>
                            ))}
                            <th className="py-3 px-3 text-center font-black">Total (100)</th>
                            <th className="py-3 px-3 text-center">Estado</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {paginatedStudents.map((est) => {
                            const total = calcStudentTotal(est.id, activePeriodo);
                            const aprobado = total >= 70;
                            const draft = notasDraft[`${est.id}::${activePeriodo}`] || {};

                            return (
                              <tr key={est.id} className="hover:bg-slate-50/70 transition">
                                <td
                                  className="py-3 px-4 font-bold text-slate-800 cursor-pointer hover:text-[#990000]"
                                  onClick={() => handleAbrirExpediente(est.id)}
                                >
                                  {est.nombres} {est.apellidos}
                                </td>
                                {(cursoDetalle?.criterios || []).map((cr: any) => {
                                  if (cr.es_asistencia_automatica) {
                                    const pts = calcAutoAsistenciaPts(est.id, Number(cr.porcentaje) || 0);
                                    return (
                                      <td key={cr.id} className="py-3 px-2 text-center font-mono font-bold text-sky-700 bg-sky-50/40">
                                        {pts}
                                      </td>
                                    );
                                  }
                                  const val = draft[cr.id] !== undefined ? draft[cr.id] : "";
                                  return (
                                    <td key={cr.id} className="py-3 px-2 text-center">
                                      <input
                                        type="number"
                                        min="0"
                                        max={cr.porcentaje}
                                        value={val}
                                        onChange={(e) =>
                                          handleGradeChange(est.id, cr.id, e.target.value, Number(cr.porcentaje) || 100)
                                        }
                                        className="w-14 text-center font-bold px-1 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#990000]"
                                      />
                                    </td>
                                  );
                                })}
                                <td className="py-3 px-3 text-center font-black text-sm text-slate-900">
                                  {total} pts
                                </td>
                                <td className="py-3 px-3 text-center">
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                                      aprobado
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        : "bg-rose-50 text-rose-700 border-rose-200"
                                    }`}
                                  >
                                    {aprobado ? "Aprobado" : "Reprobado"}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <PaginationBar
                    page={studentPage}
                    pageSize={PAGE_SIZE_AULA}
                    total={filteredStudents.length}
                    onPageChange={setStudentPage}
                    label="estudiantes"
                  />
                </div>
              )}

              {/* ================= PESTAÑA 4: DIRECTORIO DE ESTUDIANTES (IDÉNTICO AL SISTEMA REAL) ================= */}
              {mainTab === "estudiantes" && (
                <div className="space-y-3 sm:space-y-4">
                  <div className="bg-slate-50 p-3 sm:p-4 rounded-2xl border border-slate-200 text-xs text-slate-600 font-semibold">
                    Mostrando <strong>{filteredStudents.length}</strong> de <strong>{estudiantes.length} estudiantes matriculados</strong> en este curso. Toca a cualquiera para abrir su Expediente 360 oficial.
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
                    <div className="divide-y divide-slate-100">
                      {paginatedStudents.map((est) => {
                        const pct = getStudentAsistenciaPct(est.id);
                        const activeTotal = calcStudentTotal(est.id, activePeriodo);
                        const total = activeTotal > 0 ? activeTotal : calcStudentTotal(est.id, 1);
                        const pctColor =
                          pct >= 80
                            ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                            : "text-rose-700 bg-rose-50 border-rose-200";
                        const initials = getInitials(`${est.nombres} ${est.apellidos}`);
                        const fullName = `${est.nombres} ${est.apellidos}`;

                        return (
                          <div
                            key={est.id}
                            onClick={() => handleAbrirExpediente(est.id)}
                            className="p-3.5 sm:p-5 hover:bg-slate-50/80 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                          >
                            <div className="flex items-start gap-3">
                              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center font-black text-xs sm:text-sm shrink-0 group-hover:bg-purple-200 transition-colors">
                                {initials}
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-slate-900 text-xs sm:text-sm group-hover:text-[#990000] transition-colors">
                                    {fullName}
                                  </span>
                                  <span className="font-mono text-[10px] sm:text-[11px] font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                                    {est.matricula}
                                  </span>
                                </div>
                                <p className="text-[11px] sm:text-xs text-slate-500 font-medium mt-0.5">
                                  Tutor: <strong className="text-slate-700">{est.tutor_nombre || "N/A"}</strong> ({est.tutor_telefono || "Sin teléfono"})
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-5 border-t sm:border-t-0 pt-2.5 sm:pt-0 border-slate-100">
                              <div className="text-left sm:text-right">
                                <span className={`inline-block px-2 sm:px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-black border ${pctColor}`}>
                                  {pct}% Asistencia
                                </span>
                                <span className="block text-[10px] sm:text-[11px] text-slate-400 font-bold mt-0.5">
                                  Nota: <strong className="text-slate-700">{total} / 100</strong>
                                </span>
                              </div>

                              <div className="flex items-center gap-1">
                                {est.token_consulta && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigator.clipboard?.writeText(`https://www.crossoverrd.com/consulta/${est.token_consulta}`);
                                      showToast("Link del portal del padre copiado.", "success");
                                    }}
                                    className="p-2 rounded-xl text-slate-400 hover:text-[#990000] hover:bg-rose-50 transition-colors"
                                    title="Copiar link para el padre"
                                  >
                                    <span className="material-symbols-outlined text-[18px]">share</span>
                                  </button>
                                )}
                                <span className="material-symbols-outlined text-slate-300">chevron_right</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <PaginationBar
                    page={studentPage}
                    pageSize={PAGE_SIZE_AULA}
                    total={filteredStudents.length}
                    onPageChange={setStudentPage}
                    label="estudiantes"
                  />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* MODAL EXPEDIENTE ACADÉMICO 360 OFICIAL (IDÉNTICO AL SISTEMA REAL)          */}
      {/* ========================================================================= */}
      {selectedStudentId && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-4xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[94vh] sm:max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-150">
            {loadingExpediente ? (
              <div className="p-16 text-center text-xs text-slate-500">Cargando expediente 360...</div>
            ) : (
              <>
                {/* Cabecera Ficha 360 Oficial */}
                <div className="p-4 sm:p-6 bg-gradient-to-r from-[#990000] via-[#800000] to-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-rose-900/40">
                  <div className="flex items-start sm:items-center gap-3 sm:gap-4">
                    <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-amber-400 text-[#990000] flex items-center justify-center font-black text-xl sm:text-2xl shadow-lg shadow-amber-400/20 shrink-0">
                      {getInitials(
                        `${expedienteData?.estudiante?.nombres || ""} ${expedienteData?.estudiante?.apellidos || ""}`
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="bg-white/10 text-amber-300 border border-amber-400/30 text-[9px] sm:text-[10px] font-black uppercase px-2 py-0.5 rounded-lg">
                          Expediente 360
                        </span>
                        <span className="font-mono text-[11px] sm:text-xs text-rose-100 bg-white/10 px-2 py-0.5 rounded-md font-bold">
                          {expedienteData?.estudiante?.matricula}
                        </span>
                        <span className="text-[9px] sm:text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                          {expedienteData?.estudiante?.estado || "ACTIVO"}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-2xl font-black text-white mt-1 leading-tight">
                        {expedienteData?.estudiante?.nombres} {expedienteData?.estudiante?.apellidos}
                      </h3>
                      <p className="text-[11px] sm:text-xs text-rose-100/90 font-medium">
                        {expedienteData?.estudiante?.curso?.nombre || cursoDetalle?.nombre || "Curso Oficial"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 justify-end">
                    {expedienteData?.estudiante?.token_consulta && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(
                            `https://www.crossoverrd.com/consulta/${expedienteData.estudiante.token_consulta}`
                          );
                          showToast("Link del padre copiado.", "success");
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] sm:text-xs font-bold transition flex items-center gap-1 border border-white/20"
                      >
                        <span className="material-symbols-outlined text-[15px]">share</span>
                        <span>Link Padre</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedStudentId(null)}
                      className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center font-bold text-sm transition"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* Barra de Pestañas Internas */}
                <div className="px-4 sm:px-6 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-xs font-bold overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setActiveExpTab("resumen")}
                    className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition ${
                      activeExpTab === "resumen"
                        ? "bg-white text-slate-900 border border-slate-200 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Resumen &amp; Contacto
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveExpTab("calificaciones")}
                    className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition ${
                      activeExpTab === "calificaciones"
                        ? "bg-white text-slate-900 border border-slate-200 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Calificaciones
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveExpTab("asistencia")}
                    className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition ${
                      activeExpTab === "asistencia"
                        ? "bg-white text-slate-900 border border-slate-200 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Récord de Asistencia
                  </button>
                </div>

                {/* Contenido de la Ficha 360 */}
                <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
                  {/* SUB-TAB 1: RESUMEN */}
                  {activeExpTab === "resumen" && (
                    <div className="space-y-4">
                      {/* Métricas */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                        <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200/90 text-center">
                          <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase">Asistencia General</span>
                          <p className="text-2xl sm:text-3xl font-black text-emerald-700 mt-0.5">
                            {expedienteData?.metricas?.pctAsistencia ?? 100}%
                          </p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {expedienteData?.metricas?.totalAsistencias ?? 0} clases evaluadas
                          </p>
                        </div>
                        <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200/90 text-center">
                          <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase">Promedio General</span>
                          <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-0.5">
                            {expedienteData?.metricas?.notaPonderada !== null && expedienteData?.metricas?.notaPonderada !== undefined
                              ? `${expedienteData.metricas.notaPonderada} / 100`
                              : "Sin notas"}
                          </p>
                          <span className={`inline-block mt-0.5 px-2 py-0.5 text-[10px] font-black rounded-md border ${
                            (expedienteData?.metricas?.notaPonderada || 0) >= 70
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}>
                            {(expedienteData?.metricas?.notaPonderada || 0) >= 70 ? "Aprobado" : "Evaluación"}
                          </span>
                        </div>
                        <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200/90 text-center">
                          <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase">Ausencias</span>
                          <p className="text-2xl sm:text-3xl font-black text-rose-600 mt-0.5">
                            {expedienteData?.metricas?.ausencias ?? 0}
                          </p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {expedienteData?.metricas?.presentes ?? 0} asistencias
                          </p>
                        </div>
                      </div>

                      {/* Datos del Tutor */}
                      <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <h4 className="text-xs font-black uppercase text-slate-700 tracking-wider">Información del Tutor</h4>
                          {expedienteData?.estudiante?.tutor_telefono && (
                            <a
                              href={`https://wa.me/1${expedienteData.estudiante.tutor_telefono.replace(/\D/g, "")}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs w-full sm:w-auto"
                            >
                              <span>💬 WhatsApp al Tutor</span>
                            </a>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="text-slate-400 block font-semibold">Tutor:</span>
                            <strong className="text-slate-900">{expedienteData?.estudiante?.tutor_nombre || "No especificado"}</strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block font-semibold">Teléfono:</span>
                            <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                              {expedienteData?.estudiante?.tutor_telefono || "Sin teléfono"}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Observaciones del Maestro */}
                      <div className="space-y-2">
                        <h4 className="text-xs font-black uppercase text-slate-700 tracking-wider">Observaciones Registradas</h4>
                        {(expedienteData?.observacionesDocentes || []).length === 0 ? (
                          <div className="p-4 bg-slate-50 rounded-2xl text-xs text-slate-400 text-center">
                            Sin observaciones previas registradas para este alumno.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {expedienteData.observacionesDocentes.map((obs: any) => (
                              <div key={obs.id} className="bg-white border border-slate-200 rounded-2xl p-3 space-y-1 text-xs">
                                <div className="flex items-center justify-between text-[11px] text-slate-400">
                                  <span className="font-bold text-slate-700">{obs.autor || obs.responsable || "Profesor"}</span>
                                  <span className="font-mono">
                                    {new Date(obs.created_at).toLocaleDateString("es-DO", { day: "numeric", month: "short" })}
                                  </span>
                                </div>
                                <p className="text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-200/70">
                                  {obs.observacion || obs.contenido_preview}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="pt-1 flex gap-2">
                          <input
                            type="text"
                            value={newObsText}
                            onChange={(e) => setNewObsText(e.target.value)}
                            placeholder="Escribe una observación pedagógica o de conducta..."
                            className="flex-1 text-xs px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#990000]"
                          />
                          <button
                            type="button"
                            disabled={savingObs}
                            onClick={handleAddObservation}
                            className="px-4 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl disabled:opacity-60 shrink-0"
                          >
                            {savingObs ? "Guardando..." : "Guardar Nota"}
                          </button>
                        </div>
                      </div>

                      {/* Botón Solicitar Seguimiento */}
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAvisoEstudianteId(selectedStudentId);
                            setAvisoMotivo(
                              `Seguimiento para ${expedienteData?.estudiante?.nombres} ${expedienteData?.estudiante?.apellidos} (${expedienteData?.estudiante?.matricula})`
                            );
                            setSelectedStudentId(null);
                            setAvisoModalOpen(true);
                          }}
                          className="w-full py-3 rounded-2xl bg-rose-50 hover:bg-rose-100 text-[#990000] border border-rose-200 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[18px]">campaign</span>
                          <span>Solicitar Seguimiento de este Alumno a Recepción</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* SUB-TAB 2: CALIFICACIONES */}
                  {activeExpTab === "calificaciones" && (
                    <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
                      {(expedienteData?.criteriosConNotas || []).length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-500">Sin calificaciones registradas todavía.</div>
                      ) : (
                        <table className="w-full text-left text-xs border-collapse min-w-[360px]">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                            <tr>
                              <th className="py-3 px-4">Criterio / Evaluación</th>
                              <th className="py-3 px-2 text-center">Valor Máx.</th>
                              <th className="py-3 px-2 text-center">Puntos Obtenidos</th>
                              <th className="py-3 px-4 text-center">Rendimiento</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {expedienteData.criteriosConNotas.map((crit: any, idx: number) => {
                              const val = crit.calificacion !== null && crit.calificacion !== undefined ? Number(crit.calificacion) : null;
                              const maxPts = Number(crit.porcentaje) || 20;
                              const ok = val !== null && (val / maxPts) >= 0.7;
                              return (
                                <tr key={crit.id || idx} className="hover:bg-slate-50/60">
                                  <td className="py-2.5 px-4 font-bold text-slate-800">{crit.nombre}</td>
                                  <td className="py-2.5 px-2 text-center font-mono text-slate-500">{maxPts} pts</td>
                                  <td className="py-2.5 px-2 text-center font-black text-slate-900">
                                    {val !== null ? `${val} pts` : "Pendiente"}
                                  </td>
                                  <td className="py-2.5 px-4 text-center">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                        val === null
                                          ? "bg-slate-100 text-slate-500"
                                          : ok
                                          ? "bg-emerald-50 text-emerald-700"
                                          : "bg-rose-50 text-rose-700"
                                      }`}
                                    >
                                      {val === null ? "Sin calificar" : ok ? "Aprobado" : "Bajo"}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}

                  {/* SUB-TAB 3: ASISTENCIA */}
                  {activeExpTab === "asistencia" && (
                    <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
                      {(expedienteData?.historialAsistencias || []).length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-500">Sin registros de asistencia previos.</div>
                      ) : (
                        <table className="w-full text-left text-xs border-collapse min-w-[380px]">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                            <tr>
                              <th className="py-3 px-3">Fecha de Clase</th>
                              <th className="py-3 px-2 text-center">Estado</th>
                              <th className="py-3 px-3">Observaciones</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {expedienteData.historialAsistencias.map((as: any, idx: number) => (
                              <tr key={idx} className="hover:bg-slate-50/60">
                                <td className="py-2.5 px-3 font-bold text-slate-800">{as.fecha}</td>
                                <td className="py-2.5 px-2 text-center">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                                      as.estado === "PRESENTE"
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        : as.estado === "TARDANZA"
                                        ? "bg-amber-50 text-amber-700 border-amber-200"
                                        : as.estado === "AUSENTE"
                                        ? "bg-rose-50 text-rose-700 border-rose-200"
                                        : "bg-sky-50 text-sky-700 border-sky-200"
                                    }`}
                                  >
                                    {as.estado}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-slate-500">{as.observaciones || "Pase regular"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL: ENVIAR AVISO A RECEPCIÓN */}
      {avisoModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleEnviarAviso}
            className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-rose-100 text-[#990000] flex items-center justify-center font-bold text-sm">
                  📢
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">Aviso Docente a Recepción</h3>
                  <p className="text-[11px] text-slate-500">Cae directo en la pantalla de la recepcionista</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAvisoModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Motivo rápido:</label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Llamar a tutor urgente",
                    "Olvidó libro de clase",
                    "Llegó sin uniforme",
                    "Permiso médico / Salida",
                  ].map((motivo) => (
                    <button
                      key={motivo}
                      type="button"
                      onClick={() => setAvisoMotivo(motivo)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:border-[#990000]"
                    >
                      {motivo}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Detalle o recado para la recepcionista:</label>
                <textarea
                  rows={3}
                  value={avisoMotivo}
                  onChange={(e) => setAvisoMotivo(e.target.value)}
                  placeholder="Ej: La madre debe confirmar si el alumno tiene permiso de retirarse a las 11:30 AM..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs focus:outline-none focus:border-[#990000] focus:bg-white"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setAvisoModalOpen(false)}
                  className="w-1/2 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAviso}
                  className="w-1/2 py-2.5 rounded-xl bg-[#990000] hover:bg-[#800000] text-white font-bold shadow-sm disabled:opacity-60"
                >
                  {savingAviso ? "Enviando..." : "Enviar Aviso 🚀"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
