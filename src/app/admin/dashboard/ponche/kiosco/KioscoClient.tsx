"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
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
  const [clockTime, setClockTime] = useState("");
  const [clockPeriod, setClockPeriod] = useState("");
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
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Santo_Domingo",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      }).formatToParts(new Date());

      const h = parts.find((p) => p.type === "hour")?.value || "12";
      const m = parts.find((p) => p.type === "minute")?.value || "00";
      const s = parts.find((p) => p.type === "second")?.value || "00";
      const dayPeriod = parts.find((p) => p.type === "dayPeriod")?.value || "";
      setClockTime(`${h}:${m}:${s}`);
      setClockPeriod(dayPeriod.toUpperCase());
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
          title: `${res.maestro} · Entrada`,
          detail: `${res.hora} · ${res.estado === "TARDE" ? `Tarde (${res.minutosTarde} min)` : "A tiempo"}${(res as any).seccion ? ` · ${(res as any).seccion}` : ""}`,
        });
      } else {
        setFeedback({
          ok: true,
          title: `${res.maestro} · Salida`,
          detail: `${res.hora} · ${res.horasTrabajadas} hrs`,
        });
      }
      setTimeout(() => setFeedback(null), 6000);
    } else {
      setFeedback({
        ok: false,
        title: "No reconocido",
        detail: res.error || "Verifica tu PIN o código.",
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
      alert("No se pudo acceder a la cámara.");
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
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex flex-col">
      {/* Barra superior limpia */}
      <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <Image src="/rojo.png" alt="Crossover" width={96} height={32} className="object-contain" priority />
          <span className="hidden sm:inline-block h-4 w-px bg-slate-200" />
          <span className="hidden sm:inline-block text-xs font-semibold text-slate-500">{hoy}</span>
        </div>

        <button
          type="button"
          onClick={() => setUnlockModal(true)}
          className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
        >
          <span className="material-symbols-outlined text-[16px]">lock</span>
          <span>Panel</span>
        </button>
      </header>

      {/* Contenedor central responsive */}
      <main className="flex-1 flex items-center justify-center p-3 sm:p-6">
        <div
          className={`w-full bg-white rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-7 space-y-4 sm:space-y-5 transition-all ${
            keyboardMode === "ABC" ? "max-w-lg" : "max-w-sm"
          }`}
        >
          {/* Reloj centrado y siempre en una línea */}
          <div className="text-center pt-1">
            <div className="inline-flex items-baseline justify-center gap-1.5 whitespace-nowrap">
              <span className="text-[clamp(1.85rem,7vw,2.75rem)] font-mono font-black tracking-tight tabular-nums leading-none text-slate-900">
                {clockTime || "--:--:--"}
              </span>
              {clockPeriod && (
                <span className="text-xs sm:text-sm font-black text-[#990000] tracking-wider">
                  {clockPeriod}
                </span>
              )}
            </div>
            <p className="sm:hidden text-[11px] font-medium text-slate-400 mt-1">{hoy}</p>
          </div>

          {/* Modalidad */}
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-2xl text-xs font-bold">
            {(["CLASE", "WORKSHOP", "SUSTITUTO"] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setPoncheTipo(tp)}
                className={`py-2 rounded-xl cursor-pointer transition truncate px-1 ${
                  poncheTipo === tp
                    ? "bg-[#990000] text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tp === "CLASE" ? "Clase" : tp === "WORKSHOP" ? "Workshop" : "Sustituto"}
              </button>
            ))}
          </div>

          {poncheTipo === "SUSTITUTO" && (
            <select
              value={sustituidoId}
              onChange={(e) => setSustituidoId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:border-[#990000]"
            >
              {maestros.map((m) => (
                <option key={m.id} value={m.id}>
                  Supliendo a: {m.nombre}
                </option>
              ))}
            </select>
          )}

          {/* Input + Botón cambiar teclado (solo ícono) + Botón ojo */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setKeyboardMode((m) => (m === "123" ? "ABC" : "123"))}
              className="h-12 w-12 shrink-0 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer transition"
              title={keyboardMode === "123" ? "Teclado alfabético" : "Teclado numérico"}
            >
              <span className="material-symbols-outlined text-[20px]">
                {keyboardMode === "123" ? "keyboard" : "dialpad"}
              </span>
            </button>

            <div className="relative flex-1 min-w-0">
              <input
                type="text"
                name="kiosco_pin_entry_field"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                inputMode={keyboardMode === "123" ? "numeric" : "text"}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handlePonchar();
                }}
                placeholder={keyboardMode === "123" ? "PIN" : "Código"}
                style={isPasswordMasked ? ({ WebkitTextSecurity: "disc" } as React.CSSProperties) : undefined}
                className="w-full h-12 text-center text-xl font-mono font-black tracking-widest pl-3 pr-10 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-[#990000]"
              />
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                tabIndex={-1}
              >
                <span className="material-symbols-outlined text-[18px]">
                  {isPasswordMasked ? "visibility" : "visibility_off"}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => (cameraActive ? stopCamera() : void startCamera())}
              className={`h-12 w-12 shrink-0 rounded-2xl border flex items-center justify-center cursor-pointer transition ${
                cameraActive
                  ? "bg-[#990000] border-[#990000] text-white"
                  : "border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
              }`}
              title="QR"
            >
              <span className="material-symbols-outlined text-[20px]">qr_code_scanner</span>
            </button>
          </div>

          {/* Cámara QR cuando esté activa */}
          {cameraActive && (
            <video
              ref={videoRef}
              className="w-full h-44 rounded-2xl object-cover bg-slate-900 border border-slate-200"
              muted
              playsInline
            />
          )}

          {/* Teclado en pantalla */}
          {keyboardMode === "123" ? (
            <div className="grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "✓"].map((key) => (
                <button
                  key={key}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    if (key === "⌫") setPinInput((p) => p.slice(0, -1));
                    else if (key === "✓") void handlePonchar();
                    else setPinInput((p) => p + key);
                  }}
                  className={`h-12 sm:h-13 rounded-2xl font-black text-lg cursor-pointer transition active:scale-95 disabled:opacity-50 ${
                    key === "✓"
                      ? "bg-[#990000] hover:bg-[#800000] text-white shadow-xs"
                      : key === "⌫"
                      ? "bg-slate-100 hover:bg-slate-200 text-slate-600"
                      : "bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-900"
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5">
              {ABC_ROWS.map((row, idx) => (
                <div key={idx} className="flex justify-center gap-1">
                  {row.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setPinInput((p) => p + ch)}
                      className="flex-1 min-w-0 h-10 sm:h-11 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 active:scale-95 text-slate-900 font-mono font-bold text-xs sm:text-sm cursor-pointer transition"
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              ))}
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setPinInput("")}
                  className="h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Limpiar
                </button>
                <button
                  type="button"
                  onClick={() => setPinInput((p) => p.slice(0, -1))}
                  className="h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm cursor-pointer"
                >
                  ⌫
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handlePonchar()}
                  className="h-10 rounded-xl bg-[#990000] hover:bg-[#800000] text-white font-black text-sm cursor-pointer disabled:opacity-50"
                >
                  ✓
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <div
              className={`p-3.5 rounded-2xl border text-center ${
                feedback.ok
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-rose-50 border-rose-200 text-[#990000]"
              }`}
            >
              <p className="font-black text-sm">{feedback.title}</p>
              <p className="text-xs mt-0.5 font-medium">{feedback.detail}</p>
            </div>
          )}
        </div>
      </main>

      {unlockModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleUnlock} className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 text-slate-900 shadow-2xl">
            <h3 className="text-base font-black">Volver al Panel</h3>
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
                {unlocking ? "..." : "Entrar"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
