"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  MaestroPoncheConfig,
  TipoPonche,
  registrarPoncheAction,
  validarSalidaKioscoAction,
} from "@/app/actions/ponche";

const ABC_ROWS = [
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-"],
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
  ["Z", "X", "C", "V", "B", "N", "M"],
];

export default function KioscoClient({
  maestros,
  hoy,
}: {
  maestros: MaestroPoncheConfig[];
  hoy: string;
}) {
  const [clockStr, setClockStr] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [keyboardMode, setKeyboardMode] = useState<"123" | "ABC">("123");
  const [showCode, setShowCode] = useState(false);
  const [poncheTipo, setPoncheTipo] = useState<TipoPonche>("CLASE");
  const [sustituidoId, setSustituidoId] = useState(maestros[0]?.id || "");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    title: string;
    detail: string;
  } | null>(null);

  const [unlockModal, setUnlockModal] = useState(false);
  const [unlockPass, setUnlockPass] = useState("");
  const [unlockErr, setUnlockErr] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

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
    const t = setInterval(updateClock, 1000);
    return () => clearInterval(t);
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const handlePonchar = async (codeOverride?: string) => {
    const code = (codeOverride ?? pinInput).trim();
    if (!code || submitting) return;
    setSubmitting(true);
    setFeedback(null);

    const res = await registrarPoncheAction({
      identificador: code,
      tipo: poncheTipo,
      sustituidoId: poncheTipo === "SUSTITUTO" ? sustituidoId : undefined,
    });

    setSubmitting(false);
    setPinInput("");

    if (res.success) {
      if (res.evento === "ENTRADA") {
        setFeedback({
          ok: true,
          title: `Entrada Registrada · ${res.maestro}`,
          detail: `${res.hora} · ${res.estado === "TARDE" ? `Tarde (${res.minutosTarde} min)` : "A tiempo"}${(res as any).seccion ? ` · ${(res as any).seccion}` : ""}`,
        });
      } else {
        setFeedback({
          ok: true,
          title: `Salida Registrada · ${res.maestro}`,
          detail: `${res.hora} · Total trabajado: ${res.horasTrabajadas} hrs`,
        });
      }
      setTimeout(() => setFeedback(null), 6000);
    } else {
      setFeedback({
        ok: false,
        title: "No se pudo registrar",
        detail: res.error || "PIN o código no reconocido.",
      });
    }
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
        const iv = setInterval(async () => {
          if (!videoRef.current || !streamRef.current) {
            clearInterval(iv);
            return;
          }
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes && codes.length > 0 && codes[0].rawValue) {
              clearInterval(iv);
              stopCamera();
              await handlePonchar(codes[0].rawValue);
            }
          } catch {
            // ignorar
          }
        }, 600);
      }
    } catch {
      alert("No se pudo acceder a la cámara. Usa el teclado con tu PIN o código.");
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlocking(true);
    setUnlockErr("");
    const res = await validarSalidaKioscoAction(unlockPass);
    setUnlocking(false);
    if (res.success) {
      stopCamera();
      window.location.href = "/admin/dashboard/ponche";
    } else {
      setUnlockErr(res.error || "Contraseña incorrecta.");
    }
  };

  const isPasswordMasked = keyboardMode === "123" && !showCode;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between">
      {/* Header Corporativo Crossover */}
      <header className="bg-[#990000] text-white px-4 sm:px-8 py-4 shadow-md flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-white text-[#990000] flex items-center justify-center font-black text-xl shadow-xs">
            C
          </div>
          <div>
            <p className="font-black text-sm sm:text-base tracking-tight">
              CROSSOVER · ESTACIÓN DE PONCHE
            </p>
            <p className="text-[11px] text-red-100 font-medium">{hoy}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setUnlockModal(true)}
          className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
        >
          <span className="material-symbols-outlined text-[16px]">lock_open</span>
          <span>Volver al Panel</span>
        </button>
      </header>

      {/* Tarjeta Central */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div
          className={`w-full bg-white rounded-3xl border border-slate-200 shadow-xl p-5 sm:p-8 space-y-5 text-center transition-all ${
            keyboardMode === "ABC" ? "max-w-xl" : "max-w-md"
          }`}
        >
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#990000]">
              Hora Oficial · República Dominicana
            </p>
            <p className="text-4xl sm:text-5xl font-mono font-black tracking-tight text-slate-900 mt-1">
              {clockStr || "--:--:--"}
            </p>
          </div>

          {/* Selector Tipo de Ponche */}
          <div className="flex flex-wrap justify-center gap-2 text-xs font-bold">
            {(["CLASE", "WORKSHOP", "SUSTITUTO"] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setPoncheTipo(tp)}
                className={`px-3.5 py-2 rounded-xl border cursor-pointer transition ${
                  poncheTipo === tp
                    ? "bg-[#990000] text-white border-[#990000] shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {tp === "CLASE" ? "Clase Regular" : tp === "WORKSHOP" ? "Workshop" : "Sustituto"}
              </button>
            ))}
          </div>

          {poncheTipo === "SUSTITUTO" && (
            <div className="text-left bg-red-50/70 border border-red-200 rounded-2xl p-3 space-y-1.5">
              <label className="block text-[11px] font-bold uppercase text-[#990000]">
                ¿A qué maestro titular cubres hoy?
              </label>
              <select
                value={sustituidoId}
                onChange={(e) => setSustituidoId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-red-200 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#990000]"
              >
                {maestros.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Input + Toggle Visibilidad */}
          <div className="relative">
            <input
              type={isPasswordMasked ? "password" : "text"}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handlePonchar();
              }}
              placeholder={keyboardMode === "123" ? "Digita tu PIN (ej: 4829)" : "Escribe tu código (ej: CK-01)"}
              className="w-full text-center text-2xl font-mono font-black tracking-widest py-4 pl-12 pr-12 rounded-2xl bg-slate-50 border-2 border-slate-200 text-slate-900 focus:outline-none focus:border-[#990000]"
            />
            <button
              type="button"
              onClick={() => setShowCode((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
              title={isPasswordMasked ? "Mostrar" : "Ocultar"}
            >
              <span className="material-symbols-outlined text-[20px]">
                {isPasswordMasked ? "visibility" : "visibility_off"}
              </span>
            </button>
          </div>

          {/* Toggle Teclado Numérico (PIN) vs Alfabético (Código) */}
          <div className="flex items-center justify-center gap-2 bg-slate-100 p-1 rounded-2xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setKeyboardMode("123")}
              className={`flex-1 py-2 rounded-xl cursor-pointer transition flex items-center justify-center gap-1.5 ${
                keyboardMode === "123"
                  ? "bg-white text-[#990000] shadow-xs font-black"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">dialpad</span>
              <span>Teclado Numérico (PIN)</span>
            </button>
            <button
              type="button"
              onClick={() => setKeyboardMode("ABC")}
              className={`flex-1 py-2 rounded-xl cursor-pointer transition flex items-center justify-center gap-1.5 ${
                keyboardMode === "ABC"
                  ? "bg-white text-[#990000] shadow-xs font-black"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">keyboard</span>
              <span>Teclado Alfabético (Código)</span>
            </button>
          </div>

          {/* Teclado en pantalla */}
          {keyboardMode === "123" ? (
            <div className="grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "Borrar", "0", "✓"].map((key) => (
                <button
                  key={key}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    if (key === "Borrar") setPinInput((p) => p.slice(0, -1));
                    else if (key === "✓") void handlePonchar();
                    else setPinInput((p) => p + key);
                  }}
                  className={`py-3.5 rounded-2xl font-black text-lg cursor-pointer transition active:scale-95 disabled:opacity-50 ${
                    key === "✓"
                      ? "bg-[#990000] hover:bg-[#800000] text-white shadow-sm"
                      : key === "Borrar"
                      ? "bg-slate-200 hover:bg-slate-300 text-slate-700 text-sm"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-900"
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {ABC_ROWS.map((row, idx) => (
                <div key={idx} className="flex justify-center gap-1 sm:gap-1.5">
                  {row.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setPinInput((p) => p + ch)}
                      className="flex-1 min-w-[28px] max-w-[44px] py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-900 font-mono font-black text-sm cursor-pointer transition"
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              ))}
              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPinInput("")}
                  className="py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Limpiar
                </button>
                <button
                  type="button"
                  onClick={() => setPinInput((p) => p.slice(0, -1))}
                  className="py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  ⌫ Borrar
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handlePonchar()}
                  className="py-2.5 rounded-xl bg-[#990000] hover:bg-[#800000] text-white font-black text-xs cursor-pointer disabled:opacity-50"
                >
                  ✓ Ponchar
                </button>
              </div>
            </div>
          )}

          {/* Cámara QR */}
          <div className="flex items-center justify-center pt-1">
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
              >
                <span className="material-symbols-outlined text-[18px] text-[#990000]">qr_code_scanner</span>
                <span>Escanear Carnet QR con Cámara</span>
              </button>
            ) : (
              <div className="space-y-2 w-full">
                <video
                  ref={videoRef}
                  className="w-full h-48 rounded-2xl object-cover bg-slate-900 border-2 border-[#990000]"
                  muted
                  playsInline
                />
                <button
                  type="button"
                  onClick={stopCamera}
                  className="text-xs text-[#990000] font-bold cursor-pointer hover:underline"
                >
                  Cerrar Cámara
                </button>
              </div>
            )}
          </div>

          {feedback && (
            <div
              className={`p-4 rounded-2xl border text-sm font-bold ${
                feedback.ok
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-rose-50 border-rose-200 text-[#990000]"
              }`}
            >
              <p className="font-black text-base">{feedback.title}</p>
              <p className="text-xs mt-1">{feedback.detail}</p>
            </div>
          )}
        </div>
      </main>

      <footer className="py-3 text-center text-[11px] text-slate-500 border-t border-slate-200 bg-white">
        Crossover Centro Educativo · Trasciende con los mejores
      </footer>

      {unlockModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleUnlock} className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 text-slate-900 shadow-2xl">
            <h3 className="text-base font-black">Desbloquear Panel</h3>
            <p className="text-xs text-slate-500">
              Ingresa tu contraseña para volver al panel administrativo.
            </p>
            <input
              type="password"
              required
              autoFocus
              value={unlockPass}
              onChange={(e) => setUnlockPass(e.target.value)}
              placeholder="Contraseña de tu cuenta"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:border-[#990000]"
            />
            {unlockErr && <p className="text-xs font-bold text-[#990000]">{unlockErr}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setUnlockModal(false);
                  setUnlockErr("");
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={unlocking}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#990000] hover:bg-[#800000] cursor-pointer"
              >
                {unlocking ? "Verificando..." : "Entrar"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
