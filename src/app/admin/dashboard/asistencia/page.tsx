"use client";
import React, { useState, useEffect } from "react";
import { getAuditoriaAsistenciasDirector, getReporteAsistenciaCursoAction } from "@/app/actions/asistencia";
import { getTodayRD } from "@/lib/dateRD";
import PaginationBar from "@/components/ui/PaginationBar";

export default function AsistenciaDirectorPage() {
  const [data, setData] = useState<any>(null);
  const [fecha, setFecha] = useState(getTodayRD());
  const [loading, setLoading] = useState(true);
  const [selectedCurso, setSelectedCurso] = useState<any>(null);
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<"TODAS" | "PENDIENTES" | "TOMADAS">("TODAS");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 15;

  // Reporte Impreso Flexible (Mensual / Trimestre / Rango)
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printCursoId, setPrintCursoId] = useState("");
  const [printInicio, setPrintInicio] = useState(() => `${getTodayRD().slice(0, 7)}-01`);
  const [printFin, setPrintFin] = useState(() => getTodayRD());
  const [printModo, setPrintModo] = useState<"auto" | "resumen">("auto");
  const [loadingPrint, setLoadingPrint] = useState(false);
  const [reportePrint, setReportePrint] = useState<any>(null);

  const openPrintForCurso = (cursoId?: string) => {
    const targetId = cursoId || data?.resumenCursos?.[0]?.id || "";
    setPrintCursoId(targetId);
    setPrintModalOpen(true);
  };

  const handleGenerarEImprimir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!printCursoId) return;
    setLoadingPrint(true);
    const res = await getReporteAsistenciaCursoAction({
      cursoId: printCursoId,
      fechaInicio: printInicio,
      fechaFin: printFin,
    });
    setLoadingPrint(false);
    if (res.success) {
      setReportePrint(res);
      setPrintModalOpen(false);
      setTimeout(() => window.print(), 180);
    } else {
      alert("Error generando reporte: " + res.error);
    }
  };

  useEffect(() => {
    loadAuditoria(fecha);
  }, [fecha]);

  async function loadAuditoria(f: string) {
    setLoading(true);
    setPage(1);
    const res = await getAuditoriaAsistenciasDirector(f);
    setData(res);
    setLoading(false);
  }

  const resumenTodos = data?.resumenCursos || [];
  const totalTomadas = resumenTodos.filter((c: any) => c.listaTomada).length;
  const totalPendientes = resumenTodos.length - totalTomadas;

  const cursosFiltrados = resumenTodos.filter((c: any) => {
    if (filtroEstado === "PENDIENTES" && c.listaTomada) return false;
    if (filtroEstado === "TOMADAS" && !c.listaTomada) return false;
    const q = busqueda.toLowerCase().trim();
    if (!q) return true;
    const prof = c.profesor?.nombre || "";
    return `${c.nombre} ${c.tipo} ${prof}`.toLowerCase().includes(q);
  });

  const cursosPaginados = cursosFiltrados.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      <div className="print:hidden space-y-6">
      {/* Header Limpio y Uniforme */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Auditoría de Asistencias
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Control en vivo de listas pasadas por aula y porcentaje de asistencia diario.
          </p>
        </div>

        {/* Date Picker + Botón Imprimir Reporte (misma altura h-9) */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 h-9 rounded-xl">
            <span className="material-symbols-outlined text-slate-400 text-[16px]">calendar_month</span>
            <input 
              type="date"
              aria-label="Fecha de auditoría"
              value={fecha}
              onChange={e => setFecha(e.target.value)}
              className="text-xs font-bold text-slate-800 bg-transparent focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => openPrintForCurso()}
            disabled={!data?.resumenCursos?.length}
            className="px-3.5 h-9 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50 transition whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[16px]">print</span>
            <span>Imprimir Reporte</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-14 text-center bg-white rounded-2xl border border-slate-200/90 shadow-2xs">
          <span className="material-symbols-outlined text-4xl text-slate-300 animate-spin mb-2">progress_activity</span>
          <p className="text-slate-500 font-medium text-xs">Calculando métricas de asistencia...</p>
        </div>
      ) : !data ? (
        <p className="text-[#990000] font-bold text-sm">Error cargando auditoría de asistencias.</p>
      ) : (
        <>
          {/* 4 Tarjetas KPI Ejecutivas (mismo estándar que Dashboard y Ponche) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Asistencia</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">{fecha}</span>
              </div>
              <div>
                <p className={`text-3xl font-black tracking-tight leading-none ${data.kpis.promedioGeneral >= 80 ? "text-emerald-700" : "text-amber-600"}`}>
                  {data.kpis.promedioGeneral}%
                </p>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-3">
                  <div
                    className={`h-full rounded-full transition-all ${data.kpis.promedioGeneral >= 80 ? "bg-emerald-500" : "bg-amber-500"}`}
                    style={{ width: `${Math.min(100, Math.max(0, data.kpis.promedioGeneral || 0))}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Presentes</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                  en aula
                </span>
              </div>
              <div>
                <p className="text-3xl font-black text-slate-900 tracking-tight leading-none">{data.kpis.totalPresentesHoy}</p>
                <p className="text-[11px] text-slate-500 font-medium mt-2">Estudiantes registrados presentes</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Ausencias</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-[#990000] border border-red-200/70">
                  en la fecha
                </span>
              </div>
              <div>
                <p className="text-3xl font-black text-[#990000] tracking-tight leading-none">{data.kpis.totalAusenciasHoy}</p>
                <p className="text-[11px] text-slate-500 font-medium mt-2">Notificadas para seguimiento</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Aulas Auditadas</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                  {totalTomadas} / {data.kpis.totalCursos}
                </span>
              </div>
              <div>
                <p className="text-3xl font-black text-slate-900 tracking-tight leading-none">{data.kpis.totalCursos}</p>
                <p className="text-[11px] text-slate-500 font-medium mt-2">
                  {totalPendientes === 0 ? "Todas las listas pasadas" : `${totalPendientes} pendientes por maestro`}
                </p>
              </div>
            </div>
          </div>

          {/* Tabla de Estado de Pase de Lista por Clase */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl h-9 self-start text-xs font-bold">
                <button
                  type="button"
                  onClick={() => { setPage(1); setFiltroEstado("TODAS"); }}
                  className={`px-3 h-7 rounded-lg transition cursor-pointer ${
                    filtroEstado === "TODAS" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Todas ({resumenTodos.length})
                </button>
                <button
                  type="button"
                  onClick={() => { setPage(1); setFiltroEstado("PENDIENTES"); }}
                  className={`px-3 h-7 rounded-lg transition cursor-pointer ${
                    filtroEstado === "PENDIENTES" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Pendientes ({totalPendientes})
                </button>
                <button
                  type="button"
                  onClick={() => { setPage(1); setFiltroEstado("TOMADAS"); }}
                  className={`px-3 h-7 rounded-lg transition cursor-pointer ${
                    filtroEstado === "TOMADAS" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Tomadas ({totalTomadas})
                </button>
              </div>

              <div className="relative w-full md:w-64 shrink-0">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-[16px]">search</span>
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => {
                    setPage(1);
                    setBusqueda(e.target.value);
                  }}
                  placeholder="Buscar curso o profesor..."
                  className="w-full pl-8 pr-3 h-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:outline-none focus:border-slate-400"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-400 text-[11px] font-bold uppercase tracking-wider">
                    <th className="py-3 px-5">Curso / Materia</th>
                    <th className="py-3 px-4">Profesor Titular</th>
                    <th className="py-3 px-4 text-center">Estado de Lista</th>
                    <th className="py-3 px-4 text-center">Presentes</th>
                    <th className="py-3 px-4 text-center">Ausentes</th>
                    <th className="py-3 px-4 text-center">% Asistencia</th>
                    <th className="py-3 px-5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cursosPaginados.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        No hay aulas que coincidan con el filtro actual.
                      </td>
                    </tr>
                  ) : (
                    cursosPaginados.map((c: any) => (
                      <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-5">
                          <p className="font-bold text-slate-900">{c.nombre}</p>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{c.tipo}</span>
                        </td>
                        <td className="py-3.5 px-4 font-medium text-slate-700 whitespace-nowrap">
                          {c.profesor ? c.profesor.nombre : <span className="text-slate-400">Sin asignar</span>}
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          {c.listaTomada ? (
                            <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-emerald-200/70">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Lista tomada
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-800 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-amber-200/70">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span> Pendiente
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono font-bold text-emerald-700">
                          {c.presentes}
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono font-bold text-[#990000]">
                          {c.ausentes}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <span className="font-mono font-bold text-slate-900 w-9 text-right">{c.porcentajeAsistencia}%</span>
                            <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div 
                                className={`h-full rounded-full ${c.porcentajeAsistencia >= 80 ? "bg-emerald-500" : "bg-[#990000]"}`}
                                style={{ width: `${c.porcentajeAsistencia}%` }}
                              ></div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openPrintForCurso(c.id)}
                            className="text-slate-600 hover:text-slate-900 font-bold text-[11px] bg-white border border-slate-200 hover:bg-slate-50 py-1 px-2.5 rounded-lg mr-1.5 cursor-pointer transition"
                            title="Imprimir reporte de asistencia de este curso"
                          >
                            Imprimir
                          </button>
                          <button 
                            type="button"
                            onClick={() => setSelectedCurso(c)}
                            className="text-slate-800 hover:text-[#990000] font-bold text-[11px] bg-slate-100 hover:bg-red-50 py-1 px-2.5 rounded-lg cursor-pointer transition"
                          >
                            Ver Lista
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mb-8">
            <PaginationBar
              page={page}
              pageSize={PAGE_SIZE}
              total={cursosFiltrados.length}
              onPageChange={setPage}
              label="aulas"
            />
          </div>

          {/* Modal Detalle de Alumnos de ese curso */}
          {selectedCurso && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl">
                <div className="flex justify-between items-center mb-4 border-b border-gray-100 pb-3">
                  <div>
                    <h3 className="text-xl font-black text-gray-900">{selectedCurso.nombre}</h3>
                    <p className="text-xs text-gray-400">Pase de lista del {fecha}</p>
                  </div>
                  <button onClick={() => setSelectedCurso(null)} className="text-gray-400 hover:text-gray-700">
                    <span className="material-symbols-outlined">close</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-80 overflow-y-auto mb-4">
                  {(!selectedCurso.detalleEstudiantes || selectedCurso.detalleEstudiantes.length === 0) ? (
                    <div className="text-center py-8 text-gray-400 text-sm">
                      El profesor no ha registrado asistencia en esta fecha.
                    </div>
                  ) : (
                    selectedCurso.detalleEstudiantes.map((a: any) => (
                      <div key={a.id} className="flex justify-between items-center p-3 bg-gray-50 rounded-xl text-xs font-bold">
                        <div>
                          <p className="text-gray-900">{a.estudiante?.nombres} {a.estudiante?.apellidos}</p>
                          <span className="text-[10px] text-gray-400 font-normal">Matrícula: {a.estudiante?.matricula}</span>
                        </div>
                        <span className={`px-2.5 py-1 rounded-full uppercase tracking-wider text-[10px] font-black ${
                          a.estado === 'PRESENTE' ? 'bg-emerald-100 text-emerald-700' :
                          a.estado === 'AUSENTE' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                        }`}>
                          {a.estado}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <button 
                  onClick={() => setSelectedCurso(null)} 
                  className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-2.5 rounded-xl text-xs"
                >
                  Cerrar
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal Configurar Reporte Impreso de Asistencia */}
      {printModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleGenerarEImprimir} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">Imprimir Reporte de Asistencia</h3>
                <p className="text-xs text-slate-500">Hoja normal tamaño Carta vertical</p>
              </div>
              <button type="button" onClick={() => setPrintModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Curso / Sección</label>
              <select
                value={printCursoId}
                onChange={(e) => setPrintCursoId(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900"
              >
                {(data?.resumenCursos || []).map((c: any) => (
                  <option key={c.id} value={c.id}>{c.nombre}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Atajos de período</label>
              <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => {
                    const b = new Date(`${getTodayRD()}T12:00:00`);
                    const s = new Date(b.getFullYear(), b.getMonth(), 1);
                    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                    setPrintInicio(fmt(s));
                    setPrintFin(getTodayRD());
                  }}
                  className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
                >
                  Mes Actual
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const b = new Date(`${getTodayRD()}T12:00:00`);
                    const s = new Date(b.getFullYear(), b.getMonth() - 1, 1);
                    const e = new Date(b.getFullYear(), b.getMonth(), 0);
                    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                    setPrintInicio(fmt(s));
                    setPrintFin(fmt(e));
                  }}
                  className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
                >
                  Mes Anterior
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const b = new Date(`${getTodayRD()}T12:00:00`);
                    const s = new Date(b.getFullYear(), b.getMonth() - 2, 1);
                    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                    setPrintInicio(fmt(s));
                    setPrintFin(getTodayRD());
                  }}
                  className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
                >
                  Trimestre (3M)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Desde</label>
                <input
                  type="date"
                  required
                  value={printInicio}
                  onChange={(e) => setPrintInicio(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Hasta</label>
                <input
                  type="date"
                  required
                  value={printFin}
                  onChange={(e) => setPrintFin(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Formato de hoja</label>
              <select
                value={printModo}
                onChange={(e) => setPrintModo(e.target.value as "auto" | "resumen")}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
              >
                <option value="auto">Automático (Día por día si es mensual / Resumen si es trimestre)</option>
                <option value="resumen">Resumen Acumulado (P, T, A, E y %)</option>
              </select>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPrintModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loadingPrint}
                className="flex-1 py-2.5 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {loadingPrint ? "Preparando..." : "Imprimir"}
              </button>
            </div>
          </form>
        </div>
      )}
      </div>

      {/* ================= DOCUMENTO IMPRIMIBLE DE ASISTENCIA (HOJA CARTA VERTICAL) ================= */}
      {reportePrint && (
        <div className="hidden print:block text-slate-900 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
          <div className="border-b-2 border-[#990000] pb-3 mb-4 flex justify-between items-center gap-4">
            <div className="flex items-center gap-3">
              <img src="/rojo.png" alt="Crossover" className="h-10 w-auto object-contain" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Centro Educativo Crossover</p>
                <p className="text-xs font-black text-slate-900 mt-0.5">{reportePrint.curso?.nombre}</p>
                <p className="text-[10px] text-slate-600">
                  Docente: <strong>{reportePrint.curso?.profesor}</strong> · Área: {reportePrint.curso?.tipo}
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <h2 className="text-sm font-black uppercase text-[#990000]">Reporte Oficial de Asistencia</h2>
              <p className="text-xs font-bold text-slate-900">Período: {reportePrint.fechaInicio} al {reportePrint.fechaFin}</p>
              <p className="text-[10px] text-slate-500">
                Alumnos: {reportePrint.rows.length} · Clases: {reportePrint.fechas.length}
              </p>
            </div>
          </div>

          {printModo === "auto" && reportePrint.fechas.length > 0 && reportePrint.fechas.length <= 12 ? (
            <table className="w-full text-left border-collapse text-[9.5px] border border-slate-400">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-400 text-[8.5px] font-bold uppercase text-slate-800">
                  <th className="py-1.5 px-1.5 border-r border-slate-300 text-center w-6">#</th>
                  <th className="py-1.5 px-2 border-r border-slate-300">Estudiante</th>
                  {reportePrint.fechas.map((f: string) => (
                    <th key={f} className="py-1.5 px-1 border-r border-slate-300 text-center font-mono">
                      {f.slice(8, 10)}/{f.slice(5, 7)}
                    </th>
                  ))}
                  <th className="py-1.5 px-1.5 text-center">% Asist.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {reportePrint.rows.map((r: any, idx: number) => (
                  <tr key={r.id} className="break-inside-avoid">
                    <td className="py-1 px-1.5 border-r border-slate-300 text-center font-mono">{idx + 1}</td>
                    <td className="py-1 px-2 border-r border-slate-300 font-bold">{r.nombre}</td>
                    {reportePrint.fechas.map((f: string) => (
                      <td key={f} className="py-1 px-1 border-r border-slate-300 text-center font-mono font-bold">
                        {r.porFecha[f] || "—"}
                      </td>
                    ))}
                    <td className="py-1 px-1.5 text-center font-mono font-black">{r.pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-[10px] border border-slate-400">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-400 text-[9px] font-bold uppercase text-slate-800">
                  <th className="py-1.5 px-2 border-r border-slate-300 text-center w-7">#</th>
                  <th className="py-1.5 px-2 border-r border-slate-300">Estudiante</th>
                  <th className="py-1.5 px-2 border-r border-slate-300 text-center">Presentes</th>
                  <th className="py-1.5 px-2 border-r border-slate-300 text-center">Tardanzas</th>
                  <th className="py-1.5 px-2 border-r border-slate-300 text-center">Ausencias</th>
                  <th className="py-1.5 px-2 border-r border-slate-300 text-center">Excusados</th>
                  <th className="py-1.5 px-2 border-r border-slate-300 text-center">Total</th>
                  <th className="py-1.5 px-2 text-center">% Asist.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {reportePrint.rows.map((r: any, idx: number) => (
                  <tr key={r.id} className="break-inside-avoid">
                    <td className="py-1.5 px-2 border-r border-slate-300 text-center font-mono">{idx + 1}</td>
                    <td className="py-1.5 px-2 border-r border-slate-300 font-bold">
                      {r.nombre}
                      <span className="block text-[8.5px] font-normal text-slate-500">{r.matricula}</span>
                    </td>
                    <td className="py-1.5 px-2 border-r border-slate-300 text-center font-mono">{r.presentes}</td>
                    <td className="py-1.5 px-2 border-r border-slate-300 text-center font-mono">{r.tardanzas}</td>
                    <td className="py-1.5 px-2 border-r border-slate-300 text-center font-mono font-bold">{r.ausencias}</td>
                    <td className="py-1.5 px-2 border-r border-slate-300 text-center font-mono">{r.excusados}</td>
                    <td className="py-1.5 px-2 border-r border-slate-300 text-center font-mono">{r.total}</td>
                    <td className="py-1.5 px-2 text-center font-mono font-black">{r.pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <p className="text-[9px] text-slate-500 mt-2">
            Leyenda: P = Presente · T = Tardanza · A = Ausente · E = Excusado
          </p>

          <div className="grid grid-cols-2 gap-12 pt-14 text-center text-[11px]">
            <div>
              <div className="border-t border-slate-800 pt-2 font-bold uppercase">Firma del Docente</div>
              <p className="text-slate-500">{reportePrint.curso?.profesor}</p>
            </div>
            <div>
              <div className="border-t border-slate-800 pt-2 font-bold uppercase">Dirección Académica</div>
              <p className="text-slate-500">Revisado / Autorizado</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
