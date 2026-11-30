"use client";

import { useState } from "react";
import { configurarPinPorTokenAction } from "@/app/actions/ponche";

interface ConfigurarPinClientProps {
  token: string;
  nombre: string;
  codigoPonche: string;
  qrDataUrl: string;
  yaTienePin: boolean;
}

export default function ConfigurarPinClient({
  token,
  nombre,
  codigoPonche,
  qrDataUrl,
  yaTienePin,
}: ConfigurarPinClientProps) {
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const clean = pin.trim();
    if (!/^\d{4,6}$/.test(clean)) {
      setError("El PIN debe tener entre 4 y 6 dígitos numéricos (ej: 4829).");
      return;
    }
    if (clean !== confirmPin.trim()) {
      setError("Los PINs no coinciden. Escríbelos de nuevo.");
      return;
    }

    setSaving(true);
    const res = await configurarPinPorTokenAction({ token, pin: clean });
    setSaving(false);

    if (res.success) {
      setSaved(true);
    } else {
      setError(res.error || "No se pudo guardar el PIN.");
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-lg overflow-hidden">
        <div className="bg-[#990000] text-white px-6 py-5 text-center">
          <p className="text-[11px] font-bold uppercase tracking-widest opacity-85">
            Crossover Centro Educativo
          </p>
          <h1 className="text-xl font-black mt-1">Credencial de Ponche Docente</h1>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-1">
            <p className="text-xs font-bold uppercase text-slate-400">Docente</p>
            <p className="text-lg font-black text-slate-900">{nombre}</p>
            <span className="inline-block px-3 py-1 rounded-full bg-slate-100 text-slate-800 font-mono text-xs font-black">
              Código: {codigoPonche}
            </span>
          </div>

          {!saved ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-600 leading-relaxed">
                {yaTienePin
                  ? "Puedes definir un nuevo PIN personal de 4 a 6 dígitos. Nadie más podrá verlo."
                  : "Crea tu PIN personal de 4 a 6 dígitos para ponchar en el Kiosco. Nadie más podrá verlo."}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nuevo PIN (4 a 6 números)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••"
                  required
                  className="w-full text-center text-2xl font-mono font-black tracking-[0.5em] py-3 px-4 rounded-2xl bg-slate-50 border border-slate-200 focus:outline-none focus:border-[#990000]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Confirmar PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••"
                  required
                  className="w-full text-center text-2xl font-mono font-black tracking-[0.5em] py-3 px-4 rounded-2xl bg-slate-50 border border-slate-200 focus:outline-none focus:border-[#990000]"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 text-center">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3.5 rounded-2xl bg-[#990000] hover:bg-[#800000] text-white font-bold text-sm shadow-sm cursor-pointer disabled:opacity-50 transition"
              >
                {saving ? "Guardando..." : "Guardar mi PIN y Ver mi QR"}
              </button>
            </form>
          ) : (
            <div className="space-y-5 text-center">
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                ¡PIN guardado con éxito! Ya puedes ponchar en el Kiosco usando tu PIN o este código QR.
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 flex flex-col items-center gap-3">
                <img
                  src={qrDataUrl}
                  alt={`QR de ponche ${codigoPonche}`}
                  className="w-52 h-52 rounded-xl border border-slate-200 bg-white p-2"
                />
                <p className="text-xs font-mono font-black text-slate-700">{codigoPonche}</p>
              </div>

              <a
                href={qrDataUrl}
                download={`QR-Ponche-${codigoPonche}.png`}
                className="block w-full py-3 rounded-2xl bg-slate-900 hover:bg-black text-white font-bold text-sm transition"
              >
                Descargar mi QR (PNG)
              </a>

              <button
                type="button"
                onClick={() => {
                  setSaved(false);
                  setPin("");
                  setConfirmPin("");
                }}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Cambiar PIN nuevamente
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
