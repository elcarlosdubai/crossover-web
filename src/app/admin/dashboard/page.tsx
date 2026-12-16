"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { getDirectorDashboardMetrics } from "@/app/actions/directorDashboard";
import { getDetalleCursoDocente } from "@/app/actions/docente";
import { getRecepcionDashboardMetrics } from "@/app/actions/recepcion";
import {
  getEstadoWhatsAppAction,
  conectarWhatsAppAction,
  desconectarWhatsAppAction,
} from "@/app/actions/whatsapp";

import { createClient } from "@/utils/supabase/client";
import { getCursosDocente } from "@/app/actions/docente";
import ProfesorPortal from "@/components/dashboard/ProfesorPortal";
import RecepcionPortal from "@/components/dashboard/RecepcionPortal";
import CajaPortal from "@/components/dashboard/CajaPortal";
import PaginationBar from "@/components/ui/PaginationBar";

export default function DashboardHome() {
  const [userRole, setUserRole] = useState<string>("admin");
  const [userNombre, setUserNombre] = useState<string>("");
  const [userEmail, setUserEmail] = useState<string>("");
  const [teacherCursos, setTeacherCursos] = useState<any[]>([]);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Modal táctil para inspección inmediata de un aula
  const [selectedCursoModal, setSelectedCursoModal] = useState<any>(null);
  const [loadingAulaModal, setLoadingAulaModal] = useState(false);
  const [detalleAula, setDetalleAula] = useState<any>(null);

  // Estados específicos para Dashboard de Recepción
  const [recepcionData, setRecepcionData] = useState<any>(null);
  const [waStatus, setWaStatus] = useState<{
    status: "disconnected" | "connecting" | "qr_ready" | "connected";
    qrCodeDataUrl: string | null;
    phoneNumber: string | null;
    lastConnected: string | null;
  }>({
    status: "disconnected",
    qrCodeDataUrl: null,
    phoneNumber: null,
    lastConnected: null,
  });
  const [cargandoWa, setCargandoWa] = useState(false);
  const [waModalOpen, setWaModalOpen] = useState(false);

  // Filtros táctiles del Director en iPad
  const [dirTab, setDirTab] = useState<"aulas" | "alertas" | "recepcion">("aulas");
  const [dirSoloHoy, setDirSoloHoy] = useState(true);
  const [dirEstadoFilter, setDirEstadoFilter] = useState<"TODAS" | "PENDIENTES" | "PASADAS">("TODAS");
  const [dirTipoFilter, setDirTipoFilter] = useState("TODOS");
  const [dirSearch, setDirSearch] = useState("");
  const [dirPage, setDirPage] = useState(1);
  const DIR_PAGE_SIZE = 12;
  const [refreshingDir, setRefreshingDir] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      let currentRole = "admin";

      if (user) {
        const { data: prof } = await supabase
          .from('perfiles_usuarios')
          .select('nombre, rol')
          .eq('id', user.id)
          .maybeSingle();

        const role = prof?.rol || (user.email?.includes('profesor') ? 'profesor' : user.email?.includes('director') ? 'director' : user.email?.includes('recepcion') ? 'recepcion' : 'admin');
        currentRole = role;
        setUserRole(role);
        setUserNombre(prof?.nombre || user.email?.split('@')[0] || "Usuario");
        setUserEmail(user.email || "");

        if (role === 'profesor') {
          const list = await getCursosDocente(user.email || "", role);
          setTeacherCursos(list);
          setLoading(false);
          return;
        }

        if (role === 'recepcion') {
          const rData = await getRecepcionDashboardMetrics();
          setRecepcionData(rData);
          consultarEstadoWhatsApp();
          setLoading(false);
          return;
        }

        if (role === 'caja') {
          setLoading(false);
          return;
        }
      }

      const metrics = await getDirectorDashboardMetrics();
      setData(metrics);
      setLastUpdated(new Date().toLocaleTimeString("es-DO", { hour: "2-digit", minute: "2-digit" }));
      consultarEstadoWhatsApp();
      setLoading(false);
    }
    load();
  }, []);

  const refreshDirectorData = async () => {
    setRefreshingDir(true);
    const [metrics] = await Promise.all([
      getDirectorDashboardMetrics(),
      consultarEstadoWhatsApp(),
    ]);
    setData(metrics);
    setLastUpdated(new Date().toLocaleTimeString("es-DO", { hour: "2-digit", minute: "2-digit" }));
    setRefreshingDir(false);
  };

  // Auto-refresco silencioso cada 45s para el Director / Admin en iPad
  useEffect(() => {
    if (userRole !== "director" && userRole !== "admin") return;
    const timer = setInterval(() => {
      refreshDirectorData();
    }, 45000);
    return () => clearInterval(timer);
  }, [userRole]);

  const consultarEstadoWhatsApp = async () => {
    try {
      const data = await getEstadoWhatsAppAction();
      if (!data.error) {
        setWaStatus({
          status: data.status,
          qrCodeDataUrl: data.qrCodeDataUrl,
          phoneNumber: data.phoneNumber,
          lastConnected: data.lastConnected,
        });
      }
    } catch (err) {
      console.error("Error consultando estado WhatsApp:", err);
    }
  };

  const handleConectarWhatsApp = async () => {
    setCargandoWa(true);
    try {
      const data = await conectarWhatsAppAction();
      setWaStatus({
        status: data.status,
        qrCodeDataUrl: data.qrCodeDataUrl,
        phoneNumber: data.phoneNumber,
        lastConnected: data.lastConnected,
      });
    } catch (err) {
      console.error("Error conectando WhatsApp:", err);
    } finally {
      setCargandoWa(false);
    }
  };

  const handleDesconectarWhatsApp = async () => {
    if (!confirm("¿Deseas desconectar la sesión de WhatsApp del centro?")) return;
    setCargandoWa(true);
    try {
      const data = await desconectarWhatsAppAction();
      setWaStatus({
        status: data.status,
        qrCodeDataUrl: data.qrCodeDataUrl,
        phoneNumber: data.phoneNumber,
        lastConnected: data.lastConnected,
      });
    } catch (err) {
      console.error("Error desconectando WhatsApp:", err);
    } finally {
      setCargandoWa(false);
    }
  };

  const abrirInspeccionAula = async (curso: any) => {
    setSelectedCursoModal(curso);
    setLoadingAulaModal(true);
    const res = await getDetalleCursoDocente(curso.id, data?.fechaHoy);
    setDetalleAula(res);
    setLoadingAulaModal(false);
  };

  const kpis = data?.kpis || {
    totalEstudiantesActivos: 0,
    totalDocentes: 0,
    totalCursos: 0,
    totalAulasHoy: 0,
    pctAsistenciaHoy: 100,
    presentesHoy: 0,
    ausenciasHoy: 0,
    tardanzasHoy: 0,
    aulasConListaTomada: 0,
    aulasPendientes: 0
  };

  const pctAsist = kpis.pctAsistenciaHoy;
  const pctColor = pctAsist >= 85 ? "text-emerald-600" : pctAsist >= 75 ? "text-amber-600" : "text-red-600";

  // VISTA ESPECIALIZADA PARA RECEPCIÓN & CAJA
  if (userRole === "recepcion") {
    return (
      <>
        <RecepcionPortal
          userName={userNombre}
          waStatus={waStatus}
          onOpenWaModal={() => {
            setWaModalOpen(true);
            consultarEstadoWhatsApp();
          }}
        />
        {/* MODAL PARA VINCULAR QR DE WHATSAPP (RESPONSABILIDAD DE RECEPCIÓN) */}
        {waModalOpen && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-200 space-y-4 animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <span className="material-symbols-outlined text-lg">qr_code_scanner</span>
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-gray-900">Línea Oficial WhatsApp</h3>
                    <p className="text-[10px] text-gray-400">Vincular cuenta del centro para envíos automáticos</p>
                  </div>
                </div>
                <button
                  onClick={() => setWaModalOpen(false)}
                  className="text-gray-400 hover:text-gray-700 cursor-pointer p-1"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              <div className="text-center py-4 space-y-3">
                {waStatus.status === "connected" ? (
                  <div className="space-y-3">
                    <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                      <span className="material-symbols-outlined text-3xl font-black">check_circle</span>
                    </div>
                    <h4 className="text-base font-black text-gray-900">¡WhatsApp Vinculado con Éxito!</h4>
                    <p className="text-xs text-gray-500">
                      Línea activa: <strong className="font-mono text-gray-800">+{waStatus.phoneNumber}</strong>
                    </p>
                    <p className="text-[11px] text-gray-400">
                      Los mensajes de preinscripción y ausencias se enviarán directamente desde este número.
                    </p>
                    <div className="pt-2">
                      <button
                        onClick={handleDesconectarWhatsApp}
                        disabled={cargandoWa}
                        className="text-xs font-bold text-red-600 hover:text-red-700 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {cargandoWa ? "Desconectando..." : "Desvincular este dispositivo"}
                      </button>
                    </div>
                  </div>
                ) : waStatus.qrCodeDataUrl ? (
                  <div className="space-y-3">
                    <p className="text-xs text-gray-600 font-medium">
                      Abre WhatsApp en el celular institucional, ve a <strong>Dispositivos vinculados</strong> y escanea este código:
                    </p>
                    <div className="p-3 bg-white border-2 border-dashed border-emerald-300 rounded-2xl inline-block shadow-sm">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={waStatus.qrCodeDataUrl} alt="QR Code WhatsApp" className="w-48 h-48 mx-auto" />
                    </div>
                    <button
                      onClick={consultarEstadoWhatsApp}
                      className="text-xs font-bold text-emerald-700 hover:underline block mx-auto cursor-pointer"
                    >
                      🔄 Ya lo escaneé (Actualizar estado)
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="w-16 h-16 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center mx-auto">
                      <span className="material-symbols-outlined text-3xl">phone_iphone</span>
                    </div>
                    <p className="text-xs text-gray-600">
                      La sesión de WhatsApp no está iniciada en este momento.
                    </p>
                    <button
                      onClick={handleConectarWhatsApp}
                      disabled={cargandoWa}
                      className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider shadow-md transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {cargandoWa ? "Generando QR..." : "Generar Código QR de Conexión"}
                    </button>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-gray-100 flex justify-end">
                <button
                  onClick={() => setWaModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-gray-100 text-gray-700 font-bold text-xs hover:bg-gray-200 cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  // VISTA ESPECIALIZADA PARA CAJA
  if (userRole === "caja") {
    return <CajaPortal cajeroNombre={userNombre || "Caja"} />;
  }

  // VISTA ESPECIALIZADA PARA EL PROFESOR (Panel Docente)
  if (userRole === "profesor") {
    return (
      <ProfesorPortal
        userEmail={userEmail}
        userName={userNombre}
        userRole={userRole}
        initialCursos={teacherCursos}
      />
    );
  }

  const aulasFiltradas = (data?.cumplimientoAulas || []).filter((aula: any) => {
    if (dirSoloHoy && !aula.tieneClaseHoy) return false;
    if (dirEstadoFilter === "PENDIENTES" && aula.listaTomada) return false;
    if (dirEstadoFilter === "PASADAS" && !aula.listaTomada) return false;
    if (dirTipoFilter !== "TODOS" && aula.tipo !== dirTipoFilter) return false;
    const q = dirSearch.toLowerCase().trim();
    if (q && !`${aula.nombre} ${aula.profesor}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const aulasScopeCount = (data?.cumplimientoAulas || []).filter((a: any) => !dirSoloHoy || a.tieneClaseHoy);

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6 pb-12 px-1 sm:px-2">
      
      {/* 1. HEADER LIMPIO Y EJECUTIVO */}
      <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight leading-none">
            Resumen del Centro
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-1">
            {lastUpdated ? `En vivo · Actualizado ${lastUpdated}` : "Estado operativo de hoy"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={refreshDirectorData}
            disabled={refreshingDir}
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold px-3 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <span className={`material-symbols-outlined text-[16px] ${refreshingDir ? "animate-spin" : ""}`}>refresh</span>
            <span>{refreshingDir ? "Actualizando..." : "Actualizar"}</span>
          </button>

          <Link
            href="/admin/dashboard/asistencia"
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold px-3 py-2 rounded-xl transition flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px]">fact_check</span>
            <span>Auditar</span>
          </Link>

          <Link
            href="/admin/dashboard/cursos"
            className="bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold px-3.5 py-2 rounded-xl transition shadow-xs flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px]">add</span>
            <span>Nuevo Curso</span>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200/90 shadow-2xs">
          <span className="material-symbols-outlined text-4xl text-slate-300 animate-spin mb-2">progress_activity</span>
          <p className="text-slate-500 font-medium text-xs">Cargando estado del instituto...</p>
        </div>
      ) : (
        <>
          {/* 2. 4 TARJETAS KPI EJECUTIVAS Y BIEN ESPACIADAS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Aulas Hoy */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Aulas Hoy</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                  {kpis.aulasConListaTomada} al día
                </span>
              </div>
              <div>
                <p className="text-3xl font-black text-slate-900 tracking-tight leading-none">
                  {kpis.totalAulasHoy}
                </p>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-3">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all"
                    style={{
                      width: `${kpis.totalAulasHoy > 0 ? Math.min(100, Math.round((kpis.aulasConListaTomada / kpis.totalAulasHoy) * 100)) : 0}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] text-slate-500 font-medium mt-2">
                  {kpis.aulasPendientes === 0 ? "Todas las listas pasadas" : `${kpis.aulasPendientes} listas pendientes`}
                </p>
              </div>
            </div>

            {/* Asistencia Hoy */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Asistencia</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 font-mono">
                  {kpis.presentesHoy} / {kpis.totalAlumnosHoy || kpis.totalEstudiantesActivos}
                </span>
              </div>
              <div>
                <p className={`text-3xl font-black tracking-tight leading-none ${pctColor}`}>
                  {pctAsist}%
                </p>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-3">
                  <div
                    className={`h-full rounded-full transition-all ${pctAsist >= 80 ? "bg-emerald-500" : "bg-amber-500"}`}
                    style={{ width: `${Math.min(100, Math.max(0, pctAsist))}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500 font-medium mt-2">
                  Presentes de las clases de hoy
                </p>
              </div>
            </div>

            {/* Ausencias Hoy */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Ausencias Hoy</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                  {kpis.ausenciasAtendidasRecepcion || 0} atendidas
                </span>
              </div>
              <div>
                <p className="text-3xl font-black text-[#990000] tracking-tight leading-none">
                  {kpis.ausenciasHoy}
                </p>
                <Link
                  href="/admin/dashboard/ausencias"
                  className="text-[11px] text-[#990000] font-bold hover:underline mt-3 inline-flex items-center gap-1"
                >
                  <span>Ir a triage de ausencias</span>
                  <span>→</span>
                </Link>
              </div>
            </div>

            {/* Cursos Activos */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Cursos Activos</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                  {kpis.totalDocentes} docentes
                </span>
              </div>
              <div>
                <p className="text-3xl font-black text-slate-900 tracking-tight leading-none">
                  {kpis.totalCursos}
                </p>
                <Link
                  href="/admin/dashboard/inscripciones"
                  className="text-[11px] text-slate-600 font-bold hover:text-[#990000] mt-3 inline-flex items-center gap-1"
                >
                  <span>Ver pre-inscripciones</span>
                  <span>→</span>
                </Link>
              </div>
            </div>
          </div>

          {/* 3. DOS BLOQUES ORDENADOS (TABLA AULAS 2/3 + ATENCIÓN REQUERIDA 1/3) */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">

            {/* BLOQUE IZQUIERDO: TABLA LIMPIA DE AULAS */}
            <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">Aulas de Hoy</h2>
                    <p className="text-xs text-slate-500">Toca cualquier fila para ver la lista del aula</p>
                  </div>

                  <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-semibold self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => { setDirPage(1); setDirSoloHoy(true); }}
                      className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                        dirSoloHoy ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      Solo Hoy
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDirPage(1); setDirSoloHoy(false); }}
                      className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                        !dirSoloHoy ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      Todas
                    </button>
                  </div>
                </div>

                {/* Filtros limpios en una sola línea */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-semibold self-start">
                    <button
                      type="button"
                      onClick={() => { setDirPage(1); setDirEstadoFilter("TODAS"); }}
                      className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                        dirEstadoFilter === "TODAS" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      Todas ({aulasScopeCount.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDirPage(1); setDirEstadoFilter("PENDIENTES"); }}
                      className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                        dirEstadoFilter === "PENDIENTES" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      Pendientes ({aulasScopeCount.filter((a: any) => !a.listaTomada).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDirPage(1); setDirEstadoFilter("PASADAS"); }}
                      className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                        dirEstadoFilter === "PASADAS" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      Al día ({aulasScopeCount.filter((a: any) => a.listaTomada).length})
                    </button>
                  </div>

                  <input
                    type="text"
                    value={dirSearch}
                    onChange={(e) => { setDirPage(1); setDirSearch(e.target.value); }}
                    placeholder="Buscar curso o profesor..."
                    className="w-full sm:w-56 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-slate-400"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      <th className="py-3 px-5">Curso / Horario</th>
                      <th className="py-3 px-4">Docente</th>
                      <th className="py-3 px-4">Asistencia</th>
                      <th className="py-3 px-4">Estado</th>
                      <th className="py-3 px-5 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {aulasFiltradas.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-400">
                          No hay aulas que coincidan con el filtro actual.
                        </td>
                      </tr>
                    ) : (
                      aulasFiltradas
                        .slice((dirPage - 1) * DIR_PAGE_SIZE, dirPage * DIR_PAGE_SIZE)
                        .map((aula: any) => (
                        <tr
                          key={aula.id}
                          onClick={() => abrirInspeccionAula(aula)}
                          className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-5">
                            <p className="font-bold text-slate-900 leading-tight">{aula.nombre}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {aula.hora_inicio
                                ? `${aula.hora_inicio.slice(0, 5)}${aula.hora_fin ? ` - ${aula.hora_fin.slice(0, 5)}` : ""} · ${aula.tipo}`
                                : aula.tipo}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 font-medium text-slate-700 whitespace-nowrap">
                            {aula.profesor}
                          </td>
                          <td className="py-3.5 px-4 font-mono font-bold text-slate-800 whitespace-nowrap">
                            {aula.listaTomada
                              ? `${aula.presentes} pres · ${aula.ausencias} aus`
                              : "—"}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {aula.listaTomada ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                Al día ({aula.porcentaje}%)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-700">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                Sin lista
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <span className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] inline-block">
                              Ver
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {aulasFiltradas.length > DIR_PAGE_SIZE && (
                <div className="px-5 py-3 border-t border-slate-100">
                  <PaginationBar
                    page={dirPage}
                    pageSize={DIR_PAGE_SIZE}
                    total={aulasFiltradas.length}
                    onPageChange={setDirPage}
                    label="aulas"
                  />
                </div>
              )}
            </div>

            {/* BLOQUE DERECHO: ATENCIÓN REQUERIDA & RECEPCIÓN */}
            <div className="space-y-6">

              {/* Pulso rápido de Ponche Docente (Hoy) */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">Ponche Docente (Hoy)</h2>
                    <p className="text-[11px] text-slate-500">Control de entradas y salidas</p>
                  </div>
                  <Link
                    href="/admin/dashboard/ponche"
                    className="text-xs font-bold text-[#990000] hover:underline"
                  >
                    Ver ponche →
                  </Link>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl py-2 px-1">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">Ponches</span>
                    <span className="text-lg font-black text-slate-900">{data?.poncheHoy?.total || 0}</span>
                  </div>
                  <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl py-2 px-1">
                    <span className="text-[10px] font-bold uppercase text-amber-700 block">Tarde</span>
                    <span className="text-lg font-black text-amber-700">{data?.poncheHoy?.tarde || 0}</span>
                  </div>
                  <div className="bg-rose-50/70 border border-rose-200/80 rounded-xl py-2 px-1">
                    <span className="text-[10px] font-bold uppercase text-[#990000] block">Sin salida</span>
                    <span className="text-lg font-black text-[#990000]">{data?.poncheHoy?.sinSalida || 0}</span>
                  </div>
                </div>
              </div>
              
              {/* Solicitudes docentes pendientes si existen */}
              {(kpis.solicitudesDocentesPendientes || 0) > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-extrabold text-amber-900">
                      {kpis.solicitudesDocentesPendientes} aviso(s) de docentes
                    </p>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Pendientes de atención en Recepción
                    </p>
                  </div>
                  {userRole === "admin" && (
                    <Link
                      href="/admin/dashboard/comunicaciones"
                      className="px-3 py-1.5 rounded-lg bg-white text-amber-900 text-xs font-bold border border-amber-200 shrink-0"
                    >
                      Ver
                    </Link>
                  )}
                </div>
              )}

              {/* Estudiantes en Riesgo */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">Estudiantes en Riesgo</h2>
                    <p className="text-xs text-slate-500">2+ faltas sin justificar (30 días)</p>
                  </div>
                  <span className="text-xs font-black bg-rose-50 text-[#990000] px-2 py-0.5 rounded-lg">
                    {data?.estudiantesRiesgo?.length || 0}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {(data?.estudiantesRiesgo || []).length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Sin alumnos en riesgo en este momento.
                    </div>
                  ) : (
                    data.estudiantesRiesgo.slice(0, 6).map((est: any) => (
                      <div key={est.id} className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{est.nombre}</p>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">{est.curso}</p>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-md bg-rose-50 text-[#990000] font-bold text-[11px]">
                          {est.faltas} faltas
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Pulso de Recepción Compacto */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-slate-900">Recepción Hoy</h2>
                  <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    waStatus.status === "connected"
                      ? "text-emerald-700 bg-emerald-50"
                      : "text-rose-700 bg-rose-50"
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${
                      waStatus.status === "connected" ? "bg-emerald-500" : "bg-rose-500"
                    }`}></span>
                    {waStatus.status === "connected" ? "WhatsApp OK" : "WA Offline"}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] text-slate-500 block">Ausencias Atendidas</span>
                    <span className="text-lg font-black text-slate-900">
                      {kpis.ausenciasAtendidasRecepcion || 0}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-[11px] text-slate-500 block">Sin Contactar</span>
                    <span className="text-lg font-black text-[#990000]">
                      {kpis.ausenciasPendientesRecepcion || 0}
                    </span>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </>
      )}

      {/* MODAL TÁCTIL: INSPECCIÓN DE ALUMNOS EN EL AULA */}
      {selectedCursoModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl p-5 sm:p-7 shadow-2xl animate-in fade-in zoom-in-95 duration-150 max-h-[85vh] flex flex-col">
            
            {/* Header Modal */}
            <div className="flex justify-between items-start pb-3 border-b border-gray-100">
              <div className="min-w-0 pr-2">
                <span className="text-[10px] font-black uppercase text-primary bg-primary/10 px-2 py-0.5 rounded">
                  Inspección de Aula
                </span>
                <h3 className="text-base sm:text-lg font-bold text-gray-900 mt-1 truncate">
                  {selectedCursoModal.nombre}
                </h3>
                <p className="text-xs text-gray-500 font-medium">Profesor: {selectedCursoModal.profesor}</p>
              </div>
              <button 
                onClick={() => setSelectedCursoModal(null)} 
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {/* Lista Alumnos Modal */}
            <div className="flex-1 overflow-y-auto py-3">
              {loadingAulaModal ? (
                <div className="py-10 text-center text-gray-400">
                  <span className="material-symbols-outlined text-3xl animate-spin mb-1">progress_activity</span>
                  <p className="text-xs">Cargando...</p>
                </div>
              ) : !detalleAula ? (
                <div className="py-6 text-center text-red-500 text-xs">Error cargando detalles.</div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between bg-gray-50 p-2.5 rounded-xl text-xs font-bold text-gray-700">
                    <span>{detalleAula.estudiantes.length} inscritos</span>
                    <span className="text-emerald-600">
                      {detalleAula.asistenciasHoy.filter((a: any) => a.estado === 'PRESENTE').length} presentes
                    </span>
                    <span className="text-red-600">
                      {detalleAula.asistenciasHoy.filter((a: any) => a.estado === 'AUSENTE').length} faltas
                    </span>
                  </div>

                  <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl overflow-hidden">
                    {detalleAula.estudiantes.map((est: any) => {
                      const asis = detalleAula.asistenciasHoy.find((a: any) => a.estudiante_id === est.id);
                      const estado = asis?.estado || 'PENDIENTE';

                      return (
                        <div key={est.id} className="p-2.5 px-3 flex items-center justify-between text-xs hover:bg-gray-50">
                          <div>
                            <span className="font-bold text-gray-900 block">{est.nombres} {est.apellidos}</span>
                            <span className="font-mono text-[10px] text-gray-400">{est.matricula}</span>
                          </div>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                            estado === 'PRESENTE' ? 'bg-emerald-100 text-emerald-700' :
                            estado === 'AUSENTE' ? 'bg-red-100 text-red-700' :
                            'bg-gray-100 text-gray-500'
                          }`}>
                            {estado}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Footer Modal */}
            <div className="pt-3 border-t border-gray-100 flex justify-end">
              <button
                onClick={() => setSelectedCursoModal(null)}
                className="w-full sm:w-auto px-5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs"
              >
                Cerrar
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
