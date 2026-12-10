"use client";
import React, { useState, useEffect, useRef } from "react";
import { createClient } from "@/utils/supabase/client";
import { 
  getCursosDocente, 
  getDetalleCursoDocente, 
  guardarAsistenciaDocente, 
  guardarCalificacionesDocente 
} from "@/app/actions/docente";

import { useSearchParams } from "next/navigation";
import { getTodayRD } from "@/lib/dateRD";

export default function CalificacionesDocentePage() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "calificaciones" ? "calificaciones" : "asistencia";

  const [userRole, setUserRole] = useState<string>("profesor");
  const [userEmail, setUserEmail] = useState<string>("");
  const [cursos, setCursos] = useState<any[]>([]);
  const [selectedCursoId, setSelectedCursoId] = useState<string>("");
  const [fecha, setFecha] = useState<string>(getTodayRD());
  const [detalle, setDetalle] = useState<any>(null);
  const [tab, setTab] = useState<"asistencia" | "calificaciones">(initialTab);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "calificaciones" || t === "asistencia") {
      setTab(t);
    }
  }, [searchParams]);

  // Pestaña de Evaluación Mensual (Mes 1, Mes 2, Mes 3 o Resumen Final)
  const [mesActivo, setMesActivo] = useState<number | "resumen">(1);

  const [busquedaAlumnos, setBusquedaAlumnos] = useState<string>("");
  const [cursoMenuOpen, setCursoMenuOpen] = useState<boolean>(false);
  const [cursoSearch, setCursoSearch] = useState<string>("");
  const cursoMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!cursoMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (cursoMenuRef.current && !cursoMenuRef.current.contains(e.target as Node)) {
        setCursoMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCursoMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [cursoMenuOpen]);

  // Estados locales editables
  // Asistencia: { [estudianteId]: 'PRESENTE' | 'AUSENTE' | 'TARDANZA' }
  const [asistenciaMap, setAsistenciaMap] = useState<Record<string, 'PRESENTE' | 'AUSENTE' | 'TARDANZA'>>({});
  // Calificaciones por Mes: { [`${estudianteId}_${criterioId}_mes${mesNum}`]: number }
  const [notasMap, setNotasMap] = useState<Record<string, number>>({});

  useEffect(() => {
    async function init() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setUserEmail(user.email || "");
        const { data: prof } = await supabase
          .from('perfiles_usuarios')
          .select('rol')
          .eq('id', user.id)
          .maybeSingle();
        const role = prof?.rol || (user.email?.includes('director') ? 'director' : user.email?.includes('admin') ? 'admin' : 'profesor');
        setUserRole(role);

        const list = await getCursosDocente(user.email || "", role);
        setCursos(list);
        if (list.length > 0) {
          setSelectedCursoId(list[0].id);
        } else {
          setLoading(false);
        }
      }
    }
    init();
  }, []);

  useEffect(() => {
    if (selectedCursoId) {
      loadCursoDetalle(selectedCursoId, fecha);
    }
  }, [selectedCursoId, fecha]);

  async function loadCursoDetalle(cursoId: string, f: string) {
    setLoading(true);
    const res = await getDetalleCursoDocente(cursoId, f);
    if (res) {
      setDetalle(res);

      // Pre-poblar mapa de asistencias
      const aMap: Record<string, 'PRESENTE' | 'AUSENTE' | 'TARDANZA'> = {};
      res.estudiantes.forEach((est: any) => {
        const found = res.asistenciasHoy.find((a: any) => a.estudiante_id === est.id);
        aMap[est.id] = found ? found.estado : 'PRESENTE'; // Default PRESENTE para rapidez en 1 tap
      });
      setAsistenciaMap(aMap);

      // Pre-poblar mapa de calificaciones directamente de la base de datos con soporte de periodos
      const nMap: Record<string, number> = {};
      res.calificaciones.forEach((c: any) => {
        const n = Number(c.nota !== undefined && c.nota !== null ? c.nota : c.calificacion) || 0;
        const p = c.periodo || 1;
        nMap[`${c.estudiante_id}_${c.criterio_id}_mes${p}`] = n;
        if (p === 1) {
          nMap[`${c.estudiante_id}_${c.criterio_id}`] = n;
        }
      });

      setNotasMap(nMap);
    }
    setLoading(false);
  }

  // Marcar a todos presente con 1 tap
  const marcarTodosPresentes = () => {
    if (!detalle) return;
    const aMap: Record<string, 'PRESENTE' | 'AUSENTE' | 'TARDANZA'> = {};
    detalle.estudiantes.forEach((est: any) => {
      aMap[est.id] = 'PRESENTE';
    });
    setAsistenciaMap(aMap);
  };

  const handleGuardarAsistencia = async () => {
    if (!detalle) return;
    setSaving(true);
    const registros = detalle.estudiantes.map((est: any) => ({
      estudiante_id: est.id,
      estado: asistenciaMap[est.id] || 'PRESENTE'
    }));

    const res = await guardarAsistenciaDocente(selectedCursoId, fecha, registros);
    if (res.success) {
      alert("✅ Pase de lista guardado con éxito. Recepción y Dirección pueden auditarlo en vivo.");
      await loadCursoDetalle(selectedCursoId, fecha);
    } else {
      alert("Error guardando lista: " + res.error);
    }
    setSaving(false);
  };

  const handleGuardarCalificaciones = async () => {
    if (!detalle) return;
    setSaving(true);

    // Guardar notas oficiales en la base de datos Supabase vinculadas al periodo/mes
    const mesNum = typeof mesActivo === "number" ? mesActivo : 1;
    const items: { estudiante_id: string; criterio_id: string; calificacion: number; periodo: number }[] = [];

    detalle.estudiantes.forEach((est: any) => {
      detalle.curso.criterios.forEach((crit: any) => {
        const keyMes = `${est.id}_${crit.id}_mes${mesNum}`;
        const keyGen = `${est.id}_${crit.id}`;
        const val = notasMap[keyMes] !== undefined ? notasMap[keyMes] : (mesNum === 1 ? notasMap[keyGen] : undefined);

        if (val !== undefined && val !== null && !isNaN(Number(val))) {
          items.push({
            estudiante_id: est.id,
            criterio_id: crit.id,
            calificacion: Number(val) || 0,
            periodo: mesNum
          });
        }
      });
    });

    const res = await guardarCalificacionesDocente(items);
    if (res.success) {
      alert(`✅ Calificaciones de Mes ${mesNum} guardadas correctamente en la nube.`);
      await loadCursoDetalle(selectedCursoId, fecha);
    } else {
      alert("Error guardando calificaciones: " + res.error);
    }
    setSaving(false);
  };

  // Calcular la nota ponderada de un estudiante en un mes específico (sobre 100, suma directa de criterios)
  const calcularNotaMes = (estudianteId: string, mesNum: number) => {
    if (!detalle?.curso?.criterios || detalle.curso.criterios.length === 0) return 0;
    let suma = 0;
    let hayNota = false;

    detalle.curso.criterios.forEach((crit: any) => {
      const key = `${estudianteId}_${crit.id}_mes${mesNum}`;
      const val = notasMap[key] !== undefined ? notasMap[key] : (mesNum === 1 ? notasMap[`${estudianteId}_${crit.id}`] : undefined);
      if (val !== undefined && val !== null && !isNaN(Number(val))) {
        hayNota = true;
        suma += Number(val);
      }
    });

    if (!hayNota) return null;
    return Math.round(suma * 10) / 10;
  };

  // Calcular el promedio general de todos los meses para la nota final
  // SOLO se aprueba si todos los meses del nivel han sido completados
  const calcularPromedioTotal = (estudianteId: string, totalMeses: number = 3) => {
    let sumaMeses = 0;
    let mesesConNota = 0;

    for (let m = 1; m <= totalMeses; m++) {
      const notaM = calcularNotaMes(estudianteId, m);
      if (notaM !== null) {
        sumaMeses += notaM;
        mesesConNota++;
      }
    }

    if (mesesConNota < totalMeses) return null;
    return Math.round((sumaMeses / totalMeses) * 10) / 10;
  };

  return (
    <div className="max-w-7xl mx-auto space-y-4">
      <div className="print:hidden space-y-4">
      {/* Header Limpio y Uniforme */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            {tab === "asistencia" ? "Pase de Lista Diario" : "Sábana de Calificaciones"}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {detalle?.curso?.nombre
              ? `${detalle.curso.nombre}${detalle.curso.profesor?.nombre ? ` · Prof. ${detalle.curso.profesor.nombre}` : ""}`
              : "Selecciona un curso para consultar o registrar evaluaciones."}
          </p>
        </div>

        {/* Selector de Curso con Buscador (Combobox) + Botón Imprimir (altura h-9) */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          <div ref={cursoMenuRef} className="relative w-full sm:w-[320px]">
            <button
              type="button"
              onClick={() => {
                setCursoMenuOpen((prev) => !prev);
                setCursoSearch("");
              }}
              className="w-full h-9 px-3 rounded-xl bg-slate-50 hover:bg-slate-100/80 border border-slate-200 text-xs font-bold text-slate-800 flex items-center justify-between gap-2 cursor-pointer transition text-left"
              title="Cambiar de curso"
            >
              <span className="truncate">
                {cursos.find((c) => c.id === selectedCursoId)?.nombre || "Seleccionar curso..."}
              </span>
              <span className="material-symbols-outlined text-[18px] text-slate-400 shrink-0">
                {cursoMenuOpen ? "expand_less" : "expand_more"}
              </span>
            </button>

            {cursoMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-full sm:w-[400px] bg-white rounded-2xl border border-slate-200 shadow-xl z-40 overflow-hidden">
                <div className="p-2.5 border-b border-slate-100 bg-slate-50/70">
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[16px]">
                      search
                    </span>
                    <input
                      type="text"
                      autoFocus
                      value={cursoSearch}
                      onChange={(e) => setCursoSearch(e.target.value)}
                      placeholder="Buscar curso, código o maestro..."
                      className="w-full h-8 pl-8 pr-7 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-slate-400"
                    />
                    {cursoSearch && (
                      <button
                        type="button"
                        onClick={() => setCursoSearch("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[14px]">close</span>
                      </button>
                    )}
                  </div>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {cursos
                    .filter((c) => {
                      const q = cursoSearch.toLowerCase().trim();
                      if (!q) return true;
                      return `${c.nombre} ${c.tipo || ""} ${c.profesor?.nombre || ""}`.toLowerCase().includes(q);
                    })
                    .map((c) => {
                      const active = c.id === selectedCursoId;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedCursoId(c.id);
                            setCursoMenuOpen(false);
                          }}
                          className={`w-full px-3.5 py-2.5 text-left flex items-start justify-between gap-2 transition cursor-pointer ${
                            active ? "bg-red-50/70" : "hover:bg-slate-50"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className={`text-xs font-bold leading-snug truncate ${active ? "text-[#990000]" : "text-slate-900"}`}>
                              {c.nombre}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {c.tipo || "Instituto"}
                              {c.profesor?.nombre ? ` · Prof. ${c.profesor.nombre}` : " · Sin profesor asignado"}
                            </p>
                          </div>
                          {active && (
                            <span className="material-symbols-outlined text-[16px] text-[#990000] shrink-0 mt-0.5">
                              check
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
          {tab === "calificaciones" && detalle && (
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 h-9 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">print</span>
              <span>Imprimir Sábana</span>
            </button>
          )}
        </div>
      </div>

      {cursos.length === 0 && !loading ? (
        <div className="bg-white p-12 text-center rounded-2xl border border-gray-200/80">
          <span className="material-symbols-outlined text-5xl text-gray-300 mb-3">school</span>
          <h3 className="text-lg font-bold text-gray-800">No hay cursos asignados</h3>
          <p className="text-gray-500 text-sm mt-1">El Director debe crear cursos y asignarlos a este profesor.</p>
        </div>
      ) : loading ? (
        <div className="p-16 text-center bg-white rounded-2xl border border-gray-100">
          <span className="material-symbols-outlined text-4xl text-gray-300 animate-spin mb-2">progress_activity</span>
          <p className="text-gray-500 font-medium">Cargando lista de estudiantes del aula...</p>
        </div>
      ) : !detalle ? (
        <div className="text-red-500 font-bold p-8 bg-white rounded-2xl">Error cargando detalles del curso.</div>
      ) : (
        <>
          {/* Selector de Pestaña: Asistencia vs Calificaciones */}
          <div className="flex items-center gap-2 border-b border-gray-200 mb-6 overflow-x-auto pb-1 scrollbar-none">
            <button
              onClick={() => setTab("asistencia")}
              className={`flex items-center gap-2 px-4 sm:px-6 py-3 font-bold text-xs sm:text-sm border-b-2 transition-all shrink-0 ${
                tab === "asistencia"
                  ? "border-primary text-primary"
                  : "border-transparent text-gray-400 hover:text-gray-600"
              }`}
            >
              <span className="material-symbols-outlined text-[18px] sm:text-[20px]">fact_check</span>
              Pase de Lista
              <span className="bg-primary/10 text-primary text-[10px] sm:text-xs px-2 py-0.5 rounded-full font-black">
                {detalle.estudiantes.length}
              </span>
            </button>

            <button
              onClick={() => setTab("calificaciones")}
              className={`flex items-center gap-2 px-4 sm:px-6 py-3 font-bold text-xs sm:text-sm border-b-2 transition-all shrink-0 ${
                tab === "calificaciones"
                  ? "border-primary text-primary"
                  : "border-transparent text-gray-400 hover:text-gray-600"
              }`}
            >
              <span className="material-symbols-outlined text-[18px] sm:text-[20px]">assignment</span>
              Calificaciones
              <span className="bg-blue-100 text-blue-700 text-[10px] sm:text-xs px-2 py-0.5 rounded-full font-black">
                {detalle.curso.criterios?.length || 0}
              </span>
            </button>
          </div>

          {/* TAB 1: PASE DE LISTA */}
          {tab === "asistencia" && (() => {
            const listaYaGuardada = detalle.asistenciasHoy && detalle.asistenciasHoy.length > 0;
            const estudiantesFiltrados = detalle.estudiantes.filter((e: any) => {
              if (!busquedaAlumnos.trim()) return true;
              const q = busquedaAlumnos.toLowerCase();
              return `${e.nombres} ${e.apellidos}`.toLowerCase().includes(q) || (e.matricula && e.matricula.toLowerCase().includes(q));
            });

            return (
              <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden animate-fade-in-up">
                {/* Cabecera de Asistencia con Estado de Confirmación */}
                <div className="p-4 sm:p-5 border-b border-gray-100 bg-gray-50/50 flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Fecha:</span>
                      <input
                        type="date"
                        value={fecha}
                        onChange={e => setFecha(e.target.value)}
                        className="bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs sm:text-sm font-bold text-gray-800 focus:outline-none"
                      />
                      <button
                        onClick={marcarTodosPresentes}
                        className="text-xs font-bold text-primary hover:text-primary-hover bg-primary/10 px-3 py-1.5 rounded-xl transition-colors flex items-center gap-1 active:scale-95"
                      >
                        <span className="material-symbols-outlined text-[16px]">done_all</span>
                        Todos Presentes (1 Tap)
                      </button>
                    </div>

                    {/* Sello de Auditoría: ¿Ya se guardó la lista hoy? */}
                    <div className="flex items-center gap-2">
                      {listaYaGuardada ? (
                        <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 text-xs font-bold px-3 py-1 rounded-full border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                          Lista guardada
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-800 text-xs font-bold px-3 py-1 rounded-full border border-amber-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                          Pendiente de confirmar
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Buscador Rápido de Alumno + Métricas de Presentes/Ausentes */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-gray-200/50">
                    <div className="relative w-full sm:w-72">
                      <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-[18px]">search</span>
                      <input
                        type="text"
                        value={busquedaAlumnos}
                        onChange={e => setBusquedaAlumnos(e.target.value)}
                        placeholder="Buscar alumno por nombre o matrícula..."
                        className="w-full bg-white border border-gray-200 rounded-xl pl-9 pr-3 py-2 text-xs font-medium focus:outline-none focus:border-primary shadow-xs"
                      />
                      {busquedaAlumnos && (
                        <button onClick={() => setBusquedaAlumnos("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                          <span className="material-symbols-outlined text-[14px]">close</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-4 text-xs font-bold shrink-0">
                      <span className="flex items-center gap-1.5 text-emerald-600">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                        {Object.values(asistenciaMap).filter(v => v === 'PRESENTE').length} Presentes
                      </span>
                      <span className="flex items-center gap-1.5 text-amber-600">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                        {Object.values(asistenciaMap).filter(v => v === 'TARDANZA').length} Tardes
                      </span>
                      <span className="flex items-center gap-1.5 text-red-600">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-500"></span>
                        {Object.values(asistenciaMap).filter(v => v === 'AUSENTE').length} Ausentes
                      </span>
                    </div>
                  </div>
                </div>

                {estudiantesFiltrados.length === 0 ? (
                  <div className="p-12 text-center text-gray-500 text-sm">
                    {detalle.estudiantes.length === 0 ? "No hay estudiantes inscritos en esta aula." : "No se encontró ningún estudiante con ese nombre."}
                  </div>
                ) : (
                  <>
                    {/* VISTA MÓVIL (TARJETAS GRANDES TÁCTILES - PANTALLAS PEQUEÑAS) */}
                    <div className="block md:hidden divide-y divide-gray-100 p-3 space-y-3">
                      {estudiantesFiltrados.map((est: any) => {
                        const estadoActual = asistenciaMap[est.id] || 'PRESENTE';
                      return (
                        <div key={est.id} className="bg-gray-50/80 p-4 rounded-2xl border border-gray-100 flex flex-col gap-3">
                          <div className="flex justify-between items-start">
                            <div>
                              <span className="font-bold text-gray-900 text-base block leading-tight">{est.nombres} {est.apellidos}</span>
                              <span className="text-xs font-mono text-gray-400 font-bold">{est.matricula}</span>
                            </div>
                            {est.tutor_telefono && (
                              <a href={`tel:${est.tutor_telefono}`} className="text-[11px] font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded-lg flex items-center gap-1">
                                <span className="material-symbols-outlined text-[14px]">call</span>
                                {est.tutor_telefono}
                              </a>
                            )}
                          </div>

                          {/* Botones de Estado Ergonómicos para Pulgar */}
                          <div className="grid grid-cols-3 gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setAsistenciaMap({ ...asistenciaMap, [est.id]: 'PRESENTE' })}
                              className={`py-3 px-2 rounded-xl font-black text-xs transition-all flex items-center justify-center gap-1 active:scale-95 ${
                                estadoActual === 'PRESENTE'
                                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 ring-2 ring-emerald-500'
                                  : 'bg-white border border-gray-200 text-gray-700 hover:bg-emerald-50'
                              }`}
                            >
                              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                              Presente
                            </button>
                            <button
                              type="button"
                              onClick={() => setAsistenciaMap({ ...asistenciaMap, [est.id]: 'TARDANZA' })}
                              className={`py-3 px-2 rounded-xl font-black text-xs transition-all flex items-center justify-center gap-1 active:scale-95 ${
                                estadoActual === 'TARDANZA'
                                  ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30 ring-2 ring-amber-400'
                                  : 'bg-white border border-gray-200 text-gray-700 hover:bg-amber-50'
                              }`}
                            >
                              <span className="w-2 h-2 rounded-full bg-amber-300"></span>
                              Tarde
                            </button>
                            <button
                              type="button"
                              onClick={() => setAsistenciaMap({ ...asistenciaMap, [est.id]: 'AUSENTE' })}
                              className={`py-3 px-2 rounded-xl font-black text-xs transition-all flex items-center justify-center gap-1 active:scale-95 ${
                                estadoActual === 'AUSENTE'
                                  ? 'bg-red-600 text-white shadow-md shadow-red-600/30 ring-2 ring-red-500'
                                  : 'bg-white border border-gray-200 text-gray-700 hover:bg-red-50'
                              }`}
                            >
                              <span className="w-2 h-2 rounded-full bg-red-400"></span>
                              Ausente
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* VISTA ESCRITORIO (TABLA TRADICIONAL) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-gray-100 bg-gray-50/30 text-[11px] font-black text-gray-400 uppercase tracking-wider">
                          <th className="py-3.5 px-6">Estudiante</th>
                          <th className="py-3.5 px-6">Tutor / Teléfono</th>
                          <th className="py-3.5 px-6 text-center">Estado de Asistencia</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 text-sm">
                        {estudiantesFiltrados.map((est: any) => {
                          const estadoActual = asistenciaMap[est.id] || 'PRESENTE';
                          return (
                            <tr key={est.id} className="hover:bg-gray-50/50 transition-colors">
                              <td className="py-3.5 px-6">
                                <span className="font-bold text-gray-900 block">{est.nombres} {est.apellidos}</span>
                                <span className="text-xs font-mono text-gray-400 font-bold">{est.matricula}</span>
                              </td>
                              <td className="py-3.5 px-6">
                                <span className="text-xs font-medium text-gray-700 block">{est.tutor_nombre || 'N/D'}</span>
                                <span className="text-xs text-gray-400">{est.tutor_telefono || ''}</span>
                              </td>
                              <td className="py-3.5 px-6">
                                <div className="flex items-center justify-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setAsistenciaMap({ ...asistenciaMap, [est.id]: 'PRESENTE' })}
                                    className={`px-4 py-1.5 rounded-xl font-bold text-xs transition-all ${
                                      estadoActual === 'PRESENTE'
                                        ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30 ring-2 ring-emerald-600/20'
                                        : 'bg-gray-100 text-gray-600 hover:bg-emerald-50 hover:text-emerald-700'
                                    }`}
                                  >
                                    Presente
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAsistenciaMap({ ...asistenciaMap, [est.id]: 'TARDANZA' })}
                                    className={`px-4 py-1.5 rounded-xl font-bold text-xs transition-all ${
                                      estadoActual === 'TARDANZA'
                                        ? 'bg-amber-500 text-white shadow-sm shadow-amber-500/30 ring-2 ring-amber-500/20'
                                        : 'bg-gray-100 text-gray-600 hover:bg-amber-50 hover:text-amber-700'
                                    }`}
                                  >
                                    Tarde
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAsistenciaMap({ ...asistenciaMap, [est.id]: 'AUSENTE' })}
                                    className={`px-4 py-1.5 rounded-xl font-bold text-xs transition-all ${
                                      estadoActual === 'AUSENTE'
                                        ? 'bg-red-600 text-white shadow-sm shadow-red-600/30 ring-2 ring-red-600/20'
                                        : 'bg-gray-100 text-gray-600 hover:bg-red-50 hover:text-red-700'
                                    }`}
                                  >
                                    Ausente
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <div className="p-4 sm:p-5 bg-gray-50 border-t border-gray-100 flex flex-col sm:flex-row gap-3 sm:justify-between sm:items-center sticky bottom-0 z-20 backdrop-blur-md bg-white/95 shadow-lg sm:shadow-none">
                <span className="text-xs text-gray-500 font-medium hidden sm:block">
                  Las ausencias son notificadas de inmediato al módulo de Recepción para contacto a tutores.
                </span>
                <button
                  type="button"
                  disabled={saving || detalle.estudiantes.length === 0}
                  onClick={handleGuardarAsistencia}
                  className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3 rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all active:scale-95"
                >
                  {saving ? (
                    <>
                      <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
                      Guardando...
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[18px]">save</span>
                      Confirmar Lista de Asistencia
                    </>
                  )}
                </button>
              </div>
            </div>
            );
          })()}

          {/* TAB 2: CALIFICACIONES MENSUALES Y PROMEDIO FINAL */}
          {tab === "calificaciones" && (() => {
            const estudiantesFiltradosCal = detalle.estudiantes.filter((e: any) => {
              if (!busquedaAlumnos.trim()) return true;
              const q = busquedaAlumnos.toLowerCase();
              return `${e.nombres} ${e.apellidos}`.toLowerCase().includes(q) || (e.matricula && e.matricula.toLowerCase().includes(q));
            });

            // Resumen rápido del aula calculado en cliente (0 consultas adicionales)
            const notasGrupo = detalle.estudiantes
              .map((est: any) =>
                mesActivo === "resumen"
                  ? calcularPromedioTotal(est.id, 3)
                  : calcularNotaMes(est.id, typeof mesActivo === "number" ? mesActivo : 1)
              )
              .filter((n: number | null): n is number => n !== null);

            const aprobadosGrupo = notasGrupo.filter((n: number) => n >= 70).length;
            const riesgoGrupo = notasGrupo.filter((n: number) => n < 70).length;
            const promedioGrupo =
              notasGrupo.length > 0
                ? Math.round((notasGrupo.reduce((a: number, b: number) => a + b, 0) / notasGrupo.length) * 10) / 10
                : null;

            return (
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
              
              {/* Barra única: Meses a la izquierda + Buscador a la derecha (altura h-9) */}
              <div className="px-5 py-4 border-b border-slate-100 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  {/* Selector de Meses / Promedio Final */}
                  <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl h-9 self-start overflow-x-auto max-w-full">
                    {[1, 2, 3].map(m => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMesActivo(m)}
                        className={`px-3 h-7 rounded-lg font-bold text-xs transition cursor-pointer shrink-0 ${
                          mesActivo === m 
                            ? "bg-white text-slate-900 shadow-2xs" 
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Mes {m}
                      </button>
                    ))}

                    <button
                      type="button"
                      onClick={() => setMesActivo("resumen")}
                      className={`px-3 h-7 rounded-lg font-bold text-xs transition cursor-pointer shrink-0 ${
                        mesActivo === "resumen"
                          ? "bg-[#990000] text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Promedio Final
                    </button>
                  </div>

                  {/* Buscador rápido a la misma altura h-9 */}
                  <div className="relative w-full md:w-64 shrink-0">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[16px]">search</span>
                    <input
                      type="text"
                      value={busquedaAlumnos}
                      onChange={e => setBusquedaAlumnos(e.target.value)}
                      placeholder="Buscar alumno o matrícula..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-7 h-9 text-xs font-medium text-slate-800 focus:outline-none focus:border-slate-400"
                    />
                    {busquedaAlumnos && (
                      <button
                        type="button"
                        onClick={() => setBusquedaAlumnos("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[14px]">close</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Franja discreta de criterios + resumen del grupo */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                  <p className="text-slate-500 font-medium">
                    {mesActivo === "resumen"
                      ? "Consolidado de los 3 meses y estado definitivo (mínimo 70 pts)."
                      : `Criterios Mes ${mesActivo}: ${detalle.curso.criterios?.map((c: any) => `${c.nombre} (${c.porcentaje}%)`).join(" · ") || "Sin criterios"}`}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px]">
                      {detalle.estudiantes.length} alumnos
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 font-bold text-[11px] font-mono">
                      Prom: {promedioGrupo !== null ? promedioGrupo : "—"}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 font-bold text-[11px]">
                      {aprobadosGrupo} aprobados
                    </span>
                    {riesgoGrupo > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-[#990000] border border-red-200/70 font-bold text-[11px]">
                        {riesgoGrupo} en riesgo
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {detalle.estudiantes.length === 0 ? (
                <div className="p-12 text-center text-gray-500">No hay estudiantes en el grupo.</div>
              ) : mesActivo === "resumen" ? (
                /* VISTA RESUMEN FINAL DE LOS 3 MESES */
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-gray-100 bg-gray-50/50 text-[11px] font-black text-gray-400 uppercase tracking-wider">
                        <th className="py-3.5 px-6">Estudiante</th>
                        <th className="py-3.5 px-4 text-center">Mes 1 (100 pts)</th>
                        <th className="py-3.5 px-4 text-center">Mes 2 (100 pts)</th>
                        <th className="py-3.5 px-4 text-center">Mes 3 (100 pts)</th>
                        <th className="py-3.5 px-6 text-center font-black text-primary">Promedio General</th>
                        <th className="py-3.5 px-4 text-center font-black">Estado Oficial</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-sm">
                      {estudiantesFiltradosCal.map((est: any) => {
                        const m1 = calcularNotaMes(est.id, 1);
                        const m2 = calcularNotaMes(est.id, 2);
                        const m3 = calcularNotaMes(est.id, 3);
                        const promTotal = calcularPromedioTotal(est.id, 3);
                        const aprobado = promTotal !== null && promTotal >= 70;

                        return (
                          <tr key={est.id} className="hover:bg-gray-50/50 transition-colors">
                            <td className="py-3.5 px-6">
                              <span className="font-bold text-gray-900 block">{est.nombres} {est.apellidos}</span>
                              <span className="text-xs font-mono text-gray-400 font-bold">{est.matricula}</span>
                            </td>

                            <td className="py-3.5 px-4 text-center font-mono font-bold">
                              {m1 !== null ? (
                                <span className={m1 >= 70 ? "text-emerald-700" : "text-red-600"}>{m1}</span>
                              ) : (
                                <span className="text-gray-300">--</span>
                              )}
                            </td>

                            <td className="py-3.5 px-4 text-center font-mono font-bold">
                              {m2 !== null ? (
                                <span className={m2 >= 70 ? "text-emerald-700" : "text-red-600"}>{m2}</span>
                              ) : (
                                <span className="text-gray-300">--</span>
                              )}
                            </td>

                            <td className="py-3.5 px-4 text-center font-mono font-bold">
                              {m3 !== null ? (
                                <span className={m3 >= 70 ? "text-emerald-700" : "text-red-600"}>{m3}</span>
                              ) : (
                                <span className="text-gray-300">--</span>
                              )}
                            </td>

                            <td className="py-3.5 px-6 text-center">
                              <span className={`inline-block px-3 py-1 rounded-xl font-black text-sm ${
                                promTotal !== null 
                                  ? aprobado ? "text-emerald-700 bg-emerald-50 border border-emerald-200" : "text-red-700 bg-red-50 border border-red-200"
                                  : "text-gray-400 bg-gray-50"
                              }`}>
                                {promTotal !== null ? `${promTotal} / 100` : "Pendiente"}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 text-center">
                              {promTotal !== null ? (
                                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                  aprobado
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-red-50 text-[#990000] border-red-200"
                                }`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${aprobado ? "bg-emerald-500" : "bg-[#990000]"}`}></span>
                                  {aprobado ? "Aprobado" : "Reprobado"}
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400 font-semibold">En curso</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* VISTA DE CAPTURA DEL MES SELECCIONADO (Mes 1, Mes 2, Mes 3) */
                <>
                  {/* VISTA MÓVIL: Tarjetas de Calificación por Alumno */}
                  <div className="block md:hidden p-3 space-y-4">
                    {estudiantesFiltradosCal.map((est: any) => {
                      const mesNum = typeof mesActivo === "number" ? mesActivo : 1;
                      const notaMes = calcularNotaMes(est.id, mesNum);
                      const finalColor = notaMes !== null && notaMes >= 70 
                        ? "text-emerald-700 bg-emerald-100/80 border-emerald-300" 
                        : notaMes !== null 
                        ? "text-red-700 bg-red-100/80 border-red-300" 
                        : "text-gray-400 bg-gray-100 border-gray-200";

                      return (
                        <div key={est.id} className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm space-y-3">
                          <div className="flex justify-between items-center border-b border-gray-100 pb-2">
                            <div>
                              <span className="font-bold text-gray-900 text-sm block leading-tight">{est.nombres} {est.apellidos}</span>
                              <span className="text-[11px] font-mono text-gray-400 font-bold">{est.matricula}</span>
                            </div>
                            <div className="text-right">
                              <span className="text-[10px] uppercase font-black text-gray-400 block">Total Mes</span>
                              <span className={`inline-block px-2.5 py-0.5 rounded-lg font-black text-xs border ${finalColor}`}>
                                {notaMes !== null ? `${notaMes} / 100` : "--"}
                              </span>
                            </div>
                          </div>

                          {/* Rejilla de Criterios (Teclado numérico directo) */}
                          <div className="grid grid-cols-2 gap-2">
                            {detalle.curso.criterios?.map((crit: any) => {
                              const key = `${est.id}_${crit.id}_mes${mesNum}`;
                              const keyFallback = `${est.id}_${crit.id}`;
                              const val = notasMap[key] !== undefined 
                                ? notasMap[key] 
                                : (mesNum === 1 && notasMap[keyFallback] !== undefined ? notasMap[keyFallback] : "");

                              return (
                                <div key={crit.id} className="bg-gray-50 p-2 rounded-xl border border-gray-200/80 flex items-center justify-between">
                                  <div className="leading-tight">
                                    <span className="font-bold text-gray-800 text-xs block">{crit.nombre}</span>
                                    <span className="text-[10px] text-gray-400 font-bold">{crit.porcentaje} pts máx</span>
                                  </div>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    max={crit.porcentaje}
                                    value={val}
                                    onChange={e => {
                                      const num = Math.min(Number(crit.porcentaje), Math.max(0, Number(e.target.value)));
                                      setNotasMap({ ...notasMap, [key]: num });
                                    }}
                                    className="w-14 text-center bg-white border border-gray-300 rounded-lg py-1.5 focus:border-primary focus:outline-none font-black text-gray-900 text-sm shadow-xs"
                                    placeholder="0"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* VISTA ESCRITORIO (TABLA) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-gray-100 bg-gray-50/30 text-[11px] font-black text-gray-400 uppercase tracking-wider">
                          <th className="py-3.5 px-6">Estudiante</th>
                          {detalle.curso.criterios?.map((c: any) => (
                            <th key={c.id} className="py-3.5 px-4 text-center">
                              <span className="block text-gray-800 font-bold">{c.nombre}</span>
                              <span className="text-[10px] text-gray-400 font-black">({c.porcentaje}%)</span>
                            </th>
                          ))}
                          <th className="py-3.5 px-6 text-center font-black text-primary">Nota Mes {mesActivo}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 text-sm">
                        {estudiantesFiltradosCal.map((est: any) => {
                          const mesNum = typeof mesActivo === "number" ? mesActivo : 1;
                          const notaMes = calcularNotaMes(est.id, mesNum);
                          const finalColor = notaMes !== null && notaMes >= 70 
                            ? "text-emerald-600 bg-emerald-50" 
                            : notaMes !== null 
                            ? "text-red-600 bg-red-50" 
                            : "text-gray-400 bg-gray-50";

                          return (
                            <tr key={est.id} className="hover:bg-gray-50/50 transition-colors">
                              <td className="py-3.5 px-6">
                                <span className="font-bold text-gray-900 block">{est.nombres} {est.apellidos}</span>
                                <span className="text-xs font-mono text-gray-400 font-bold">{est.matricula}</span>
                              </td>

                              {detalle.curso.criterios?.map((crit: any) => {
                                const key = `${est.id}_${crit.id}_mes${mesNum}`;
                                const keyFallback = `${est.id}_${crit.id}`;
                                const val = notasMap[key] !== undefined 
                                  ? notasMap[key] 
                                  : (mesNum === 1 && notasMap[keyFallback] !== undefined ? notasMap[keyFallback] : "");

                                return (
                                  <td key={crit.id} className="py-3.5 px-4 text-center">
                                    <div className="inline-flex flex-col items-center">
                                      <input
                                        type="number"
                                        inputMode="decimal"
                                        min="0"
                                        max={crit.porcentaje}
                                        value={val}
                                        onChange={e => {
                                          const num = Math.min(Number(crit.porcentaje), Math.max(0, Number(e.target.value)));
                                          setNotasMap({ ...notasMap, [key]: num });
                                        }}
                                        className="w-16 text-center bg-gray-50 border border-gray-200 rounded-lg py-1.5 focus:border-primary focus:outline-none font-bold text-gray-800 text-sm"
                                        placeholder="0"
                                      />
                                      <span className="text-[10px] text-gray-400 font-medium mt-0.5">
                                        /{crit.porcentaje} pts
                                      </span>
                                    </div>
                                  </td>
                                );
                              })}

                              <td className="py-3.5 px-6 text-center">
                                <span className={`inline-block px-3 py-1 rounded-xl font-black text-sm ${finalColor}`}>
                                  {notaMes !== null ? `${notaMes} / 100` : "--"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {mesActivo !== "resumen" && (
                <div className="p-4 sm:p-5 bg-gray-50 border-t border-gray-100 flex flex-col sm:flex-row gap-3 sm:justify-between sm:items-center sticky bottom-0 z-20 backdrop-blur-md bg-white/95 shadow-lg sm:shadow-none">
                  <span className="text-xs text-gray-500 font-medium hidden sm:block">
                    Asienta las notas de los criterios de este mes. El sistema calculará el promedio ponderado.
                  </span>
                  <button
                    type="button"
                    disabled={saving || detalle.estudiantes.length === 0}
                    onClick={handleGuardarCalificaciones}
                    className="w-full sm:w-auto bg-primary hover:bg-primary-hover text-white px-6 py-3 rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-md shadow-primary/20 transition-all active:scale-95"
                  >
                    {saving ? (
                      <>
                        <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
                        Guardando Mes {mesActivo}...
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-[18px]">save</span>
                        Guardar Calificaciones Mes {mesActivo}
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
            );
          })()}
        </>
      )}
      </div>

      {/* ================= REPORTE IMPRESO: SÁBANA DE CALIFICACIONES (HOJA CARTA VERTICAL COMPACTA) ================= */}
      {detalle && (
        <div className="hidden print:block text-slate-900 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
          <style>{`@media print { @page { size: letter portrait; margin: 10mm; } }`}</style>
          <div className="border-b-2 border-[#990000] pb-2 mb-2.5 flex justify-between items-center gap-4">
            <div className="flex items-center gap-2.5">
              <img src="/rojo.png" alt="Crossover" className="h-8 w-auto object-contain" />
              <div>
                <p className="text-[9px] font-bold uppercase tracking-widest text-slate-500 leading-none">Centro Educativo Crossover</p>
                <p className="text-[11px] font-black text-slate-900 mt-0.5 leading-tight">{detalle.curso?.nombre}</p>
                <p className="text-[9px] text-slate-600 leading-tight">
                  Docente: <strong>{detalle.curso?.profesor?.nombre || "Sin asignar"}</strong> · Área: {detalle.curso?.tipo || "Instituto"}
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <h2 className="text-xs font-black uppercase text-[#990000] leading-tight">Sábana de Calificaciones</h2>
              <p className="text-[11px] font-bold text-slate-900 leading-tight">
                {mesActivo === "resumen" ? "Trimestre Completo" : `Período: Mes ${mesActivo}`}
              </p>
              <p className="text-[9px] text-slate-500">Emisión: {fecha} · Alumnos: {detalle.estudiantes.length}</p>
            </div>
          </div>

          {mesActivo === "resumen" ? (
            <table className="w-full text-left border-collapse text-[9.5px] leading-tight border border-slate-400">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-400 text-[8.5px] font-bold uppercase text-slate-800">
                  <th className="py-1 px-1.5 border-r border-slate-300 text-center w-6">#</th>
                  <th className="py-1 px-2 border-r border-slate-300">Estudiante</th>
                  <th className="py-1 px-1.5 border-r border-slate-300 text-center w-14">Mes 1</th>
                  <th className="py-1 px-1.5 border-r border-slate-300 text-center w-14">Mes 2</th>
                  <th className="py-1 px-1.5 border-r border-slate-300 text-center w-14">Mes 3</th>
                  <th className="py-1 px-1.5 border-r border-slate-300 text-center w-16">Promedio</th>
                  <th className="py-1 px-2 text-center w-20">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {detalle.estudiantes.map((est: any, idx: number) => {
                  const m1 = calcularNotaMes(est.id, 1);
                  const m2 = calcularNotaMes(est.id, 2);
                  const m3 = calcularNotaMes(est.id, 3);
                  const prom = calcularPromedioTotal(est.id, detalle.curso?.total_periodos || 3);
                  const estado = prom === null ? "En curso" : prom >= 70 ? "Aprobado" : "Reprobado";
                  return (
                    <tr key={est.id} className="break-inside-avoid">
                      <td className="py-1 px-1.5 border-r border-slate-300 text-center font-mono">{idx + 1}</td>
                      <td className="py-1 px-2 border-r border-slate-300">
                        <span className="font-bold text-slate-900">{est.nombres} {est.apellidos}</span>
                        {est.matricula && (
                          <span className="text-[8px] font-mono text-slate-400 ml-1.5">{est.matricula}</span>
                        )}
                      </td>
                      <td className="py-1 px-1.5 border-r border-slate-300 text-center font-mono">{m1 !== null ? m1 : "—"}</td>
                      <td className="py-1 px-1.5 border-r border-slate-300 text-center font-mono">{m2 !== null ? m2 : "—"}</td>
                      <td className="py-1 px-1.5 border-r border-slate-300 text-center font-mono">{m3 !== null ? m3 : "—"}</td>
                      <td className="py-1 px-1.5 border-r border-slate-300 text-center font-mono font-black">{prom !== null ? prom : "—"}</td>
                      <td className="py-1 px-2 text-center font-bold">{estado}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-[9.5px] leading-tight border border-slate-400">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-400 text-[8.5px] font-bold uppercase text-slate-800">
                  <th className="py-1 px-1.5 border-r border-slate-300 text-center w-6">#</th>
                  <th className="py-1 px-2 border-r border-slate-300">Estudiante</th>
                  {(detalle.curso?.criterios || []).map((c: any) => (
                    <th key={c.id} className="py-1 px-1 border-r border-slate-300 text-center">
                      {c.nombre} ({c.porcentaje}%)
                    </th>
                  ))}
                  <th className="py-1 px-1.5 text-center w-16">Total M{mesActivo}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {detalle.estudiantes.map((est: any, idx: number) => {
                  const totalMes = calcularNotaMes(est.id, typeof mesActivo === "number" ? mesActivo : 1);
                  return (
                    <tr key={est.id} className="break-inside-avoid">
                      <td className="py-1 px-1.5 border-r border-slate-300 text-center font-mono">{idx + 1}</td>
                      <td className="py-1 px-2 border-r border-slate-300">
                        <span className="font-bold text-slate-900">{est.nombres} {est.apellidos}</span>
                        {est.matricula && (
                          <span className="text-[8px] font-mono text-slate-400 ml-1.5">{est.matricula}</span>
                        )}
                      </td>
                      {(detalle.curso?.criterios || []).map((c: any) => {
                        const keyMes = `${est.id}_${c.id}_mes${mesActivo}`;
                        const val = notasMap[keyMes] !== undefined ? notasMap[keyMes] : (mesActivo === 1 ? notasMap[`${est.id}_${c.id}`] : undefined);
                        return (
                          <td key={c.id} className="py-1 px-1 border-r border-slate-300 text-center font-mono">
                            {val !== undefined && val !== null ? val : "—"}
                          </td>
                        );
                      })}
                      <td className="py-1 px-1.5 text-center font-mono font-black">
                        {totalMes !== null ? totalMes : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <div className="grid grid-cols-2 gap-12 pt-8 text-center text-[10px] break-inside-avoid">
            <div>
              <div className="border-t border-slate-800 pt-1.5 font-bold uppercase">Firma del Docente</div>
              <p className="text-slate-500 text-[9px]">{detalle.curso?.profesor?.nombre || "Docente titular"}</p>
            </div>
            <div>
              <div className="border-t border-slate-800 pt-1.5 font-bold uppercase">Dirección Académica</div>
              <p className="text-slate-500 text-[9px]">Revisado / Autorizado</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
