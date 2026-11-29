"use client";

import React, { useEffect, useMemo, useState } from "react";
import CatalogoOfertasDrawer, { OFERTAS_2027 } from "./CatalogoOfertasDrawer";
import {
  getRecepcionDashboardMetrics,
  actualizarEstadoAusencia,
  actualizarAusenciaMasiva,
  buscarEstudiantesRecepcion,
  crearLeadRapidoRecepcion,
  actualizarEstadoLeadRecepcion,
  registrarAuditoriaRecepcion,
  atenderSolicitudDocenteRecepcion,
} from "@/app/actions/recepcion";

interface RecepcionPortalProps {
  userName: string;
  waStatus: { status: string; phoneNumber?: string | null };
  onOpenWaModal: () => void;
}

type MainTab = "leads" | "ausencias" | "solicitudes" | "auditoria";
type AusenciaSubTab = "PENDIENTE" | "WHATSAPP_ENVIADO" | "LLAMADO_REALIZADO" | "JUSTIFICADA";

const PAGE_SIZE = 20;

const RESULTADOS_LLAMADA = [
  { value: "Interesado / Prometió pasar", estadoLead: "CONTACTADO" },
  { value: "Se le envió cotización por WhatsApp", estadoLead: "CONTACTADO" },
  { value: "No contestó / Reintentar luego", estadoLead: "CONTACTADO" },
  { value: "Número equivocado o fuera de servicio", estadoLead: "DESCARTADO" },
  { value: "No está interesado por el momento", estadoLead: "DESCARTADO" },
  { value: "Inscripción cerrada en ventanilla", estadoLead: "INSCRITO" },
];

function getInitials(name: string) {
  const parts = (name || "CR").trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "CR";
}

function toWaUrl(tel: string, msg?: string) {
  const digits = String(tel || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const phone = digits.length === 10 ? `1${digits}` : digits;
  return msg ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}` : `https://wa.me/${phone}`;
}

function formatPhoneRD(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}

const LIST_PAGE_SIZE = 10;

export default function RecepcionPortal({ userName, waStatus, onOpenWaModal }: RecepcionPortalProps) {
  const cleanNombre = userName.split("(")[0].trim() || "Recepción";

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>({
    kpis: { totalAusencias: 0, ausenciasPendientes: 0, totalLeadsPendientes: 0, solicitudesPendientes: 0 },
    ausenciasHoy: [],
    leadsRecientes: [],
    cursosCatalogo: [],
    auditoriaHoy: [],
    solicitudesDocentes: [],
  });

  const [mainTab, setMainTab] = useState<MainTab>("leads");
  const [ausTab, setAusTab] = useState<AusenciaSubTab>("PENDIENTE");
  const [filterTipo, setFilterTipo] = useState("TODOS");
  const [filterCursoId, setFilterCursoId] = useState("TODOS");
  const [ausSearch, setAusSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [leadsPage, setLeadsPage] = useState(1);
  const [solPage, setSolPage] = useState(1);
  const [audPage, setAudPage] = useState(1);

  // Consulta rápida
  const [quickQuery, setQuickQuery] = useState("");
  const [quickResults, setQuickResults] = useState<any[]>([]);
  const [searchingQuick, setSearchingQuick] = useState(false);

  // Modal Nuevo Interesado
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [leadForm, setLeadForm] = useState({
    nombres_aspirante: "",
    apellidos_aspirante: "",
    telefono_tutor: "",
    email_tutor: "",
    curso_solicitado: OFERTAS_2027[0]?.nombre || "",
  });
  const [savingLead, setSavingLead] = useState(false);

  // Modal Gestión de Llamada (estilo prototipo fintech)
  const [callModal, setCallModal] = useState<{
    tipo: "lead" | "ausencia";
    id: string;
    nombre: string;
    telefono: string;
    resultado: string;
    nota: string;
  } | null>(null);
  const [savingCall, setSavingCall] = useState(false);

  // Modal Justificar Ausencia
  const [justificarCtx, setJustificarCtx] = useState<{ id: string; nombre: string; nota: string } | null>(null);

  // Drawer Catálogo Oficial 2027 (atajo F2)
  const [drawerCatalogoOpen, setDrawerCatalogoOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        setDrawerCatalogoOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Toasts
  const [toasts, setToasts] = useState<{ id: number; msg: string; type: "success" | "error" | "info" }[]>([]);
  const showToast = (msg: string, type: "success" | "error" | "info" = "success") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3500);
  };

  const loadMetrics = async () => {
    setLoading(true);
    const res = await getRecepcionDashboardMetrics();
    setData(res);
    if (!leadForm.curso_solicitado && res.cursosCatalogo?.length > 0) {
      setLeadForm((f) => ({ ...f, curso_solicitado: res.cursosCatalogo[0].nombre }));
    }
    setLoading(false);
  };

  useEffect(() => {
    loadMetrics();
  }, []);

  useEffect(() => {
    const q = quickQuery.trim();
    if (q.length < 2) {
      setQuickResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingQuick(true);
      const res = await buscarEstudiantesRecepcion(q);
      setQuickResults(res);
      setSearchingQuick(false);
    }, 280);
    return () => clearTimeout(timer);
  }, [quickQuery]);

  const filteredAusencias = useMemo(() => {
    const q = ausSearch.toLowerCase().trim();
    return (data.ausenciasHoy || []).filter((a: any) => {
      const estadoAt = a.atencion_recepcion || "PENDIENTE";
      if (estadoAt !== ausTab) return false;
      if (filterTipo !== "TODOS" && a.curso?.tipo !== filterTipo) return false;
      if (filterCursoId !== "TODOS" && a.curso?.id !== filterCursoId) return false;
      if (q) {
        const full = `${a.estudiante?.nombres || ""} ${a.estudiante?.apellidos || ""} ${a.estudiante?.matricula || ""} ${a.estudiante?.tutor_telefono || ""}`.toLowerCase();
        if (!full.includes(q)) return false;
      }
      return true;
    });
  }, [data.ausenciasHoy, ausTab, filterTipo, filterCursoId, ausSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredAusencias.length / PAGE_SIZE));
  const paginatedAusencias = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredAusencias.slice(start, start + PAGE_SIZE);
  }, [filteredAusencias, page]);

  useEffect(() => {
    setPage(1);
    setSelectedIds([]);
  }, [ausTab, filterTipo, filterCursoId, ausSearch]);

  const ausCounts = useMemo(() => {
    const list = data.ausenciasHoy || [];
    return {
      PENDIENTE: list.filter((a: any) => !a.atencion_recepcion || a.atencion_recepcion === "PENDIENTE").length,
      WHATSAPP_ENVIADO: list.filter((a: any) => a.atencion_recepcion === "WHATSAPP_ENVIADO").length,
      LLAMADO_REALIZADO: list.filter((a: any) => a.atencion_recepcion === "LLAMADO_REALIZADO").length,
      JUSTIFICADA: list.filter((a: any) => a.atencion_recepcion === "JUSTIFICADA").length,
    };
  }, [data.ausenciasHoy]);

  const handleToggleSelectAll = () => {
    if (selectedIds.length === paginatedAusencias.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(paginatedAusencias.map((a: any) => a.id));
    }
  };

  const handleBulkAction = async (nuevoEstado: AusenciaSubTab) => {
    if (selectedIds.length === 0) return;
    const res = await actualizarAusenciaMasiva(selectedIds, nuevoEstado, cleanNombre);
    if (res.success) {
      showToast(`${selectedIds.length} ausencia(s) actualizadas.`, "success");
      setSelectedIds([]);
      await loadMetrics();
    } else {
      showToast(res.error || "Error al actualizar", "error");
    }
  };

  const abrirWhatsAppAusencia = (a: any, nombreEst: string) => {
    const tutor = a?.estudiante?.tutor_nombre || "Tutor";
    const curso = a?.curso?.nombre || "su clase";
    const texto = `Hola ${tutor}, le saludamos de Centro Educativo Crossover. Notamos la ausencia de ${nombreEst} hoy en ${curso} y queremos confirmar que todo esté bien.`;
    const url = toWaUrl(a?.estudiante?.tutor_telefono, texto);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
    handleSingleAusencia(a.id, nombreEst, "WHATSAPP_ENVIADO");
  };

  const handleSingleAusencia = async (id: string, nombre: string, nuevoEstado: AusenciaSubTab, obs?: string) => {
    const res = await actualizarEstadoAusencia(id, nuevoEstado, obs);
    if (res.success) {
      await registrarAuditoriaRecepcion(
        cleanNombre,
        `Ausencia (${nuevoEstado})`,
        `${nombre}${obs ? ` · ${obs}` : ""}`
      );
      showToast(`${nombre} marcado como ${nuevoEstado.replace("_", " ")}.`, "success");
      await loadMetrics();
    } else {
      showToast(res.error || "Error al actualizar", "error");
    }
  };

  const handleAtenderSolicitud = async (s: any) => {
    const res = await atenderSolicitudDocenteRecepcion(
      s.id,
      cleanNombre,
      `${s.destinatario_nombre} · ${s.asunto_o_titulo}`
    );
    if (res.success) {
      showToast(`Solicitud de ${s.destinatario_nombre} marcada como atendida.`, "success");
      await loadMetrics();
    } else {
      showToast(res.error || "Error al atender solicitud", "error");
    }
  };

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadForm.nombres_aspirante.trim() || !leadForm.telefono_tutor.trim()) {
      showToast("Nombre y teléfono del interesado son obligatorios.", "error");
      return;
    }
    setSavingLead(true);
    const res = await crearLeadRapidoRecepcion({
      ...leadForm,
      recepcionista: cleanNombre,
    });
    setSavingLead(false);
    if (res.success) {
      showToast("Prospecto registrado y auditado.", "success");
      setLeadModalOpen(false);
      setLeadForm((f) => ({
        ...f,
        nombres_aspirante: "",
        apellidos_aspirante: "",
        telefono_tutor: "",
        email_tutor: "",
      }));
      await loadMetrics();
    } else {
      showToast(res.error || "Error creando prospecto", "error");
    }
  };

  const handleSaveCallModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!callModal) return;
    setSavingCall(true);
    if (callModal.tipo === "lead") {
      const mapped = RESULTADOS_LLAMADA.find((r) => r.value === callModal.resultado);
      const nuevoEstado = mapped?.estadoLead || "CONTACTADO";
      const res = await actualizarEstadoLeadRecepcion(
        callModal.id,
        nuevoEstado,
        cleanNombre,
        `${callModal.nombre} (${callModal.telefono}) · ${callModal.resultado}${callModal.nota ? ` — ${callModal.nota}` : ""}`
      );
      if (res.success) {
        showToast("Gestión de llamada registrada en auditoría.", "success");
        setCallModal(null);
        await loadMetrics();
      } else {
        showToast(res.error || "Error guardando gestión", "error");
      }
    } else {
      const obs = `${callModal.resultado}${callModal.nota ? ` — ${callModal.nota}` : ""}`;
      await handleSingleAusencia(callModal.id, callModal.nombre, "LLAMADO_REALIZADO", obs);
      setCallModal(null);
    }
    setSavingCall(false);
  };

  const leadsList = data.leadsRecientes || [];
  const leadsNuevosCount = leadsList.filter((l: any) => !l.estado || l.estado === "NUEVA" || l.estado === "PENDIENTE").length;
  const leadsProgress = leadsList.length > 0 ? Math.round(((leadsList.length - leadsNuevosCount) / leadsList.length) * 100) : 100;
  const ausTotal = data.kpis?.totalAusencias || 0;
  const ausPend = data.kpis?.ausenciasPendientes || 0;
  const ausProgress = ausTotal > 0 ? Math.round(((ausTotal - ausPend) / ausTotal) * 100) : 100;
  const solPend = data.kpis?.solicitudesPendientes || 0;
  const solTotal = (data.solicitudesDocentes || []).length;
  const solProgress = solTotal > 0 ? Math.round(((solTotal - solPend) / solTotal) * 100) : 100;
  const gestionesHoy = (data.auditoriaHoy || []).length;

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6 pb-12">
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

      {/* TOP HEADER LIMPIO FINTECH (SIN CAJA NI TEXTOS REDUNDANTES) */}
      <header className="bg-white border border-slate-200/80 rounded-3xl shadow-xs px-5 sm:px-6 py-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDrawerCatalogoOpen(true)}
              className="bg-gradient-to-r from-slate-900 to-slate-800 hover:from-black hover:to-slate-900 text-white font-bold text-xs px-4 py-2.5 rounded-2xl shadow-sm hover:shadow transition-all flex items-center gap-2.5 cursor-pointer border border-slate-700"
            >
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              <span>📖 Catálogo de Ofertas &amp; Precios</span>
              <kbd className="bg-white/20 text-white text-[10px] px-1.5 py-0.5 rounded font-mono">F2</kbd>
            </button>

            <button
              type="button"
              onClick={() => setLeadModalOpen(true)}
              className="px-4 py-2.5 rounded-2xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold transition shadow-xs"
            >
              + Nuevo Prospecto
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenWaModal}
            className={`flex items-center gap-2.5 px-3.5 py-2 rounded-2xl border transition cursor-pointer ${
                waStatus.status === "connected"
                  ? "bg-emerald-50 border-emerald-200/80 hover:bg-emerald-100/70"
                  : "bg-rose-50 border-rose-200/80 hover:bg-rose-100/70"
              }`}
            >
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  waStatus.status === "connected" ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
                }`}
              />
              <div className="leading-tight text-left">
                <p className="text-[11px] font-extrabold text-slate-900">
                  {waStatus.status === "connected" ? "WhatsApp Activo" : "WhatsApp Desconectado"}
                </p>
                <p className="text-[10px] text-slate-600 font-mono">
                  {waStatus.phoneNumber ? `+${waStatus.phoneNumber}` : "Vincular QR"}
                </p>
              </div>
            </button>
        </div>

        {/* Barra de Consulta Rápida de Estudiantes */}
        <div className="relative">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/90 rounded-2xl px-3.5 py-2.5 focus-within:border-[#990000] focus-within:bg-white transition">
            <span className="material-symbols-outlined text-[18px] text-slate-400">search</span>
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="Consulta rápida de estudiante: nombre, matrícula o teléfono del tutor..."
              className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {quickQuery && (
              <button onClick={() => setQuickQuery("")} className="text-slate-400 hover:text-slate-700">
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            )}
          </div>

          {quickQuery.trim().length >= 2 && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-30 max-h-72 overflow-y-auto divide-y divide-slate-100">
              {searchingQuick ? (
                <div className="p-4 text-xs text-slate-500 text-center">Buscando...</div>
              ) : quickResults.length === 0 ? (
                <div className="p-4 text-xs text-slate-500 text-center">Sin coincidencias.</div>
              ) : (
                quickResults.map((est: any) => (
                  <div key={est.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50">
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        {est.nombres} {est.apellidos}{" "}
                        <span className="text-slate-400 font-mono">({est.matricula})</span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {est.curso?.nombre || "Sin curso"} · Tutor: {est.tutor_nombre || "N/A"} ({est.tutor_telefono || "N/A"})
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {est.tutor_telefono && toWaUrl(est.tutor_telefono) && (
                        <a
                          href={toWaUrl(est.tutor_telefono)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold hover:bg-emerald-100"
                        >
                          💬 WhatsApp
                        </a>
                      )}
                      {est.token_consulta && (
                        <a
                          href={`/consulta/${est.token_consulta}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-[11px] font-bold hover:bg-slate-200"
                        >
                          Ver Portal
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </header>

      {/* FILA 1: 4 TARJETAS FINTECH CON BARRAS DE PROGRESO (SIN CAJA) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setMainTab("leads")}
          className="text-left bg-white p-5 rounded-3xl border border-slate-200/90 shadow-sm relative overflow-hidden group hover:border-amber-300 transition-all cursor-pointer"
        >
          <div className="absolute -right-3 -top-3 w-16 h-16 bg-amber-50 rounded-full blur-xl pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Leads por Llamar</span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold text-sm">
              📞
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900 tracking-tight">{leadsNuevosCount}</span>
            <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200/60">
              {leadsList.length} recientes
            </span>
          </div>
          <div className="mt-3 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div className="bg-amber-500 h-1.5 rounded-full transition-all" style={{ width: `${leadsProgress}%` }} />
          </div>
          <p className="text-[11px] text-slate-400 font-medium mt-2">Meta del turno: 100% contactados</p>
        </button>

        <button
          type="button"
          onClick={() => setMainTab("ausencias")}
          className="text-left bg-white p-5 rounded-3xl border border-slate-200/90 shadow-sm relative overflow-hidden group hover:border-rose-300 transition-all cursor-pointer"
        >
          <div className="absolute -right-3 -top-3 w-16 h-16 bg-rose-50 rounded-full blur-xl pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Ausencias del Día</span>
            <div className="w-8 h-8 rounded-xl bg-rose-100 text-[#990000] flex items-center justify-center font-bold text-sm">
              ⚠️
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900 tracking-tight">{ausPend}</span>
            <span className="text-xs font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200/60">
              {ausPend > 0 ? "Triage urgente" : "Al día"}
            </span>
          </div>
          <div className="mt-3 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div className="bg-rose-500 h-1.5 rounded-full transition-all" style={{ width: `${ausProgress}%` }} />
          </div>
          <p className="text-[11px] text-slate-400 font-medium mt-2">
            {ausCounts.JUSTIFICADA} justificadas • {ausTotal} total hoy
          </p>
        </button>

        <button
          type="button"
          onClick={() => setMainTab("solicitudes")}
          className="text-left bg-white p-5 rounded-3xl border border-slate-200/90 shadow-sm relative overflow-hidden group hover:border-blue-300 transition-all cursor-pointer"
        >
          <div className="absolute -right-3 -top-3 w-16 h-16 bg-blue-50 rounded-full blur-xl pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Avisos Docentes</span>
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-sm">
              📋
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900 tracking-tight">{solPend}</span>
            <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200/60">
              {solPend > 0 ? "Por atender" : "Sin pendientes"}
            </span>
          </div>
          <div className="mt-3 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div className="bg-blue-600 h-1.5 rounded-full transition-all" style={{ width: `${solProgress}%` }} />
          </div>
          <p className="text-[11px] text-slate-400 font-medium mt-2">Seguimientos pedidos por maestros</p>
        </button>

        <button
          type="button"
          onClick={() => setMainTab("auditoria")}
          className="text-left bg-white p-5 rounded-3xl border border-slate-200/90 shadow-sm relative overflow-hidden group hover:border-emerald-300 transition-all cursor-pointer"
        >
          <div className="absolute -right-3 -top-3 w-16 h-16 bg-emerald-50 rounded-full blur-xl pointer-events-none" />
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Gestiones del Turno</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm">
              🎯
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900 tracking-tight">{gestionesHoy}</span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/60">
              Bitácora
            </span>
          </div>
          <div className="mt-3 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-emerald-500 h-1.5 rounded-full transition-all"
              style={{ width: `${Math.min(100, Math.max(12, gestionesHoy * 10))}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-400 font-medium mt-2">Notas registradas hoy en bitácora</p>
        </button>
      </div>

      {/* FILA 2: MESA DE LLAMADAS & ACCIONES DEL DÍA */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-slate-900 tracking-tight">
              Mesa de Llamadas &amp; Acciones del Día
            </h2>
            <p className="text-xs text-slate-500">
              Contacta de inmediato y registra la respuesta para que el Administrador tenga el reporte en vivo.
            </p>
          </div>

          {/* Pill switcher estilo prototipo */}
          <div className="flex flex-wrap bg-slate-100 p-1 rounded-2xl border border-slate-200/80 text-xs font-bold gap-1">
            <button
              type="button"
              onClick={() => setMainTab("leads")}
              className={`px-3.5 py-2 rounded-xl cursor-pointer transition-all flex items-center gap-2 ${
                mainTab === "leads" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <span>Preinscripciones Web</span>
              <span className="bg-[#990000] text-white text-[10px] px-1.5 py-0.5 rounded-full font-black">
                {leadsNuevosCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMainTab("ausencias")}
              className={`px-3.5 py-2 rounded-xl cursor-pointer transition-all flex items-center gap-2 ${
                mainTab === "ausencias" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <span>Ausencias (Docentes)</span>
              <span className="bg-amber-100 text-amber-800 text-[10px] px-1.5 py-0.5 rounded-full font-black">
                {ausPend}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMainTab("solicitudes")}
              className={`px-3.5 py-2 rounded-xl cursor-pointer transition-all flex items-center gap-2 ${
                mainTab === "solicitudes" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <span>Solicitudes</span>
              {solPend > 0 && (
                <span className="bg-blue-100 text-blue-800 text-[10px] px-1.5 py-0.5 rounded-full font-black">
                  {solPend}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setMainTab("auditoria")}
              className={`px-3.5 py-2 rounded-xl cursor-pointer transition-all flex items-center gap-2 ${
                mainTab === "auditoria" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <span>Historial de Hoy ({gestionesHoy})</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-xs text-slate-500">Cargando mesa de trabajo...</div>
        ) : (
          <>
            {/* TAB 1: PREINSCRIPCIONES WEB / PROSPECTOS */}
            {mainTab === "leads" && (
              <div>
              <div className="divide-y divide-slate-100">
                {leadsList.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No hay prospectos o preinscripciones registradas aún.
                  </div>
                ) : (
                  leadsList
                    .slice((leadsPage - 1) * LIST_PAGE_SIZE, leadsPage * LIST_PAGE_SIZE)
                    .map((l: any) => {
                    const fullName = `${l.nombres_aspirante || ""} ${l.apellidos_aspirante || ""}`.trim();
                    const waUrl = toWaUrl(
                      l.telefono_tutor,
                      `¡Hola ${fullName}! Le saludamos de Centro Educativo Crossover respecto a su interés en ${l.curso_solicitado || "nuestros programas"}.`
                    );
                    const estado = l.estado || "NUEVA";
                    return (
                      <div
                        key={l.id}
                        className="p-5 hover:bg-slate-50/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="flex items-start gap-4">
                          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-amber-400 to-amber-500 text-white font-black text-base flex items-center justify-center shrink-0 shadow-sm">
                            {getInitials(fullName)}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-black text-slate-900">{fullName}</h3>
                              <span className="bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md">
                                {l.curso_solicitado || "General"}
                              </span>
                              <span
                                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border ${
                                  estado === "INSCRITO"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : estado === "CONTACTADO"
                                    ? "bg-sky-50 text-sky-700 border-sky-200"
                                    : "bg-amber-50 text-amber-800 border-amber-200"
                                }`}
                              >
                                {estado}
                              </span>
                              {l.created_at && (
                                <span className="text-[11px] text-slate-400">
                                  {new Date(l.created_at).toLocaleDateString("es-DO", { day: "numeric", month: "short" })}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 mt-1">
                              Teléfono:{" "}
                              <span className="font-mono font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                                {l.telefono_tutor || "N/A"}
                              </span>
                              {l.horario ? ` · Horario: ${l.horario}` : ""}
                            </p>
                            {l.notas_internas && (
                              <p className="text-[11px] text-slate-500 mt-0.5 italic">
                                Nota: &ldquo;{l.notas_internas}&rdquo;
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setCallModal({
                                tipo: "lead",
                                id: l.id,
                                nombre: fullName,
                                telefono: l.telefono_tutor || "Sin teléfono",
                                resultado: RESULTADOS_LLAMADA[0].value,
                                nota: "",
                              })
                            }
                            className="px-4 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                          >
                            <span>📞 Llamar</span>
                          </button>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-all shadow-xs flex items-center gap-1.5"
                            >
                              <span>💬 WhatsApp</span>
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              {Math.ceil(leadsList.length / LIST_PAGE_SIZE) > 1 && (
                <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 bg-slate-50/40">
                  <span>Página {leadsPage} de {Math.ceil(leadsList.length / LIST_PAGE_SIZE)} ({leadsList.length} registros)</span>
                  <div className="flex gap-2">
                    <button type="button" disabled={leadsPage <= 1} onClick={() => setLeadsPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40">Anterior</button>
                    <button type="button" disabled={leadsPage >= Math.ceil(leadsList.length / LIST_PAGE_SIZE)} onClick={() => setLeadsPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40">Siguiente</button>
                  </div>
                </div>
              )}
              </div>
            )}

            {/* TAB 2: AUSENCIAS (DOCENTES) */}
            {mainTab === "ausencias" && (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: "PENDIENTE", label: `Por Contactar (${ausCounts.PENDIENTE})` },
                        { id: "WHATSAPP_ENVIADO", label: `WhatsApp (${ausCounts.WHATSAPP_ENVIADO})` },
                        { id: "LLAMADO_REALIZADO", label: `Llamado (${ausCounts.LLAMADO_REALIZADO})` },
                        { id: "JUSTIFICADA", label: `Justificadas (${ausCounts.JUSTIFICADA})` },
                      ] as { id: AusenciaSubTab; label: string }[]
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setAusTab(st.id)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                          ausTab === st.id
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={filterTipo}
                      onChange={(e) => setFilterTipo(e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700"
                    >
                      <option value="TODOS">Todas las divisiones</option>
                      <option value="Colegio">Colegio</option>
                      <option value="Instituto">Instituto</option>
                      <option value="Deportes">Deportes</option>
                      <option value="INFOTEP">INFOTEP</option>
                    </select>

                    <select
                      value={filterCursoId}
                      onChange={(e) => setFilterCursoId(e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 max-w-[180px]"
                    >
                      <option value="TODOS">Todos los cursos</option>
                      {(data.cursosCatalogo || []).map((c: any) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={ausSearch}
                      onChange={(e) => setAusSearch(e.target.value)}
                      placeholder="Filtrar alumno..."
                      className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs w-36"
                    />
                  </div>
                </div>

                {selectedIds.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs">
                    <span className="font-bold">{selectedIds.length} seleccionado(s)</span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => handleBulkAction("WHATSAPP_ENVIADO")}
                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold"
                      >
                        Marcar WhatsApp
                      </button>
                      <button
                        onClick={() => handleBulkAction("LLAMADO_REALIZADO")}
                        className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 font-bold"
                      >
                        Marcar Llamado
                      </button>
                      <button
                        onClick={() => handleBulkAction("JUSTIFICADA")}
                        className="px-3 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 font-bold"
                      >
                        Justificar
                      </button>
                    </div>
                  </div>
                )}

                {paginatedAusencias.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500">
                    No hay ausencias en esta bandeja hoy.
                  </div>
                ) : (
                  <div className="border border-slate-200/80 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                    <div className="px-4 py-2.5 bg-slate-50 flex items-center gap-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <input
                        type="checkbox"
                        checked={selectedIds.length > 0 && selectedIds.length === paginatedAusencias.length}
                        onChange={handleToggleSelectAll}
                        className="rounded border-slate-300"
                      />
                      <span>Seleccionar visibles ({paginatedAusencias.length})</span>
                    </div>

                    {paginatedAusencias.map((a: any) => {
                      const nombreEst = `${a.estudiante?.nombres || ""} ${a.estudiante?.apellidos || ""}`.trim();
                      const checked = selectedIds.includes(a.id);
                      return (
                        <div
                          key={a.id}
                          className="p-4 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedIds((prev) =>
                                  prev.includes(a.id) ? prev.filter((x) => x !== a.id) : [...prev, a.id]
                                )
                              }
                              className="mt-1 rounded border-slate-300"
                            />
                            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-rose-500 to-red-600 text-white font-black text-sm flex items-center justify-center shrink-0">
                              {getInitials(nombreEst)}
                            </div>
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-black text-slate-900">{nombreEst}</p>
                                <span className="bg-red-50 text-red-700 border border-red-200 text-[10px] font-black uppercase px-2 py-0.5 rounded-md">
                                  {a.estado || "AUSENTE"}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 mt-0.5">
                                Curso: <strong className="text-slate-800">{a.curso?.nombre || "Sin curso"}</strong>
                              </p>
                              <p className="text-xs text-slate-600 mt-0.5">
                                Tutor: <strong className="text-slate-800">{a.estudiante?.tutor_nombre || "N/A"}</strong> •{" "}
                                <span className="font-mono font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                                  {a.estudiante?.tutor_telefono || "Sin teléfono"}
                                </span>
                              </p>
                              {a.observaciones && (
                                <p className="text-[11px] text-slate-500 mt-0.5 italic">Nota: {a.observaciones}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setCallModal({
                                  tipo: "ausencia",
                                  id: a.id,
                                  nombre: nombreEst,
                                  telefono: a.estudiante?.tutor_telefono || "Sin teléfono",
                                  resultado: "Se habló con el tutor",
                                  nota: "",
                                })
                              }
                              className="px-3.5 py-2 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold transition shadow-xs"
                            >
                              📞 Llamar Tutor
                            </button>
                            <button
                              type="button"
                              onClick={() => abrirWhatsAppAusencia(a, nombreEst)}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs"
                            >
                              💬 WhatsApp
                            </button>
                            <button
                              type="button"
                              onClick={() => setJustificarCtx({ id: a.id, nombre: nombreEst, nota: "" })}
                              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition"
                            >
                              📝 Justificar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {totalPages > 1 && (
                  <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                    <span>
                      Página {page} de {totalPages}
                    </span>
                    <div className="flex gap-2">
                      <button
                        disabled={page <= 1}
                        onClick={() => setPage((p) => p - 1)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
                      >
                        Anterior
                      </button>
                      <button
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => p + 1)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
                      >
                        Siguiente
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: SOLICITUDES DE DOCENTES */}
            {mainTab === "solicitudes" && (
              <div>
              <div className="divide-y divide-slate-100">
                {(data.solicitudesDocentes || []).length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No hay solicitudes de seguimiento enviadas por profesores.
                  </div>
                ) : (
                  (data.solicitudesDocentes || [])
                    .slice((solPage - 1) * LIST_PAGE_SIZE, solPage * LIST_PAGE_SIZE)
                    .map((s: any) => {
                    const pendiente = s.estado === "pendiente";
                    return (
                      <div key={s.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-slate-900">{s.destinatario_nombre}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                pendiente
                                  ? "bg-amber-100 text-amber-800 border border-amber-200"
                                  : "bg-emerald-100 text-emerald-800 border border-emerald-200"
                              }`}
                            >
                              {pendiente ? "Pendiente" : "Atendida"}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              {new Date(s.created_at).toLocaleString("es-DO", {
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-slate-600">
                            {s.asunto_o_titulo} · Tel: {s.destinatario_contacto || "Sin teléfono"}
                          </p>
                          <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200/70 rounded-xl px-3 py-2">
                            {s.contenido_preview}
                          </p>
                        </div>

                        <div className="shrink-0 flex items-center gap-2">
                          {pendiente ? (
                            <button
                              type="button"
                              onClick={() => handleAtenderSolicitud(s)}
                              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold transition"
                            >
                              Marcar atendida
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500 font-semibold">
                              Por {s.responsable || "Recepción"}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              {Math.ceil((data.solicitudesDocentes || []).length / LIST_PAGE_SIZE) > 1 && (
                <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 bg-slate-50/40">
                  <span>Página {solPage} de {Math.ceil((data.solicitudesDocentes || []).length / LIST_PAGE_SIZE)} ({(data.solicitudesDocentes || []).length} registros)</span>
                  <div className="flex gap-2">
                    <button type="button" disabled={solPage <= 1} onClick={() => setSolPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40">Anterior</button>
                    <button type="button" disabled={solPage >= Math.ceil((data.solicitudesDocentes || []).length / LIST_PAGE_SIZE)} onClick={() => setSolPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40">Siguiente</button>
                  </div>
                </div>
              )}
              </div>
            )}

            {/* TAB 4: HISTORIAL DE HOY */}
            {mainTab === "auditoria" && (
              <div>
              <div className="divide-y divide-slate-100">
                {(data.auditoriaHoy || []).length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    Sin gestiones registradas hoy todavía.
                  </div>
                ) : (
                  (data.auditoriaHoy || [])
                    .slice((audPage - 1) * LIST_PAGE_SIZE, audPage * LIST_PAGE_SIZE)
                    .map((log: any) => (
                    <div key={log.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-bold text-slate-900">
                          {log.asunto_o_titulo} ·{" "}
                          <span className="text-slate-500 font-medium">{log.responsable}</span>
                        </p>
                        <p className="text-slate-600 mt-0.5">{log.contenido_preview}</p>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        {new Date(log.created_at).toLocaleTimeString("es-DO", { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                  ))
                )}
              </div>
              {Math.ceil((data.auditoriaHoy || []).length / LIST_PAGE_SIZE) > 1 && (
                <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 bg-slate-50/40">
                  <span>Página {audPage} de {Math.ceil((data.auditoriaHoy || []).length / LIST_PAGE_SIZE)} ({(data.auditoriaHoy || []).length} registros)</span>
                  <div className="flex gap-2">
                    <button type="button" disabled={audPage <= 1} onClick={() => setAudPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40">Anterior</button>
                    <button type="button" disabled={audPage >= Math.ceil((data.auditoriaHoy || []).length / LIST_PAGE_SIZE)} onClick={() => setAudPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40">Siguiente</button>
                  </div>
                </div>
              )}
              </div>
            )}
          </>
        )}
      </div>

      {/* MODAL REGISTRAR GESTIÓN DE LLAMADA (ESTILO PROTOTIPO FINTECH) */}
      {callModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCallModal}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-black text-slate-900">Registrar Gestión de Llamada</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  {callModal.nombre} • {callModal.telefono}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCallModal(null)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-sm"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Resultado de la llamada *</label>
                <select
                  value={callModal.resultado}
                  onChange={(e) => setCallModal({ ...callModal, resultado: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#990000]"
                >
                  {callModal.tipo === "lead" ? (
                    RESULTADOS_LLAMADA.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.value}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="Se habló con el tutor">Se habló con el tutor</option>
                      <option value="No contestó / Se dejó mensaje">No contestó / Se dejó mensaje</option>
                      <option value="Número ocupado / Reintentar">Número ocupado / Reintentar</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Notas para la auditoría del Administrador
                </label>
                <textarea
                  rows={3}
                  value={callModal.nota}
                  onChange={(e) => setCallModal({ ...callModal, nota: e.target.value })}
                  placeholder="Ej: La madre dice que le interesa el horario del sábado..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:border-[#990000] focus:bg-white"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setCallModal(null)}
                  className="w-1/2 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCall}
                  className="w-1/2 py-2.5 rounded-xl bg-[#990000] hover:bg-[#800000] text-white font-bold shadow-sm disabled:opacity-60"
                >
                  {savingCall ? "Guardando..." : "Guardar Registro"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MODAL NUEVO PROSPECTO / INTERESADO */}
      {leadModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateLead}
            className="bg-white rounded-3xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">Nuevo Prospecto / Interesado</h3>
              <button type="button" onClick={() => setLeadModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nombres *</label>
                <input
                  type="text"
                  required
                  value={leadForm.nombres_aspirante}
                  onChange={(e) => setLeadForm({ ...leadForm, nombres_aspirante: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Apellidos</label>
                <input
                  type="text"
                  value={leadForm.apellidos_aspirante}
                  onChange={(e) => setLeadForm({ ...leadForm, apellidos_aspirante: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Teléfono / WhatsApp *</label>
                <input
                  type="tel"
                  required
                  maxLength={12}
                  value={leadForm.telefono_tutor}
                  onChange={(e) => setLeadForm({ ...leadForm, telefono_tutor: formatPhoneRD(e.target.value) })}
                  placeholder="809-555-1234"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Email (opcional)</label>
                <input
                  type="email"
                  value={leadForm.email_tutor}
                  onChange={(e) => setLeadForm({ ...leadForm, email_tutor: e.target.value })}
                  placeholder="correo@ejemplo.com"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Programa / Curso de interés *</label>
              <select
                value={leadForm.curso_solicitado}
                onChange={(e) => setLeadForm({ ...leadForm, curso_solicitado: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
              >
                <optgroup label="Programas Oficiales (2027)">
                  {OFERTAS_2027.map((o) => (
                    <option key={o.id} value={o.nombre}>
                      {o.areaLabel} — {o.nombre}
                    </option>
                  ))}
                </optgroup>
                {(data.cursosCatalogo || []).filter((c: any) => !OFERTAS_2027.some((o) => o.nombre === c.nombre)).length > 0 && (
                  <optgroup label="Grupos Activos en Sistema">
                    {(data.cursosCatalogo || [])
                      .filter((c: any) => !OFERTAS_2027.some((o) => o.nombre === c.nombre))
                      .map((c: any) => (
                        <option key={c.id} value={c.nombre}>
                          {c.nombre}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLeadModalOpen(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingLead}
                className="px-4 py-2 text-xs font-bold bg-[#990000] text-white rounded-xl hover:bg-[#800000] disabled:opacity-60"
              >
                {savingLead ? "Guardando..." : "Guardar Prospecto"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL JUSTIFICAR AUSENCIA */}
      {justificarCtx && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl w-full max-w-sm p-6 space-y-4">
            <h3 className="text-sm font-black text-slate-900">Justificar: {justificarCtx.nombre}</h3>
            <input
              type="text"
              value={justificarCtx.nota}
              onChange={(e) => setJustificarCtx({ ...justificarCtx, nota: e.target.value })}
              placeholder="Ej. Padre avisó cita médica..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setJustificarCtx(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Cancelar
              </button>
              <button
                onClick={async () => {
                  const ctx = justificarCtx;
                  setJustificarCtx(null);
                  await handleSingleAusencia(ctx.id, ctx.nombre, "JUSTIFICADA", ctx.nota || "Justificada en recepción");
                }}
                className="px-4 py-2 text-xs font-bold bg-[#990000] text-white rounded-xl hover:bg-[#800000]"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER LATERAL CATÁLOGO DE OFERTAS 2027 */}
      <CatalogoOfertasDrawer
        open={drawerCatalogoOpen}
        onClose={() => setDrawerCatalogoOpen(false)}
        onRegistrarProspecto={(cursoNombre) => {
          setDrawerCatalogoOpen(false);
          setLeadForm((prev) => ({ ...prev, curso_solicitado: cursoNombre }));
          setLeadModalOpen(true);
        }}
      />
    </div>
  );
}
