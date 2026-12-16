"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  PoncheRecord,
  MaestroPoncheConfig,
  TipoPonche,
  EstadoPonche,
  getPoncheDashboardData,
  registrarPoncheAction,
  guardarRegistroPoncheManualAction,
  eliminarPoncheAction,
  actualizarConfigMaestroPoncheAction,
  actualizarPinMaestroPrivadoAction,
  actualizarObservacionPoncheAction,
  generarLinkPinAction,
  enviarInvitacionPinAction,
  validarSalidaKioscoAction,
} from "@/app/actions/ponche";
import PaginationBar from "@/components/ui/PaginationBar";

interface PoncheClientProps {
  initialMaestros: MaestroPoncheConfig[];
  initialRegistros: PoncheRecord[];
  hoy: string;
  directorNombre?: string;
}

const MESES_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

function formatHoursHM(dec: number): string {
  const totalMins = Math.round((dec || 0) * 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function toMins(t?: string | null): number | null {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function getScheduleInfo(
  maestros: MaestroPoncheConfig[],
  profesorId: string,
  fecha: string,
  entrada: string | null | undefined,
  salida: string | null | undefined,
  tipo: TipoPonche
): {
  horarioLabel: string | null;
  horarioHoras: number;
  desdeInicioHastaSalidaHoras: number;
  tiempoRealHoras: number;
  sobranteHoras: number;
} {
  const m1 = toMins(entrada);
  const m2 = toMins(salida);
  const tiempoRealHoras =
    m1 !== null && m2 !== null && m2 > m1 ? Math.round(((m2 - m1) / 60) * 100) / 100 : 0;

  if (tiempoRealHoras <= 0) {
    return {
      horarioLabel: null,
      horarioHoras: 0,
      desdeInicioHastaSalidaHoras: 0,
      tiempoRealHoras: 0,
      sobranteHoras: 0,
    };
  }

  const maestro = maestros.find((m) => m.id === profesorId);
  const dt = new Date(`${fecha}T12:00:00`);
  const dayNum = isNaN(dt.getTime()) ? new Date().getDay() : dt.getDay();
  const bloques = (maestro?.cursos || [])
    .filter((c) => Array.isArray(c.dias_semana) && c.dias_semana.includes(dayNum))
    .map((c) => ({
      s: toMins(c.hora_inicio),
      e: toMins(c.hora_fin),
      label: `${(c.hora_inicio || "").slice(0, 5)}–${(c.hora_fin || "").slice(0, 5)}`,
    }))
    .filter((b): b is { s: number; e: number; label: string } => b.s !== null && b.e !== null && b.e > b.s)
    .sort((a, b) => a.s - b.s);

  if (bloques.length === 0 || tipo === "WORKSHOP" || tipo === "EXTRA") {
    return {
      horarioLabel: bloques.length > 0 ? bloques.map((b) => b.label).join(" · ") : null,
      horarioHoras: tiempoRealHoras,
      desdeInicioHastaSalidaHoras: tiempoRealHoras,
      tiempoRealHoras,
      sobranteHoras: 0,
    };
  }

  const merged: { s: number; e: number }[] = [];
  for (const b of bloques) {
    const last = merged[merged.length - 1];
    if (last && b.s <= last.e) last.e = Math.max(last.e, b.e);
    else merged.push({ s: b.s, e: b.e });
  }

  let baseMins = 0;
  for (const b of merged) {
    const start = m1! <= b.s + 5 ? b.s : m1!;
    const end = m2! >= b.e - 5 ? b.e : m2!;
    if (end > start) baseMins += end - start;
  }

  const firstStart = merged[0].s;
  const lastEnd = merged[merged.length - 1].e;
  const effStart = m1! <= firstStart + 5 ? firstStart : m1!;
  const desdeInicioHastaSalidaHoras =
    m2! > effStart ? Math.round(((m2! - effStart) / 60) * 100) / 100 : tiempoRealHoras;
  const horarioHoras = baseMins > 0 ? Math.round((baseMins / 60) * 100) / 100 : tiempoRealHoras;
  const sobranteMins = m2! > lastEnd ? m2! - lastEnd : 0;
  const sobranteHoras = Math.round((sobranteMins / 60) * 100) / 100;

  return {
    horarioLabel: bloques.map((b) => b.label).join(" · "),
    horarioHoras,
    desdeInicioHastaSalidaHoras,
    tiempoRealHoras,
    sobranteHoras,
  };
}

export default function PoncheClient({
  initialMaestros,
  initialRegistros,
  hoy,
  directorNombre = "Dirección Académica",
}: PoncheClientProps) {
  const [tab, setTab] = useState<"horas" | "estacion" | "config">("horas");
  const [maestros, setMaestros] = useState<MaestroPoncheConfig[]>(initialMaestros);
  const [registros, setRegistros] = useState<PoncheRecord[]>(initialRegistros);

  // Filtros Control de Horas
  const nowObj = new Date(`${hoy}T12:00:00`);
  const firstDayMonth = `${hoy.slice(0, 7)}-01`;
  const [fechaInicio, setFechaInicio] = useState(firstDayMonth);
  const [fechaFin, setFechaFin] = useState(hoy);
  const [profesorFilter, setProfesorFilter] = useState("todos");
  const [page, setPage] = useState(1);
  const [resumenPage, setResumenPage] = useState(1);
  const [configPage, setConfigPage] = useState(1);
  const PAGE_SIZE = 15;

  // Modo Kiosco (Pantalla bloqueada)
  const [kioscoOpen, setKioscoOpen] = useState(false);
  const [clockStr, setClockStr] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [poncheTipo, setPoncheTipo] = useState<TipoPonche>("CLASE");
  const [poncheObs, setPoncheObs] = useState("");
  const [sustituidoId, setSustituidoId] = useState("");
  const [submittingPonche, setSubmittingPonche] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    title: string;
    detail: string;
  } | null>(null);

  // Desbloqueo Kiosco
  const [unlockModal, setUnlockModal] = useState(false);
  const [unlockPass, setUnlockPass] = useState("");
  const [unlockErr, setUnlockErr] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  // Cámara QR opcional en Kiosco
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Modal registro/edición manual
  const [manualModal, setManualModal] = useState(false);
  const [manualForm, setManualForm] = useState<{
    id?: string;
    profesor_id: string;
    profesor_nombre: string;
    fecha: string;
    hora_entrada: string;
    hora_salida: string;
    horas_aprobadas: string;
    tipo: TipoPonche;
    estado: EstadoPonche;
    minutos_tarde: number;
    observaciones: string;
  }>({
    profesor_id: initialMaestros[0]?.id || "",
    profesor_nombre: initialMaestros[0]?.nombre || "",
    fecha: hoy,
    hora_entrada: "08:30",
    hora_salida: "12:00",
    horas_aprobadas: "",
    tipo: "CLASE",
    estado: "A_TIEMPO",
    minutos_tarde: 0,
    observaciones: "OK",
  });
  const [savingManual, setSavingManual] = useState(false);

  // Edición inline de Código / Tarifa
  const [editingCfg, setEditingCfg] = useState<Record<string, { codigo: string; pin: string; tarifa: string }>>({});
  const [savingCfgId, setSavingCfgId] = useState<string | null>(null);
  const [busquedaConfig, setBusquedaConfig] = useState("");

  // Popup privado de PIN (tapa toda la pantalla para proteger tarifas/PINs de otros)
  const [privatePinModal, setPrivatePinModal] = useState<{ id: string; nombre: string; codigo: string } | null>(null);
  const [privatePin, setPrivatePin] = useState("");
  const [privatePinConfirm, setPrivatePinConfirm] = useState("");
  const [privatePinErr, setPrivatePinErr] = useState("");
  const [savingPrivatePin, setSavingPrivatePin] = useState(false);

  // Invitación por correo / WhatsApp y visor QR
  const [sendingMailId, setSendingMailId] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [qrModal, setQrModal] = useState<{ nombre: string; codigo: string; dataUrl: string } | null>(null);
  const [inviteEmailModal, setInviteEmailModal] = useState<{
    maestro: MaestroPoncheConfig;
    email: string;
    guardar: boolean;
    err: string;
  } | null>(null);

  // Edición inline de observación diaria del director (OK / Workshop / Emergencia)
  const [obsDrafts, setObsDrafts] = useState<Record<string, string>>({});
  const [savingObsId, setSavingObsId] = useState<string | null>(null);

  const handleSaveObsInline = async (id: string, value: string) => {
    setSavingObsId(id);
    const res = await actualizarObservacionPoncheAction({ id, observaciones: value });
    setSavingObsId(null);
    if (res.success) {
      setRegistros((prev) =>
        prev.map((item) => (item.id === id ? { ...item, observaciones: value.trim() || null } : item))
      );
      setObsDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } else {
      alert("Error al guardar observación: " + res.error);
    }
  };

  const handleSavePrivatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!privatePinModal) return;
    setPrivatePinErr("");
    const clean = privatePin.trim();
    if (!/^\d{4,6}$/.test(clean)) {
      setPrivatePinErr("El PIN debe tener entre 4 y 6 dígitos numéricos.");
      return;
    }
    if (clean !== privatePinConfirm.trim()) {
      setPrivatePinErr("Los PINs no coinciden.");
      return;
    }
    setSavingPrivatePin(true);
    const res = await actualizarPinMaestroPrivadoAction({
      profesorId: privatePinModal.id,
      pinPonche: clean,
    });
    setSavingPrivatePin(false);
    if (res.success) {
      setPrivatePinModal(null);
      setPrivatePin("");
      setPrivatePinConfirm("");
      await refreshAll();
      alert(`PIN de ${privatePinModal.nombre} actualizado de forma privada.`);
    } else {
      setPrivatePinErr(res.error || "No se pudo guardar el PIN.");
    }
  };

  const handleSendInviteEmail = async (m: MaestroPoncheConfig) => {
    const emailActual = (m.email || "").trim().toLowerCase();
    if (!emailActual || !emailActual.includes("@") || emailActual.endsWith(".local")) {
      setInviteEmailModal({ maestro: m, email: "", guardar: true, err: "" });
      return;
    }

    setSendingMailId(m.id);
    const res = await enviarInvitacionPinAction({
      profesorId: m.id,
      origin: window.location.origin,
    });
    setSendingMailId(null);
    if (res.success) {
      alert(`Correo enviado a ${res.email} con su enlace privado y código QR.`);
    } else if ((res as any).needsEmail) {
      setInviteEmailModal({ maestro: m, email: "", guardar: true, err: res.error || "" });
    } else {
      alert(res.error || "No se pudo enviar el correo.");
    }
  };

  const handleConfirmInviteEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmailModal) return;
    const targetEmail = inviteEmailModal.email.trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes("@") || targetEmail.endsWith(".local")) {
      setInviteEmailModal({
        ...inviteEmailModal,
        err: "Escribe un correo electrónico real (ej: docente@gmail.com).",
      });
      return;
    }

    setSendingMailId(inviteEmailModal.maestro.id);
    const res = await enviarInvitacionPinAction({
      profesorId: inviteEmailModal.maestro.id,
      origin: window.location.origin,
      emailDestino: targetEmail,
      guardarEmail: inviteEmailModal.guardar,
    });
    setSendingMailId(null);

    if (res.success) {
      const saved = inviteEmailModal.guardar;
      setInviteEmailModal(null);
      if (saved) await refreshAll();
      alert(`Correo enviado a ${res.email} con su enlace privado y código QR.`);
    } else {
      setInviteEmailModal({
        ...inviteEmailModal,
        err: res.error || "No se pudo enviar el correo.",
      });
    }
  };

  const handleCopyInviteLink = async (m: MaestroPoncheConfig) => {
    const res = await generarLinkPinAction({
      profesorId: m.id,
      origin: window.location.origin,
    });
    if (res.success && res.url) {
      await navigator.clipboard.writeText(res.url);
      setCopiedLinkId(m.id);
      setTimeout(() => setCopiedLinkId((prev) => (prev === m.id ? null : prev)), 2500);
    } else {
      alert(res.error || "No se pudo generar el enlace.");
    }
  };

  const handleOpenQrModal = async (m: MaestroPoncheConfig) => {
    const cur = editingCfg[m.id]?.codigo || m.codigo_ponche;
    const dataUrl = await QRCode.toDataURL(cur, {
      width: 340,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    });
    setQrModal({ nombre: m.nombre, codigo: cur, dataUrl });
  };

  useEffect(() => {
    const updateClock = () => {
      const s = new Intl.DateTimeFormat("es-DO", {
        timeZone: "America/Santo_Domingo",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      }).format(new Date());
      setClockStr(s);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const refreshAll = async () => {
    const res = await getPoncheDashboardData();
    if (res.success) {
      setMaestros(res.maestros);
      setRegistros(res.registros);
    }
  };

  // Registros filtrados en orden cronológico ascendente (del día 1 al último día)
  const filteredRegistros = useMemo(() => {
    return registros
      .filter((r) => {
        if (fechaInicio && r.fecha < fechaInicio) return false;
        if (fechaFin && r.fecha > fechaFin) return false;
        if (profesorFilter !== "todos" && r.profesor_id !== profesorFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const cmpFecha = a.fecha.localeCompare(b.fecha);
        if (cmpFecha !== 0) return cmpFecha;
        return (a.hora_entrada || "").localeCompare(b.hora_entrada || "");
      });
  }, [registros, fechaInicio, fechaFin, profesorFilter]);

  const paginatedRegistros = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredRegistros.slice(start, start + PAGE_SIZE);
  }, [filteredRegistros, page]);

  // Métricas resumen (alineadas al formato de Wilson)
  const kpis = useMemo(() => {
    const total = filteredRegistros.length;
    const aTiempo = filteredRegistros.filter((r) => r.estado === "A_TIEMPO").length;
    const tarde = filteredRegistros.filter((r) => r.estado === "TARDE").length;
    const ausente = filteredRegistros.filter((r) => r.estado === "AUSENTE").length;
    const sinSalida = filteredRegistros.filter((r) => r.estado === "SIN_SALIDA" || (r.hora_entrada && !r.hora_salida && r.estado !== "AUSENTE")).length;
    const sustituto = filteredRegistros.filter((r) => r.tipo === "SUSTITUTO").length;
    const totalHoras = filteredRegistros.reduce((acc, r) => acc + Number(r.horas_trabajadas || 0), 0);
    return { total, aTiempo, tarde, ausente, sinSalida, sustituto, totalHoras };
  }, [filteredRegistros]);

  // Resumen agrupado por maestro
  const resumenPorMaestro = useMemo(() => {
    const map = new Map<string, { id: string; nombre: string; dias: number; horas: number; extra: number; tarifa: number; importe: number }>();
    const tarifaMap = new Map(maestros.map((m) => [m.id, m.tarifa_hora || 0]));

    filteredRegistros.forEach((r) => {
      if (r.estado === "AUSENTE") return;
      const prev = map.get(r.profesor_id) || {
        id: r.profesor_id,
        nombre: r.profesor_nombre,
        dias: 0,
        horas: 0,
        extra: 0,
        tarifa: tarifaMap.get(r.profesor_id) || 0,
        importe: 0,
      };
      const hrs = Number(r.horas_trabajadas || 0);
      prev.dias += 1;
      prev.horas += hrs;
      if (r.tipo === "WORKSHOP" || r.tipo === "EXTRA") {
        prev.extra += hrs;
      }
      prev.importe = Math.round(prev.horas * prev.tarifa * 100) / 100;
      map.set(r.profesor_id, prev);
    });
    return Array.from(map.values()).sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [filteredRegistros, maestros]);

  const nombreMesHeader = useMemo(() => {
    const dt = new Date(`${fechaFin || hoy}T12:00:00`);
    return `${MESES_ES[dt.getMonth()] || ""} ${dt.getFullYear()}`;
  }, [fechaFin, hoy]);

  // Reporte individual por maestro para impresión (1 hoja por maestro)
  const reportesPorMaestro = useMemo(() => {
    const tarifaMap = new Map(maestros.map((m) => [m.id, m.tarifa_hora || 0]));
    const groups = new Map<
      string,
      {
        profesorId: string;
        profesorNombre: string;
        tarifa: number;
        registros: PoncheRecord[];
        kpis: {
          total: number;
          aTiempo: number;
          tarde: number;
          ausente: number;
          sinSalida: number;
          sustituto: number;
          totalHoras: number;
          horasExtra: number;
          importe: number;
        };
      }
    >();

    filteredRegistros.forEach((r) => {
      const existing = groups.get(r.profesor_id) || {
        profesorId: r.profesor_id,
        profesorNombre: r.profesor_nombre,
        tarifa: tarifaMap.get(r.profesor_id) || 0,
        registros: [],
        kpis: {
          total: 0,
          aTiempo: 0,
          tarde: 0,
          ausente: 0,
          sinSalida: 0,
          sustituto: 0,
          totalHoras: 0,
          horasExtra: 0,
          importe: 0,
        },
      };
      existing.registros.push(r);
      existing.kpis.total += 1;
      if (r.estado === "A_TIEMPO") existing.kpis.aTiempo += 1;
      if (r.estado === "TARDE") existing.kpis.tarde += 1;
      if (r.estado === "AUSENTE") existing.kpis.ausente += 1;
      if (r.estado === "SIN_SALIDA" || (r.hora_entrada && !r.hora_salida && r.estado !== "AUSENTE")) {
        existing.kpis.sinSalida += 1;
      }
      if (r.tipo === "SUSTITUTO") existing.kpis.sustituto += 1;
      if (r.estado !== "AUSENTE") {
        const hrs = Number(r.horas_trabajadas || 0);
        existing.kpis.totalHoras += hrs;
        if (r.tipo === "WORKSHOP" || r.tipo === "EXTRA") {
          existing.kpis.horasExtra += hrs;
        }
        existing.kpis.importe = Math.round(existing.kpis.totalHoras * existing.tarifa * 100) / 100;
      }
      groups.set(r.profesor_id, existing);
    });

    return Array.from(groups.values()).sort((a, b) => a.profesorNombre.localeCompare(b.profesorNombre));
  }, [filteredRegistros, maestros]);

  // Procesar ponche
  const handlePonchar = async (codeOverride?: string) => {
    const code = (codeOverride ?? pinInput).trim();
    if (!code || submittingPonche) return;
    setSubmittingPonche(true);
    setFeedback(null);

    const res = await registrarPoncheAction({
      identificador: code,
      tipo: poncheTipo,
      observaciones: poncheObs,
      sustituidoId: poncheTipo === "SUSTITUTO" ? sustituidoId || undefined : undefined,
    });

    setSubmittingPonche(false);
    setPinInput("");
    setPoncheObs("");
    setSustituidoId("");

    if (res.success) {
      if (res.evento === "ENTRADA") {
        setFeedback({
          ok: true,
          title: `Entrada Registrada · ${res.maestro}`,
          detail: `${res.hora} · ${res.estado === "TARDE" ? `Tarde (${res.minutosTarde} min)` : "A tiempo"}`,
        });
      } else {
        setFeedback({
          ok: true,
          title: `Salida Registrada · ${res.maestro}`,
          detail: `${res.hora} · Total trabajado: ${res.horasTrabajadas} hrs`,
        });
      }
      await refreshAll();
    } else {
      setFeedback({
        ok: false,
        title: "No se pudo registrar",
        detail: res.error || "Código o PIN no reconocido.",
      });
    }
  };

  // Cámara QR (usa BarcodeDetector nativo si está disponible en Chrome/Edge/Android)
  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 100);

      const BarcodeDetectorClass = (window as any).BarcodeDetector;
      if (BarcodeDetectorClass) {
        const detector = new BarcodeDetectorClass({ formats: ["qr_code", "code_128", "code_39"] });
        const scanInterval = setInterval(async () => {
          if (!videoRef.current || !streamRef.current) {
            clearInterval(scanInterval);
            return;
          }
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes && codes.length > 0 && codes[0].rawValue) {
              clearInterval(scanInterval);
              stopCamera();
              await handlePonchar(codes[0].rawValue);
            }
          } catch {
            // ignorar frame
          }
        }, 600);
      }
    } catch {
      alert("No se pudo acceder a la cámara. Usa el PIN o código en el teclado.");
    }
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingManual(true);
    const prof = maestros.find((m) => m.id === manualForm.profesor_id);
    const parsedHoras =
      manualForm.horas_aprobadas.trim() !== ""
        ? Number(manualForm.horas_aprobadas.replace(",", "."))
        : null;
    const res = await guardarRegistroPoncheManualAction({
      id: manualForm.id,
      profesor_id: manualForm.profesor_id,
      profesor_nombre: prof?.nombre || manualForm.profesor_nombre,
      fecha: manualForm.fecha,
      hora_entrada: manualForm.estado === "AUSENTE" ? null : manualForm.hora_entrada,
      hora_salida: manualForm.estado === "AUSENTE" || manualForm.estado === "SIN_SALIDA" ? null : manualForm.hora_salida,
      horas_aprobadas: parsedHoras !== null && !Number.isNaN(parsedHoras) ? parsedHoras : null,
      tipo: manualForm.tipo,
      estado: manualForm.estado,
      minutos_tarde: manualForm.minutos_tarde,
      observaciones: manualForm.observaciones,
    });
    setSavingManual(false);
    if (res.success) {
      setManualModal(false);
      await refreshAll();
    } else {
      alert("Error: " + res.error);
    }
  };

  const handleUnlockKiosco = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlocking(true);
    setUnlockErr("");
    const res = await validarSalidaKioscoAction(unlockPass);
    setUnlocking(false);
    if (res.success) {
      stopCamera();
      setUnlockModal(false);
      setUnlockPass("");
      setKioscoOpen(false);
    } else {
      setUnlockErr(res.error || "Contraseña incorrecta.");
    }
  };

  const handleSaveMaestroCfg = async (m: MaestroPoncheConfig) => {
    const draft = editingCfg[m.id] || {
      codigo: m.codigo_ponche,
      pin: m.pin_ponche,
      tarifa: String(m.tarifa_hora || 0),
    };
    setSavingCfgId(m.id);
    const res = await actualizarConfigMaestroPoncheAction({
      profesorId: m.id,
      codigoPonche: draft.codigo,
      pinPonche: draft.pin,
      tarifaHora: Number(draft.tarifa) || 0,
    });
    setSavingCfgId(null);
    if (res.success) {
      await refreshAll();
      alert(`Configuración de ${m.nombre} guardada.`);
    } else {
      alert("Error: " + res.error);
    }
  };

  const handleExportCsv = () => {
    const headers = ["Fecha", "Maestro", "Nivel/Materia", "Entrada", "Salida", "Horas", "Tipo", "Estado", "Observaciones"];
    const lines = [
      headers.join(","),
      ...filteredRegistros.map((r) =>
        [
          r.fecha,
          `"${r.profesor_nombre}"`,
          `"${r.nivel_materia || ""}"`,
          r.hora_entrada || "",
          r.hora_salida || "",
          r.horas_trabajadas,
          r.tipo,
          r.estado === "AUSENTE" ? "Ausente" : r.estado,
          `"${(r.observaciones || "").replace(/"/g, "'")}"`,
        ].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `control-horas-trabajadas-${fechaInicio}-al-${fechaFin}.csv`;
    a.click();
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* HEADER PRINCIPAL (Se oculta al imprimir) */}
      <div className="print:hidden bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Control de Horas Trabajadas &amp; Ponche
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Registro de entradas, salidas, horas de nómina y estación Modo Kiosco para maestros.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setTab("horas")}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                tab === "horas" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
              }`}
            >
              Control de Horas
            </button>
            <button
              type="button"
              onClick={() => setTab("estacion")}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                tab === "estacion" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
              }`}
            >
              Estación Ponche
            </button>
            <button
              type="button"
              onClick={() => setTab("config")}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                tab === "config" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
              }`}
            >
              PINs &amp; Tarifas
            </button>
          </div>
        </div>
      </div>

      {/* ================= TAB 1: CONTROL DE HORAS TRABAJADAS ================= */}
      {tab === "horas" && (
        <div className="space-y-6">
          {/* VISTA DE PANTALLA (Se oculta al imprimir para dar paso a las hojas individuales por maestro) */}
          <div className="print:hidden space-y-6">

          {/* Barra de Filtros y Acciones (1 sola línea uniforme en desktop, altura h-9) */}
          <div className="print:hidden bg-white px-4 py-3 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {/* Segmented control período rápido */}
              <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl h-9 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const base = new Date(`${hoy}T12:00:00`);
                    const prevStart = new Date(base.getFullYear(), base.getMonth() - 1, 1);
                    const prevEnd = new Date(base.getFullYear(), base.getMonth(), 0);
                    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                    setPage(1);
                    setFechaInicio(fmt(prevStart));
                    setFechaFin(fmt(prevEnd));
                  }}
                  className="px-2.5 h-7 rounded-lg hover:bg-white hover:shadow-2xs text-slate-700 font-bold cursor-pointer transition whitespace-nowrap"
                  title="Seleccionar todo el mes anterior (ideal para imprimir el día 5)"
                >
                  Mes Anterior
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const base = new Date(`${hoy}T12:00:00`);
                    const curStart = new Date(base.getFullYear(), base.getMonth(), 1);
                    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                    setPage(1);
                    setFechaInicio(fmt(curStart));
                    setFechaFin(hoy);
                  }}
                  className="px-2.5 h-7 rounded-lg hover:bg-white hover:shadow-2xs text-slate-700 font-bold cursor-pointer transition whitespace-nowrap"
                >
                  Mes Actual
                </button>
              </div>

              {/* Rango de fechas compacto en 1 solo control */}
              <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 h-9 shrink-0">
                <input
                  type="date"
                  aria-label="Fecha desde"
                  value={fechaInicio}
                  onChange={(e) => { setPage(1); setFechaInicio(e.target.value); }}
                  className="bg-transparent font-bold text-slate-900 focus:outline-none text-xs w-[112px]"
                />
                <span className="text-slate-400 font-bold">→</span>
                <input
                  type="date"
                  aria-label="Fecha hasta"
                  value={fechaFin}
                  onChange={(e) => { setPage(1); setFechaFin(e.target.value); }}
                  className="bg-transparent font-bold text-slate-900 focus:outline-none text-xs w-[112px]"
                />
              </div>

              {/* Selector de maestro */}
              <select
                aria-label="Filtrar por maestro"
                value={profesorFilter}
                onChange={(e) => { setPage(1); setProfesorFilter(e.target.value); }}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 h-9 font-bold text-slate-800 focus:outline-none text-xs max-w-[210px]"
              >
                <option value="todos">Todos los maestros</option>
                {maestros.map((m) => (
                  <option key={m.id} value={m.id}>{m.nombre}</option>
                ))}
              </select>
            </div>

            {/* Acciones alineadas en 1 sola línea (nunca se parten) */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setManualForm({
                    profesor_id: maestros[0]?.id || "",
                    profesor_nombre: maestros[0]?.nombre || "",
                    fecha: hoy,
                    hora_entrada: "08:30",
                    hora_salida: "12:00",
                    horas_aprobadas: "",
                    tipo: "CLASE",
                    estado: "A_TIEMPO",
                    minutos_tarde: 0,
                    observaciones: "OK",
                  });
                  setManualModal(true);
                }}
                className="px-3 h-9 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[16px]">add</span>
                <span>Registro</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                title="Exportar a Excel / CSV"
              >
                <span className="material-symbols-outlined text-[16px]">download</span>
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[16px]">print</span>
                <span>Imprimir</span>
              </button>
            </div>
          </div>

          {/* 4 Tarjetas Resumen limpias */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Horas</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">{kpis.total} reg.</span>
              </div>
              <p className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">{formatHoursHM(kpis.totalHoras)}</p>
            </div>
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-2">
              <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">A Tiempo</span>
              <p className="text-2xl sm:text-3xl font-black text-emerald-700 tracking-tight">{kpis.aTiempo}</p>
            </div>
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-2">
              <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Tardanzas</span>
              <p className="text-2xl sm:text-3xl font-black text-amber-700 tracking-tight">{kpis.tarde}</p>
            </div>
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#990000] uppercase tracking-wider">Ausentes</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">{kpis.sinSalida} sin salida</span>
              </div>
              <p className="text-2xl sm:text-3xl font-black text-[#990000] tracking-tight">{kpis.ausente}</p>
            </div>
          </div>

          {/* Tabla Detalle de Marcaciones */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Detalle de Marcaciones · {nombreMesHeader}</h2>
                <p className="text-xs text-slate-500">Entradas, salidas, horas trabajadas y observaciones</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase text-slate-400">
                    <th className="py-3 px-4">Fecha</th>
                    <th className="py-3 px-4">Maestro</th>
                    <th className="py-3 px-4">Nivel / Materia</th>
                    <th className="py-3 px-3 text-center">Entrada</th>
                    <th className="py-3 px-3 text-center">Salida</th>
                    <th className="py-3 px-3 text-center">Horas</th>
                    <th className="py-3 px-3 text-center">Estado</th>
                    <th className="py-3 px-4 min-w-[260px]">Observación</th>
                    <th className="py-3 px-4 text-right print:hidden">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedRegistros.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400">
                        No hay ponches registrados en este período todavía.
                      </td>
                    </tr>
                  ) : (
                    paginatedRegistros.map((r) => {
                      const sch = getScheduleInfo(
                        maestros,
                        r.profesor_id,
                        r.fecha,
                        r.hora_entrada,
                        r.hora_salida,
                        r.tipo
                      );
                      const extraPendiente =
                        r.estado !== "AUSENTE" && r.hora_salida
                          ? Math.round((sch.desdeInicioHastaSalidaHoras - (r.horas_trabajadas || 0)) * 100) / 100
                          : 0;
                      const excesoGuardado =
                        r.estado !== "AUSENTE" &&
                        r.hora_salida &&
                        r.tipo === "CLASE" &&
                        sch.horarioLabel &&
                        (r.horas_trabajadas || 0) > sch.horarioHoras + 0.1
                          ? Math.round(((r.horas_trabajadas || 0) - sch.horarioHoras) * 100) / 100
                          : 0;
                      const openEditRow = () => {
                        setManualForm({
                          id: r.id,
                          profesor_id: r.profesor_id,
                          profesor_nombre: r.profesor_nombre,
                          fecha: r.fecha,
                          hora_entrada: r.hora_entrada || "08:30",
                          hora_salida: r.hora_salida || "12:00",
                          horas_aprobadas: r.horas_trabajadas > 0 ? String(r.horas_trabajadas) : "",
                          tipo: r.tipo,
                          estado: r.estado,
                          minutos_tarde: r.minutos_tarde || 0,
                          observaciones: r.observaciones || "",
                        });
                        setManualModal(true);
                      };
                      return (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-bold text-slate-800 whitespace-nowrap">{r.fecha}</td>
                        <td className="py-3 px-4 font-bold text-slate-900">{r.profesor_nombre}</td>
                        <td className="py-3 px-4 text-slate-500">{r.nivel_materia || "Instituto"}</td>
                        <td className="py-3 px-3 text-center font-mono">{r.hora_entrada || "—"}</td>
                        <td className="py-3 px-3 text-center font-mono">{r.hora_salida || "—"}</td>
                        <td className="py-3 px-3 text-center">
                          <span className="font-bold text-slate-900 block">
                            {r.horas_trabajadas > 0 ? formatHoursHM(r.horas_trabajadas) : "—"}
                          </span>
                          {extraPendiente >= 0.25 && (
                            <button
                              type="button"
                              onClick={openEditRow}
                              className="mt-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold cursor-pointer transition"
                              title="Hay tiempo sobrante después del horario asignado. Haz clic para aprobar o rechazar horas extra."
                            >
                              +{formatHoursHM(extraPendiente)} extra
                            </button>
                          )}
                          {extraPendiente < 0.25 && excesoGuardado >= 0.15 && (
                            <button
                              type="button"
                              onClick={openEditRow}
                              className="mt-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 text-[#990000] border border-rose-200 text-[10px] font-bold cursor-pointer transition"
                              title={`Tiene +${formatHoursHM(excesoGuardado)} por encima de su horario (${formatHoursHM(sch.horarioHoras)}). Haz clic para rechazar el exceso o dejarlo aprobado.`}
                            >
                              +{formatHoursHM(excesoGuardado)} sobre horario
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            r.estado === "A_TIEMPO" ? "bg-emerald-50 text-emerald-700" :
                            r.estado === "TARDE" ? "bg-amber-50 text-amber-800" :
                            r.estado === "AUSENTE" ? "bg-rose-50 text-[#990000]" :
                            "bg-slate-100 text-slate-700"
                          }`}>
                            {r.estado === "A_TIEMPO" ? "A tiempo" :
                             r.estado === "TARDE" ? `Tarde ${r.minutos_tarde}m` :
                             r.estado === "AUSENTE" ? "Ausente" : "Sin salida"}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          <div className="flex items-center gap-1.5">
                            {r.tipo !== "CLASE" && (
                              <span className="text-[10px] font-black uppercase bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded shrink-0">
                                {r.tipo}
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={savingObsId === r.id}
                              onClick={() => handleSaveObsInline(r.id, "OK")}
                              className={`px-2 py-1 rounded-lg text-[10px] font-black shrink-0 cursor-pointer transition ${
                                (r.observaciones || "").trim().toUpperCase() === "OK"
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-slate-200"
                              }`}
                              title="Aprobar jornada del día con OK"
                            >
                              OK
                            </button>
                            <input
                              type="text"
                              value={obsDrafts[r.id] !== undefined ? obsDrafts[r.id] : r.observaciones || ""}
                              onChange={(e) => setObsDrafts({ ...obsDrafts, [r.id]: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void handleSaveObsInline(
                                    r.id,
                                    obsDrafts[r.id] !== undefined ? obsDrafts[r.id] : r.observaciones || ""
                                  );
                                }
                              }}
                              placeholder="Nota del director (ej: OK, Workshop, Emergencia...)"
                              className="w-full min-w-[150px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#990000] focus:outline-none text-[11px] font-medium text-slate-800"
                            />
                            {obsDrafts[r.id] !== undefined && obsDrafts[r.id] !== (r.observaciones || "") && (
                              <button
                                type="button"
                                disabled={savingObsId === r.id}
                                onClick={() => handleSaveObsInline(r.id, obsDrafts[r.id])}
                                className="px-2 py-1 rounded-lg bg-[#990000] text-white text-[11px] font-black shrink-0 cursor-pointer"
                                title="Guardar observación"
                              >
                                {savingObsId === r.id ? "..." : "✓"}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap print:hidden">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={openEditRow}
                              className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-600 hover:text-slate-900 inline-flex items-center justify-center cursor-pointer transition"
                              title="Editar ponche / revisar horas extra"
                              aria-label="Editar ponche"
                            >
                              <span className="material-symbols-outlined text-[16px]">edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (confirm("¿Eliminar este registro de ponche?")) {
                                  await eliminarPoncheAction(r.id);
                                  await refreshAll();
                                }
                              }}
                              className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer transition"
                              title="Eliminar registro"
                              aria-label="Eliminar registro"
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
          </div>

          <div className="print:hidden">
            <PaginationBar
              page={page}
              pageSize={PAGE_SIZE}
              total={filteredRegistros.length}
              onPageChange={setPage}
              label="marcaciones"
            />
          </div>

          {/* Resumen de Horas por Maestro (Para Nómina) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-extrabold text-slate-900">Resumen de Horas por Maestro</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase text-slate-400">
                    <th className="py-3 px-5">Maestro</th>
                    <th className="py-3 px-4 text-center">Días</th>
                    <th className="py-3 px-4 text-center">Horas</th>
                    <th className="py-3 px-4 text-center">Extra / Workshop</th>
                    <th className="py-3 px-4 text-right">Tarifa/h</th>
                    <th className="py-3 px-5 text-right">Importe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resumenPorMaestro.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">Sin horas acumuladas en el rango.</td>
                    </tr>
                  ) : (
                    resumenPorMaestro
                      .slice((resumenPage - 1) * PAGE_SIZE, resumenPage * PAGE_SIZE)
                      .map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => {
                          setPage(1);
                          setProfesorFilter(profesorFilter === row.id ? "todos" : row.id);
                        }}
                        className={`cursor-pointer transition ${
                          profesorFilter === row.id ? "bg-red-50/60" : "hover:bg-slate-50"
                        }`}
                        title="Haz clic para ver solo la hoja de este maestro"
                      >
                        <td className="py-3 px-5 font-bold text-slate-900">
                          <span className="hover:text-[#990000] hover:underline">{row.nombre}</span>
                        </td>
                        <td className="py-3 px-4 text-center">{row.dias}</td>
                        <td className="py-3 px-4 text-center font-bold">{formatHoursHM(row.horas)}</td>
                        <td className="py-3 px-4 text-center">{formatHoursHM(row.extra)}</td>
                        <td className="py-3 px-4 text-right font-mono">
                          {row.tarifa > 0 ? `RD$ ${row.tarifa.toLocaleString()}` : "—"}
                        </td>
                        <td className="py-3 px-5 text-right font-black text-slate-900">
                          {row.importe > 0 ? `RD$ ${row.importe.toLocaleString()}` : "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {resumenPorMaestro.length > PAGE_SIZE && (
              <div className="px-5 py-3 border-t border-slate-100 print:hidden">
                <PaginationBar
                  page={resumenPage}
                  pageSize={PAGE_SIZE}
                  total={resumenPorMaestro.length}
                  onPageChange={setResumenPage}
                  label="maestros"
                />
              </div>
            )}
          </div>

          {/* FIN VISTA DE PANTALLA */}
          </div>

          {/* VISTA IMPRIMIBLE: 1 HOJA CARTA VERTICAL POR MAESTRO */}
          <div className="hidden print:block text-slate-900 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
            {reportesPorMaestro.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-sm">
                No hay registros de ponche en el rango seleccionado para imprimir.
              </div>
            ) : (
              reportesPorMaestro.map((rep, idx) => (
                <section
                  key={rep.profesorId}
                  style={idx < reportesPorMaestro.length - 1 ? { breakAfter: "page", pageBreakAfter: "always" } : undefined}
                  className="space-y-3"
                >
                  {/* Cabecera oficial Crossover */}
                  <div className="border-b-2 border-[#990000] pb-2.5 flex justify-between items-center gap-4">
                    <div className="flex items-center gap-3">
                      <img src="/rojo.png" alt="Crossover" className="h-9 w-auto object-contain" />
                      <div>
                        <p className="text-[9px] font-bold uppercase tracking-widest text-slate-500">
                          Centro Educativo Crossover
                        </p>
                        <p className="text-sm font-black text-slate-900 mt-0.5">
                          Docente: {rep.profesorNombre}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <h2 className="text-sm font-black uppercase text-[#990000]">Control de Horas Trabajadas</h2>
                      <p className="text-xs font-bold text-slate-900">Mes: {nombreMesHeader}</p>
                      <p className="text-[10px] text-slate-500">Período: {fechaInicio} al {fechaFin}</p>
                    </div>
                  </div>

                  {/* Barra resumen ejecutiva (compacta, sin 7 cajitas amontonadas) */}
                  <div className="flex flex-wrap justify-between items-center gap-2 border border-slate-300 bg-slate-50 rounded-md px-3 py-1.5 text-[10px]">
                    <span><strong>Registros:</strong> {rep.kpis.total}</span>
                    <span><strong>A tiempo:</strong> {rep.kpis.aTiempo}</span>
                    <span><strong>Tarde:</strong> {rep.kpis.tarde}</span>
                    <span><strong>Ausente:</strong> {rep.kpis.ausente}</span>
                    <span><strong>Sin salida:</strong> {rep.kpis.sinSalida}</span>
                    <span><strong>Sustituto:</strong> {rep.kpis.sustituto}</span>
                    <span className="font-black text-slate-900">
                      <strong>Total Horas:</strong> {formatHoursHM(rep.kpis.totalHoras)}
                    </span>
                  </div>

                  {/* Tabla compacta de marcaciones del maestro */}
                  <table className="w-full text-left border-collapse text-[10px] border border-slate-400">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-400 text-[9px] font-bold uppercase text-slate-800">
                        <th className="py-1.5 px-2 border-r border-slate-300">Fecha</th>
                        <th className="py-1.5 px-2 border-r border-slate-300">Nivel / Materia</th>
                        <th className="py-1.5 px-1.5 text-center border-r border-slate-300">Entrada</th>
                        <th className="py-1.5 px-1.5 text-center border-r border-slate-300">Salida</th>
                        <th className="py-1.5 px-1.5 text-center border-r border-slate-300">Horas</th>
                        <th className="py-1.5 px-1.5 text-center border-r border-slate-300">Estado</th>
                        <th className="py-1.5 px-2 text-center">Observación</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-300">
                      {rep.registros.map((r, rIdx) => {
                        const obsText = `${r.tipo !== "CLASE" ? `[${r.tipo}] ` : ""}${r.observaciones || "—"}`.trim();
                        const isShortCentered = obsText.toUpperCase() === "OK" || obsText === "—";
                        return (
                        <tr key={r.id} className={`break-inside-avoid ${rIdx % 2 === 1 ? "bg-slate-50/60" : ""}`}>
                          <td className="py-1 px-2 font-mono font-bold border-r border-slate-300 whitespace-nowrap">{r.fecha}</td>
                          <td className="py-1 px-2 border-r border-slate-300">{r.nivel_materia || "Instituto"}</td>
                          <td className="py-1 px-1.5 text-center font-mono border-r border-slate-300">{r.hora_entrada || "—"}</td>
                          <td className="py-1 px-1.5 text-center font-mono border-r border-slate-300">{r.hora_salida || "—"}</td>
                          <td className="py-1 px-1.5 text-center font-bold border-r border-slate-300">
                            {r.horas_trabajadas > 0 ? formatHoursHM(r.horas_trabajadas) : "—"}
                          </td>
                          <td className="py-1 px-1.5 text-center font-bold border-r border-slate-300 whitespace-nowrap">
                            {r.estado === "A_TIEMPO" ? "A tiempo" :
                             r.estado === "TARDE" ? `Tarde ${r.minutos_tarde}m` :
                             r.estado === "AUSENTE" ? "Ausente" : "Sin salida"}
                          </td>
                          <td className={`py-1 px-2 ${isShortCentered ? "text-center font-bold" : "text-left"}`}>
                            {obsText}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {/* Totales de nómina + Firmas en bloque indivisible */}
                  <div className="break-inside-avoid space-y-8 pt-1">
                    <div className="flex justify-between items-center border border-slate-400 rounded-md px-3.5 py-2 text-[11px] bg-slate-50">
                      <div>
                        <span className="font-bold text-slate-600">Extra / Workshop:</span>{" "}
                        <span className="font-black text-slate-900">{formatHoursHM(rep.kpis.horasExtra)}</span>
                      </div>
                      <div>
                        <span className="font-bold text-slate-600">Tarifa/h:</span>{" "}
                        <span className="font-mono font-bold text-slate-900">
                          {rep.tarifa > 0 ? `RD$ ${rep.tarifa.toLocaleString()}` : "—"}
                        </span>
                      </div>
                      <div>
                        <span className="font-bold text-slate-600">Total a Pagar:</span>{" "}
                        <span className="font-black text-[#990000]">
                          {rep.kpis.importe > 0 ? `RD$ ${rep.kpis.importe.toLocaleString()}` : "—"}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-16 pt-8 text-center text-[11px]">
                      <div>
                        <div className="border-t border-slate-800 pt-1.5 font-bold text-slate-900">{rep.profesorNombre}</div>
                        <p className="text-slate-500 text-[9px] uppercase tracking-wider mt-0.5">Docente</p>
                      </div>
                      <div>
                        <div className="border-t border-slate-800 pt-1.5 font-bold text-slate-900">{directorNombre}</div>
                        <p className="text-slate-500 text-[9px] uppercase tracking-wider mt-0.5">Director</p>
                      </div>
                    </div>
                  </div>
                </section>
              ))
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 2: ESTACIÓN DE PONCHE & KIOSCO ================= */}
      {tab === "estacion" && (
        <div className="max-w-xl mx-auto space-y-5">
          {/* Lanzador de Modo Kiosco para Tablet / Recepción */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
            <div>
              <h2 className="text-base font-black text-slate-900">Modo Kiosco (Pantalla Dedicada)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Abre la pantalla independiente para tablet o recepción con teclado táctil y lector QR.
              </p>
            </div>
            <a
              href="/admin/dashboard/ponche/kiosco"
              target="_blank"
              rel="noopener noreferrer"
              className="bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold px-4 py-3 rounded-xl shadow-xs flex items-center justify-center gap-2 shrink-0 cursor-pointer transition"
            >
              <span className="material-symbols-outlined text-[18px]">lock_clock</span>
              <span>Abrir Modo Kiosco</span>
            </a>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-8 space-y-6 text-center shadow-sm">
            <div>
              <p className="text-3xl sm:text-4xl font-mono font-black text-slate-900 tabular-nums">{clockStr || "--:--:--"}</p>
              <p className="text-xs text-slate-400 font-medium mt-1">Ponche rápido desde dirección</p>
            </div>

          <div className="flex justify-center gap-2 text-xs font-bold">
            {(["CLASE", "WORKSHOP", "SUSTITUTO"] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => {
                  setPoncheTipo(tp);
                  if (tp !== "SUSTITUTO") setSustituidoId("");
                }}
                className={`px-3 py-1.5 rounded-xl border cursor-pointer transition ${
                  poncheTipo === tp
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                {tp === "CLASE" ? "Clase Regular" : tp === "WORKSHOP" ? "Workshop" : "Sustituto"}
              </button>
            ))}
          </div>

          {poncheTipo === "SUSTITUTO" && (
            <div className="text-left bg-indigo-50 border border-indigo-200 rounded-2xl p-3 space-y-1.5">
              <label className="block text-[11px] font-bold uppercase text-indigo-900">
                ¿A cuál maestro titular estás sustituyendo?
              </label>
              <select
                value={sustituidoId}
                onChange={(e) => setSustituidoId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-200 text-xs font-bold text-slate-900 focus:outline-none"
              >
                <option value="">Selecciona al maestro ausente...</option>
                {maestros.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handlePonchar();
            }}
            className="space-y-3"
          >
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Escribe tu PIN o código (ej: CK-01)"
              className="w-full text-center text-xl font-mono font-black tracking-widest py-4 px-4 rounded-2xl bg-slate-50 border border-slate-200 focus:outline-none focus:border-[#990000]"
            />
            <button
              type="submit"
              disabled={submittingPonche}
              className="w-full py-3.5 rounded-2xl bg-[#990000] hover:bg-[#800000] text-white font-bold text-sm shadow-sm cursor-pointer disabled:opacity-50"
            >
              {submittingPonche ? "Procesando..." : "Registrar Entrada / Salida"}
            </button>
          </form>

          {feedback && (
            <div className={`p-4 rounded-2xl border text-xs font-bold ${
              feedback.ok ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-rose-50 border-rose-200 text-rose-900"
            }`}>
              <p className="text-sm font-black">{feedback.title}</p>
              <p className="mt-0.5">{feedback.detail}</p>
            </div>
          )}
          </div>
        </div>
      )}

      {/* ================= TAB 3: CONFIGURACIÓN PINS & TARIFAS ================= */}
      {tab === "config" && (() => {
        const maestrosConfigFiltrados = maestros.filter((m) => {
          const q = busquedaConfig.trim().toLowerCase();
          if (!q) return true;
          return `${m.nombre} ${m.email} ${m.codigo_ponche}`.toLowerCase().includes(q);
        });
        const maestrosConfigPaginados = maestrosConfigFiltrados.slice(
          (configPage - 1) * PAGE_SIZE,
          configPage * PAGE_SIZE
        );
        return (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Códigos, PINs Privados y Tarifas</h2>
              <p className="text-xs text-slate-500">
                PINs ocultos por privacidad. Envía el enlace al docente o usa <strong>PIN</strong> en modo pantalla privada.
              </p>
            </div>
            <input
              type="text"
              value={busquedaConfig}
              onChange={(e) => {
                setConfigPage(1);
                setBusquedaConfig(e.target.value);
              }}
              placeholder="Buscar maestro..."
              className="w-full sm:w-64 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#990000] focus:outline-none text-xs font-medium text-slate-800"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase text-slate-400">
                  <th className="py-3 px-5">Maestro</th>
                  <th className="py-3 px-4">Código</th>
                  <th className="py-3 px-4">PIN</th>
                  <th className="py-3 px-4">Tarifa/h (RD$)</th>
                  <th className="py-3 px-4">Credenciales</th>
                  <th className="py-3 px-5 text-right">Guardar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {maestrosConfigPaginados.map((m) => {
                  const cur = editingCfg[m.id] || {
                    codigo: m.codigo_ponche,
                    pin: m.pin_ponche,
                    tarifa: String(m.tarifa_hora || 0),
                  };
                  const tienePin = Boolean(m.pin_ponche && m.pin_ponche.trim().length >= 4);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-bold text-slate-900">
                        {m.nombre}
                        <span className="block text-[11px] font-normal text-slate-400">{m.email}</span>
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          value={cur.codigo}
                          onChange={(e) => setEditingCfg({ ...editingCfg, [m.id]: { ...cur, codigo: e.target.value.toUpperCase() } })}
                          className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono font-bold bg-slate-50"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-1 rounded-lg font-mono font-bold text-[11px] ${
                          tienePin ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                        }`}>
                          {tienePin ? "••••" : "Sin PIN"}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min="0"
                          value={cur.tarifa}
                          onChange={(e) => setEditingCfg({ ...editingCfg, [m.id]: { ...cur, tarifa: e.target.value } })}
                          className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono font-bold bg-slate-50"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() => {
                              setPrivatePin("");
                              setPrivatePinConfirm("");
                              setPrivatePinErr("");
                              setPrivatePinModal({ id: m.id, nombre: m.nombre, codigo: cur.codigo });
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            PIN
                          </button>
                          <button
                            type="button"
                            disabled={sendingMailId === m.id}
                            onClick={() => handleSendInviteEmail(m)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-50"
                          >
                            {sendingMailId === m.id ? "..." : "Correo"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyInviteLink(m)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            {copiedLinkId === m.id ? "Copiado" : "Link"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenQrModal(m)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            QR
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          disabled={savingCfgId === m.id}
                          onClick={() => handleSaveMaestroCfg(m)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          {savingCfgId === m.id ? "..." : "Guardar"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {maestrosConfigFiltrados.length > PAGE_SIZE && (
            <div className="px-5 py-3 border-t border-slate-100">
              <PaginationBar
                page={configPage}
                pageSize={PAGE_SIZE}
                total={maestrosConfigFiltrados.length}
                onPageChange={setConfigPage}
                label="maestros"
              />
            </div>
          )}
        </div>
        );
      })()}

      {/* ================= MODAL KIOSCO PANTALLA BLOQUEADA ================= */}
      {kioscoOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col justify-between p-4 sm:p-8 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#990000] flex items-center justify-center font-black text-lg">C</div>
              <div>
                <p className="font-black text-sm tracking-tight">CROSSOVER · ESTACIÓN DE PONCHE</p>
                <p className="text-[11px] text-slate-400">{hoy}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setUnlockModal(true)}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">lock_open</span>
              <span>Salir de Kiosco</span>
            </button>
          </div>

          <div className="max-w-md w-full mx-auto my-auto space-y-5 text-center py-6">
            <p className="text-4xl sm:text-5xl font-mono font-black tracking-tight">{clockStr}</p>

            <div className="flex justify-center gap-2 text-xs font-bold">
              {(["CLASE", "WORKSHOP", "SUSTITUTO"] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => setPoncheTipo(tp)}
                  className={`px-3 py-1.5 rounded-xl cursor-pointer transition ${
                    poncheTipo === tp ? "bg-[#990000] text-white" : "bg-white/10 text-slate-300"
                  }`}
                >
                  {tp === "CLASE" ? "Clase Regular" : tp === "WORKSHOP" ? "Workshop" : "Sustituto"}
                </button>
              ))}
            </div>

            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void handlePonchar(); }}
              placeholder="PIN o Código (CK-01)"
              className="w-full text-center text-2xl font-mono font-black tracking-widest py-4 px-4 rounded-2xl bg-white/10 border border-white/20 text-white focus:outline-none focus:border-white"
            />

            {/* Teclado táctil */}
            <div className="grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "✓"].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    if (key === "C") setPinInput("");
                    else if (key === "✓") void handlePonchar();
                    else setPinInput((p) => p + key);
                  }}
                  className={`py-3.5 rounded-2xl font-black text-lg cursor-pointer transition ${
                    key === "✓"
                      ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                      : key === "C"
                      ? "bg-rose-900/60 hover:bg-rose-800 text-rose-200"
                      : "bg-white/10 hover:bg-white/20 text-white"
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-center gap-3">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px]">qr_code_scanner</span>
                  <span>Usar Cámara QR</span>
                </button>
              ) : (
                <div className="space-y-2 w-full">
                  <video ref={videoRef} className="w-full h-48 rounded-2xl object-cover bg-black border border-white/20" muted playsInline />
                  <button type="button" onClick={stopCamera} className="text-xs text-rose-300 font-bold cursor-pointer">
                    Cerrar Cámara
                  </button>
                </div>
              )}
            </div>

            {feedback && (
              <div className={`p-4 rounded-2xl border text-sm font-bold ${
                feedback.ok ? "bg-emerald-500/20 border-emerald-400 text-emerald-100" : "bg-rose-500/20 border-rose-400 text-rose-100"
              }`}>
                <p className="font-black text-base">{feedback.title}</p>
                <p className="text-xs mt-1">{feedback.detail}</p>
              </div>
            )}
          </div>

          <p className="text-center text-[11px] text-slate-500">
            Modo Kiosco Activo · El panel administrativo está bloqueado.
          </p>
        </div>
      )}

      {/* MODAL DESBLOQUEO DE KIOSCO */}
      {unlockModal && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleUnlockKiosco} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 text-slate-900">
            <h3 className="text-base font-black">Desbloquear Panel</h3>
            <p className="text-xs text-slate-500">Ingresa tu contraseña para salir del Modo Kiosco.</p>
            <input
              type="password"
              required
              value={unlockPass}
              onChange={(e) => setUnlockPass(e.target.value)}
              placeholder="Contraseña de tu cuenta"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:border-[#990000]"
            />
            {unlockErr && <p className="text-xs font-bold text-rose-600">{unlockErr}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setUnlockModal(false); setUnlockErr(""); }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={unlocking}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#990000] cursor-pointer"
              >
                {unlocking ? "Verificando..." : "Desbloquear"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL REGISTRO / EDICIÓN MANUAL */}
      {manualModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveManual} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-black text-slate-900">
              {manualForm.id ? "Editar Registro de Ponche" : "Nuevo Registro Manual"}
            </h3>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Maestro</label>
              <select
                disabled={Boolean(manualForm.id)}
                value={manualForm.profesor_id}
                onChange={(e) => {
                  const m = maestros.find((x) => x.id === e.target.value);
                  setManualForm({ ...manualForm, profesor_id: e.target.value, profesor_nombre: m?.nombre || "" });
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
              >
                {maestros.map((m) => (
                  <option key={m.id} value={m.id}>{m.nombre}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Fecha</label>
                <input
                  type="date"
                  required
                  value={manualForm.fecha}
                  onChange={(e) => setManualForm({ ...manualForm, fecha: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Estado</label>
                <select
                  value={manualForm.estado}
                  onChange={(e) => setManualForm({ ...manualForm, estado: e.target.value as EstadoPonche })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                >
                  <option value="A_TIEMPO">A tiempo</option>
                  <option value="TARDE">Tarde</option>
                  <option value="AUSENTE">Ausente</option>
                  <option value="SIN_SALIDA">Sin salida</option>
                </select>
              </div>
            </div>

            {manualForm.estado !== "AUSENTE" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Hora Entrada</label>
                    <input
                      type="time"
                      value={manualForm.hora_entrada}
                      onChange={(e) => setManualForm({ ...manualForm, hora_entrada: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Hora Salida</label>
                    <input
                      type="time"
                      value={manualForm.hora_salida}
                      onChange={(e) => setManualForm({ ...manualForm, hora_salida: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                    />
                  </div>
                </div>

                {manualForm.estado !== "SIN_SALIDA" && (() => {
                  const info = getScheduleInfo(
                    maestros,
                    manualForm.profesor_id,
                    manualForm.fecha,
                    manualForm.hora_entrada,
                    manualForm.hora_salida,
                    manualForm.tipo
                  );
                  return (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-600">
                        <span>
                          Horario sección:{" "}
                          <strong className="text-slate-900">
                            {info.horarioLabel ? `${info.horarioLabel} (${formatHoursHM(info.horarioHoras)})` : "Sin horario asignado"}
                          </strong>
                        </span>
                        {info.sobranteHoras >= 0.25 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                            +{formatHoursHM(info.sobranteHoras)} sobrante
                          </span>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Horas aprobadas para pago (ej. 3.5 = 3h 30m)
                        </label>
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          value={manualForm.horas_aprobadas}
                          onChange={(e) => setManualForm({ ...manualForm, horas_aprobadas: e.target.value })}
                          placeholder={`Automático por horario (${info.horarioHoras}h)`}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900"
                        />
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setManualForm({ ...manualForm, horas_aprobadas: String(info.horarioHoras) })}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          Solo horario ({formatHoursHM(info.horarioHoras)})
                        </button>
                        {info.sobranteHoras >= 0.5 && (
                          <button
                            type="button"
                            onClick={() =>
                              setManualForm({
                                ...manualForm,
                                horas_aprobadas: String(Math.round((info.horarioHoras + 1) * 100) / 100),
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 hover:bg-amber-100 text-[11px] font-bold text-amber-800 cursor-pointer"
                          >
                            +1h extra
                          </button>
                        )}
                        {info.sobranteHoras >= 1.5 && (
                          <button
                            type="button"
                            onClick={() =>
                              setManualForm({
                                ...manualForm,
                                horas_aprobadas: String(Math.round((info.horarioHoras + 2) * 100) / 100),
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 hover:bg-amber-100 text-[11px] font-bold text-amber-800 cursor-pointer"
                          >
                            +2h extra
                          </button>
                        )}
                        {info.sobranteHoras >= 0.25 && (
                          <button
                            type="button"
                            onClick={() =>
                              setManualForm({
                                ...manualForm,
                                horas_aprobadas: String(info.desdeInicioHastaSalidaHoras),
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-[11px] font-bold text-emerald-800 cursor-pointer"
                          >
                            Aprobar todo ({formatHoursHM(info.desdeInicioHastaSalidaHoras)})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Tipo</label>
                <select
                  value={manualForm.tipo}
                  onChange={(e) => setManualForm({ ...manualForm, tipo: e.target.value as TipoPonche })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                >
                  <option value="CLASE">Clase</option>
                  <option value="WORKSHOP">Workshop</option>
                  <option value="SUSTITUTO">Sustituto</option>
                  <option value="EXTRA">Extra</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Observaciones</label>
                <input
                  type="text"
                  value={manualForm.observaciones}
                  onChange={(e) => setManualForm({ ...manualForm, observaciones: e.target.value })}
                  placeholder="OK / Sustituto / Nota"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setManualModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingManual}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#990000] cursor-pointer"
              >
                {savingManual ? "Guardando..." : "Guardar"}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* ================= MODAL PRIVADO DE PIN (Tapa tarifas y otros maestros) ================= */}
      {privatePinModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePrivatePin}
            className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-5 shadow-2xl text-center"
          >
            <div>
              <span className="inline-block px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold uppercase tracking-wider">
                Modo Privado
              </span>
              <h3 className="text-xl font-black text-slate-900 mt-2">{privatePinModal.nombre}</h3>
              <p className="text-xs text-slate-500 mt-1">
                Código: <span className="font-mono font-bold text-slate-800">{privatePinModal.codigo}</span> · Digita tu PIN personal de 4 a 6 dígitos.
              </p>
            </div>

            <div className="space-y-3 text-left">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nuevo PIN (4 a 6 números)</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={privatePin}
                  onChange={(e) => setPrivatePin(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••"
                  required
                  className="w-full text-center text-2xl font-mono font-black tracking-[0.5em] py-3 px-4 rounded-2xl bg-slate-50 border border-slate-200 focus:outline-none focus:border-[#990000]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Confirmar PIN</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={privatePinConfirm}
                  onChange={(e) => setPrivatePinConfirm(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••"
                  required
                  className="w-full text-center text-2xl font-mono font-black tracking-[0.5em] py-3 px-4 rounded-2xl bg-slate-50 border border-slate-200 focus:outline-none focus:border-[#990000]"
                />
              </div>
            </div>

            {privatePinErr && (
              <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                {privatePinErr}
              </p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPrivatePinModal(null);
                  setPrivatePin("");
                  setPrivatePinConfirm("");
                  setPrivatePinErr("");
                }}
                className="flex-1 py-3 rounded-2xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingPrivatePin}
                className="flex-1 py-3 rounded-2xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingPrivatePin ? "Guardando..." : "Guardar PIN"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= MODAL QR DEL MAESTRO ================= */}
      {qrModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#990000]">Carnet QR de Ponche</p>
              <h3 className="text-lg font-black text-slate-900 mt-1">{qrModal.nombre}</h3>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col items-center gap-2">
              <img src={qrModal.dataUrl} alt={`QR ${qrModal.codigo}`} className="w-52 h-52 rounded-xl bg-white p-2 border border-slate-200" />
              <span className="font-mono font-black text-sm text-slate-900">{qrModal.codigo}</span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cerrar
              </button>
              <a
                href={qrModal.dataUrl}
                download={`QR-Ponche-${qrModal.codigo}.png`}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold"
              >
                Descargar PNG
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL PARA INDICAR CORREO REAL AL ENVIAR INVITACIÓN ================= */}
      {inviteEmailModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmInviteEmail}
            className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#990000]">
                Enviar Link y QR por Correo
              </p>
              <h3 className="text-lg font-black text-slate-900 mt-1">
                {inviteEmailModal.maestro.nombre}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Este usuario tiene un correo local (<span className="font-mono">{inviteEmailModal.maestro.email || "sin correo"}</span>). Indica su correo real para enviarle el enlace.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Correo electrónico real del maestro
              </label>
              <input
                type="email"
                autoFocus
                required
                value={inviteEmailModal.email}
                onChange={(e) =>
                  setInviteEmailModal({ ...inviteEmailModal, email: e.target.value, err: "" })
                }
                placeholder="ejemplo@gmail.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-bold text-slate-900 focus:outline-none focus:border-[#990000]"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={inviteEmailModal.guardar}
                onChange={(e) =>
                  setInviteEmailModal({ ...inviteEmailModal, guardar: e.target.checked })
                }
                className="rounded border-slate-300"
              />
              <span>Guardar este correo en el perfil del maestro para futuros envíos</span>
            </label>

            {inviteEmailModal.err && (
              <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                {inviteEmailModal.err}
              </p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setInviteEmailModal(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={sendingMailId === inviteEmailModal.maestro.id}
                className="flex-1 py-2.5 rounded-xl bg-[#990000] hover:bg-[#800000] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {sendingMailId === inviteEmailModal.maestro.id ? "Enviando..." : "Enviar Correo"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
