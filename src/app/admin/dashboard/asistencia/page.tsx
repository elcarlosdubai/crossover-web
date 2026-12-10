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

  const cursosFiltrados = (data?.resumenCursos || []).filter((c: any) => {
    const q = busqueda.toLowerCase().trim();
    if (!q) return true;
    const prof = c.profesor?.nombre || "";
    return `${c.nombre} ${c.tipo} ${prof}`.toLowerCase().includes(q);
  });

  const cursosPaginados = cursosFiltrados.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="max-w-6xl mx-auto">
      <div className="print:hidden">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2.5 py-0.5 rounded-full">
              Supervisión de Dirección
            </span>
          </div>
          <h1 className="text-3xl font-display font-black text-gray-900 tracking-tight">
            Auditoría de Asistencias del Instituto
          </h1>
          <p className="text-gray-500 font-medium">
            Control en vivo: supervisa qué maestros pasaron lista hoy y el porcentaje de asistencia de cada aula.
          </p>
        </div>

        {/* Date Picker + Botón Imprimir Reporte */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openPrintForCurso()}
            disabled={!data?.resumenCursos?.length}
            className="px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 transition"
          >
            <span className="material-symbols-outlined text-[17px]">print</span>
            <span>Imprimir Reporte</span>
          </button>
          <div className="flex items-center gap-3 bg-white border border-gray-200 p-2 rounded-2xl shadow-sm">
            <span className="material-symbols-outlined text-gray-400 pl-2">calendar_month</span>
            <input 
              type="date" 
              value={fecha}
              onChange={e => setFecha(e.target.value)}
              className="text-sm font-bold text-gray-800 bg-transparent focus:outline-none pr-3"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="p-16 text-center bg-white rounded-2xl border border-gray-100">
          <span className="material-symbols-outlined text-4xl text-gray-300 animate-spin mb-2">progress_activity</span>
          <p className="text-gray-500 font-medium">Calculando métricas de asistencia...</p>
        </div>
      ) : !data ? (
        <p className="text-red-500 font-bold">Error cargando auditoría de asistencias.</p>
      ) : (
        <>
          {/* Top KPIs Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
              <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Promedio Asistencia</span>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-emerald-600">{data.kpis.promedioGeneral}%</span>
                <span className="text-xs font-bold text-gray-400">Hoy</span>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
              <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Alumnos Presentes</span>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-blue-600">{data.kpis.totalPresentesHoy}</span>
                <span className="text-xs font-bold text-gray-400">estudiantes</span>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
              <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Ausencias del Día</span>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-red-600">{data.kpis.totalAusenciasHoy}</span>
                <span className="text-xs font-bold text-red-500 bg-red-50 px-2 py-0.5 rounded-md">Por Filtrar</span>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
              <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">Cursos Activos</span>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-gray-900">{data.kpis.totalCursos}</span>
                <span className="text-xs font-bold text-gray-400">aulas</span>
              </div>
            </div>
          </div>

          {/* Table of Courses Attendance Status */}
          <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden mb-4">
            <div className="p-5 border-b border-gray-100 bg-gray-50/50 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
              <div>
                <h3 className="font-black text-gray-900">Estado de Pase de Lista por Clase</h3>
                <span className="text-xs text-gray-500 font-medium">Fecha evaluada: {fecha}</span>
              </div>
              <input
                type="text"
                value={busqueda}
                onChange={(e) => {
                  setPage(1);
                  setBusqueda(e.target.value);
                }}
                placeholder="Buscar curso o profesor..."
                className="w-full sm:w-64 px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-medium focus:outline-none focus:border-primary"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/30 text-gray-400 text-xs font-bold uppercase tracking-wider">
                    <th className="py-4 px-6">Curso / Materia</th>
                    <th className="py-4 px-6">Profesor Titular</th>
                    <th className="py-4 px-6 text-center">Estado de Lista</th>
                    <th className="py-4 px-6 text-center">Presentes</th>
                    <th className="py-4 px-6 text-center">Ausentes</th>
                    <th className="py-4 px-6 text-center">% Asistencia</th>
                    <th className="py-4 px-6 text-right">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {cursosPaginados.map((c: any) => (
                    <tr key={c.id} className="hover:bg-gray-50 transition-colors">
                      <td className="py-4 px-6">
                        <p className="font-bold text-gray-900">{c.nombre}</p>
                        <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">{c.tipo}</span>
                      </td>
                      <td className="py-4 px-6 font-medium text-gray-700">
                        {c.profesor ? c.profesor.nombre : "Sin asignar"}
                      </td>
                      <td className="py-4 px-6 text-center">
                        {c.listaTomada ? (
                          <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 text-xs font-bold px-3 py-1 rounded-full border border-emerald-200">
                            <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Lista Tomada
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-700 text-xs font-bold px-3 py-1 rounded-full border border-amber-200">
                            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span> Pendiente por Maestro
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-6 text-center font-bold text-emerald-600">
                        {c.presentes}
                      </td>
                      <td className="py-4 px-6 text-center font-bold text-red-600">
                        {c.ausentes}
                      </td>
                      <td className="py-4 px-6 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <span className="font-black text-gray-900">{c.porcentajeAsistencia}%</span>
                          <div className="w-16 h-2 bg-gray-100 rounded-full overflow-hidden">
                            <div 
                              className={`h-full rounded-full ${c.porcentajeAsistencia >= 80 ? 'bg-emerald-500' : 'bg-red-500'}`}
                              style={{ width: `${c.porcentajeAsistencia}%` }}
                            ></div>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openPrintForCurso(c.id)}
                          className="text-slate-700 hover:text-slate-900 font-bold text-xs bg-slate-100 hover:bg-slate-200 py-1.5 px-2.5 rounded-lg mr-2 cursor-pointer transition-all"
                          title="Imprimir reporte de asistencia de este curso"
                        >
                          Imprimir
                        </button>
                        <button 
                          onClick={() => setSelectedCurso(c)}
                          className="text-blue-600 hover:text-blue-800 font-bold text-xs bg-blue-50 hover:bg-blue-100 py-1.5 px-3 rounded-lg transition-all"
                        >
                          Ver Lista
                        </button>
                      </td>
                    </tr>
                  ))}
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
