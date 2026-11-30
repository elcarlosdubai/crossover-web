"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  MaestroPoncheConfig,
  TipoPonche,
  registrarPoncheAction,
  validarSalidaKioscoAction,
} from "@/app/actions/ponche";

export default function KioscoClient({
  maestros,
  hoy,
}: {
  maestros: MaestroPoncheConfig[];
  hoy: string;
}) {
  const [clockStr, setClockStr] = useState("");
  const [pinInput, setPinInput] = useState("");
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

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between p-4 sm:p-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#990000] flex items-center justify-center font-black text-lg">
            C
          </div>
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
          <span>Volver al Panel</span>
        </button>
      </div>

      {/* Centro */}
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

        {poncheTipo === "SUSTITUTO" && (
          <div className="text-left bg-white/10 border border-white/15 rounded-2xl p-3 space-y-1.5">
            <label className="block text-[11px] font-bold uppercase text-amber-300">
              ¿A qué maestro titular cubres hoy?
            </label>
            <select
              value={sustituidoId}
              onChange={(e) => setSustituidoId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/20 text-xs font-bold text-white focus:outline-none"
            >
              {maestros.map((m) => (
                <option key={m.id} value={m.id}>{m.nombre}</option>
              ))}
            </select>
          </div>
        )}

        <input
          type="password"
          value={pinInput}
          onChange={(e) => setPinInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void handlePonchar(); }}
          placeholder="PIN o Código (CK-01)"
          className="w-full text-center text-2xl font-mono font-black tracking-widest py-4 px-4 rounded-2xl bg-white/10 border border-white/20 text-white focus:outline-none focus:border-white"
        />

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
        Estación Kiosco Independiente · Crossover Centro Educativo
      </p>

      {unlockModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleUnlock} className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 text-slate-900">
            <h3 className="text-base font-black">Desbloquear Panel</h3>
            <p className="text-xs text-slate-500">Ingresa tu contraseña para volver al panel administrativo.</p>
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
                {unlocking ? "Verificando..." : "Entrar"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
