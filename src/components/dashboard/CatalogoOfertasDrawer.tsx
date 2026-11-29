"use client";

import React, { useEffect, useMemo, useState } from "react";

type AreaCatalogo = "TODOS" | "INSTITUTO" | "INFORMATICA" | "DEPORTES" | "COLEGIO" | "INFOTEP";

interface OfertaItem {
  id: string;
  area: Exclude<AreaCatalogo, "TODOS">;
  areaLabel: string;
  badgeClass: string;
  nombre: string;
  subtitulo: string;
  precioBadge: string;
  inscripcion: string;
  horarios: string[];
  fechas?: string;
  nota?: string;
}

export const OFERTAS_2027: OfertaItem[] = [
  {
    id: "ing-5-7",
    area: "INSTITUTO",
    areaLabel: "Instituto · Inglés",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    nombre: "Inglés Básico Niños (5 a 7 años)",
    subtitulo: "Duración: 9 meses (3 meses por nivel)",
    precioBadge: "RD$ 1,600 / mes",
    inscripcion: "Oferta RD$ 2,000 hasta 18 Dic 2026 (Regular RD$ 2,500 · incluye 1er mes)",
    horarios: ["Sábados: 8:30 AM - 12:00 PM"],
    fechas: "Límite: 6 Ene 2027 · Inicio: Jue 7 / Sáb 9 Ene · Inducción: Jue 14 / Sáb 16 Ene",
    nota: "Libro: RD$ 1,700 (solo Inglés). Inscripción no reembolsable.",
  },
  {
    id: "ing-7-12",
    area: "INSTITUTO",
    areaLabel: "Instituto · Inglés",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    nombre: "Inglés Básico Niños (7 a 12 años)",
    subtitulo: "Duración: 1 año y 6 meses (3 meses por nivel)",
    precioBadge: "RD$ 1,600 / mes",
    inscripcion: "Oferta RD$ 2,000 hasta 18 Dic 2026 (Regular RD$ 2,500 · incluye 1er mes)",
    horarios: [
      "Mar y Jue: 3:00 PM - 4:30 PM",
      "Mar y Jue: 4:30 PM - 6:00 PM",
      "Sábados: 8:30 AM - 12:00 PM",
      "Sábados: 1:00 PM - 4:00 PM",
    ],
    fechas: "Límite: 6 Ene 2027 · Inicio: Jue 7 / Sáb 9 Ene · Inducción: Jue 14 / Sáb 16 Ene",
    nota: "Libro: RD$ 1,700 (solo Inglés). Inscripción no reembolsable.",
  },
  {
    id: "ing-13-17",
    area: "INSTITUTO",
    areaLabel: "Instituto · Inglés",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    nombre: "Inglés Básico Adolescentes (13 a 17 años)",
    subtitulo: "Duración: 1 año (3 meses por nivel)",
    precioBadge: "RD$ 1,600 / mes",
    inscripcion: "Oferta RD$ 2,000 hasta 18 Dic 2026 (Regular RD$ 2,500 · incluye 1er mes)",
    horarios: [
      "Mar y Jue: 3:00 PM - 4:30 PM",
      "Mar y Jue: 4:30 PM - 6:00 PM",
      "Sábados: 8:30 AM - 12:00 PM",
      "Sábados: 1:00 PM - 4:00 PM",
      "Sábados: 4:00 PM - 7:00 PM",
    ],
    fechas: "Límite: 6 Ene 2027 · Inicio: Jue 7 / Sáb 9 Ene · Inducción: Jue 14 / Sáb 16 Ene",
    nota: "Libro: RD$ 1,700 (solo Inglés). Inscripción no reembolsable.",
  },
  {
    id: "ing-18",
    area: "INSTITUTO",
    areaLabel: "Instituto · Inglés",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    nombre: "Inglés Básico Adulto (18+ años)",
    subtitulo: "Duración: 1 año (3 meses por nivel)",
    precioBadge: "RD$ 1,600 / mes",
    inscripcion: "Oferta RD$ 2,000 hasta 18 Dic 2026 (Regular RD$ 2,500 · incluye 1er mes)",
    horarios: [
      "Mar y Jue: 6:30 PM - 8:00 PM",
      "Sábados: 1:00 PM - 4:00 PM",
      "Sábados: 4:00 PM - 7:00 PM",
    ],
    fechas: "Límite: 6 Ene 2027 · Inicio: Jue 7 / Sáb 9 Ene · Inducción: Jue 14 / Sáb 16 Ene",
    nota: "Libro: RD$ 1,700 (solo Inglés). Inscripción no reembolsable.",
  },
  {
    id: "info-basica",
    area: "INFORMATICA",
    areaLabel: "Informática",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
    nombre: "Informática Básica (Paquete de Oficina)",
    subtitulo: "Edad: 13 años en adelante · Duración: 3 meses",
    precioBadge: "RD$ 1,600 / mes",
    inscripcion: "Oferta RD$ 2,000 hasta 18 Dic 2026 (Regular RD$ 2,500 · incluye 1er mes)",
    horarios: [
      "Sábados: 8:30 AM - 12:00 PM",
      "Sábados: 1:00 PM - 4:00 PM",
    ],
    fechas: "Límite: 6 Ene 2027 · Inicio: Sáb 9 Ene · Inducción: Sáb 16 Ene",
    nota: "Inscripción no reembolsable bajo ninguna circunstancia.",
  },
  {
    id: "info-avanzada",
    area: "INFORMATICA",
    areaLabel: "Informática",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
    nombre: "Informática Avanzada (Word, Excel Avanzado y Redes)",
    subtitulo: "Edad: 13+ · Duración: 3 meses",
    precioBadge: "RD$ 1,600 / mes",
    inscripcion: "Oferta RD$ 2,000 hasta 18 Dic 2026 (Regular RD$ 2,500 · incluye 1er mes)",
    horarios: [
      "Sábados: 8:30 AM - 12:00 PM",
      "Sábados: 1:00 PM - 4:00 PM",
    ],
    fechas: "Límite: 6 Ene 2027 · Inicio: Sáb 9 Ene · Inducción: Sáb 16 Ene",
    nota: "Requisito: Haber aprobado Informática Básica. Inscripción no reembolsable.",
  },
  {
    id: "dep-karate",
    area: "DEPORTES",
    areaLabel: "Deportes",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    nombre: "Karate",
    subtitulo: "A partir de los 5 años",
    precioBadge: "RD$ 1,000 / mes",
    inscripcion: "Inscripción: RD$ 1,500 (Incluye 1er mes)",
    horarios: [
      "Martes: 2:00 PM - 4:00 PM",
      "Sábados: 9:00 AM - 12:00 PM",
      "Sábados: 4:00 PM - 6:00 PM",
    ],
    fechas: "Inicio: Martes 12 y Sábado 9 de Enero 2027",
    nota: "Uniforme disponible a la venta en el centro.",
  },
  {
    id: "dep-baloncesto",
    area: "DEPORTES",
    areaLabel: "Deportes",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    nombre: "Baloncesto (Basketball)",
    subtitulo: "A partir de los 5 años · Grupos 6-12 y 13-18 años",
    precioBadge: "RD$ 1,000 / mes",
    inscripcion: "Inscripción: RD$ 1,500 (Incluye 1er mes)",
    horarios: [
      "Jueves: 2:00 PM - 4:00 PM (6-12 años)",
      "Jueves: 4:00 PM - 6:00 PM (13-18 años)",
      "Sábados: 2:00 PM - 4:00 PM (6-12 años)",
      "Sábados: 4:00 PM - 6:00 PM (13-18 años)",
    ],
    fechas: "Inicio: Jueves 7 y Sábado 9 de Enero 2027",
    nota: "Uniforme disponible a la venta en el centro.",
  },
  {
    id: "dep-volleyball",
    area: "DEPORTES",
    areaLabel: "Deportes",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    nombre: "Volleyball",
    subtitulo: "A partir de los 5 años",
    precioBadge: "RD$ 1,000 / mes",
    inscripcion: "Inscripción: RD$ 1,500 (Incluye 1er mes)",
    horarios: [
      "Martes: 4:00 PM - 6:00 PM",
      "Sábados: 8:00 AM - 10:00 AM",
    ],
    fechas: "Inicio: Martes 12 y Sábado 9 de Enero 2027",
    nota: "Uniforme disponible a la venta en el centro.",
  },
  {
    id: "dep-futbol",
    area: "DEPORTES",
    areaLabel: "Deportes",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    nombre: "Fútbol",
    subtitulo: "A partir de los 5 años · Grupos 5-9 y 10-15 años",
    precioBadge: "RD$ 1,000 / mes",
    inscripcion: "Inscripción: RD$ 1,500 (Incluye 1er mes)",
    horarios: [
      "Miércoles: 2:00 PM - 5:00 PM (5 a 9 años)",
      "Viernes: 4:00 PM - 5:00 PM (10 a 15 años)",
    ],
    fechas: "Inicio: Miércoles 13 y Viernes 8 de Enero 2027",
    nota: "Uniforme disponible a la venta en el centro.",
  },
  {
    id: "col-admisiones",
    area: "COLEGIO",
    areaLabel: "Colegio Crossover",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    nombre: "Admisiones Escolares 2027-2028",
    subtitulo: "Inicial, Primaria y Secundaria",
    precioBadge: "Consultar Grado",
    inscripcion: "Inscripción Escolar: RD$ 4,000",
    horarios: [
      "Inicial y Primaria (Matutino): Mensualidad RD$ 7,900",
      "Secundaria Matutino: RD$ 7,900 · Vespertino: RD$ 5,000",
      "Semi-Internado: Mensualidad RD$ 14,500",
    ],
    fechas: "Admisiones 2027-2028 · Límite Agosto 2027 · Inicio Septiembre 2027",
    nota: "Requisitos: Acta de nacimiento, récord de notas, certificado médico y fotos.",
  },
  {
    id: "infotep-cursos",
    area: "INFOTEP",
    areaLabel: "INFOTEP Oficial",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    nombre: "Cursos Técnicos INFOTEP (Contabilidad, Farmacia, Caja Bancaria)",
    subtitulo: "100% Financiado / Becado · Mayores de 16 años",
    precioBadge: "GRATUITO",
    inscripcion: "Sin costo de inscripción ni mensualidad",
    horarios: [
      "Cupos y horarios sujetos a convocatoria activa INFOTEP",
    ],
    nota: "Requisitos: Copia de cédula y récord de notas o certificado de estudios.",
  },
];

interface CatalogoOfertasDrawerProps {
  open: boolean;
  onClose: () => void;
  onRegistrarProspecto: (cursoNombre: string) => void;
}

export default function CatalogoOfertasDrawer({
  open,
  onClose,
  onRegistrarProspecto,
}: CatalogoOfertasDrawerProps) {
  const [search, setSearch] = useState("");
  const [area, setArea] = useState<AreaCatalogo>("TODOS");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const filtrados = useMemo(() => {
    const q = search.trim().toLowerCase();
    return OFERTAS_2027.filter((item) => {
      if (area !== "TODOS" && item.area !== area) return false;
      if (!q) return true;
      const haystack = [
        item.nombre,
        item.subtitulo,
        item.areaLabel,
        item.inscripcion,
        item.fechas || "",
        item.nota || "",
        ...item.horarios,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [search, area]);

  const buildMensaje = (item: OfertaItem) => {
    const lines = [
      `¡Hola! 👋 Le saludamos de *Centro Educativo Crossover*.`,
      ``,
      `Aquí tiene la información de *${item.nombre}*:`,
      `📌 ${item.subtitulo}`,
      `💰 *Inversión:* ${item.inscripcion} | Mensualidad: ${item.precioBadge}`,
      `⏰ *Horarios:*`,
      ...item.horarios.map((h) => `  • ${h}`),
    ];
    if (item.fechas) lines.push(`📅 *Fechas:* ${item.fechas}`);
    if (item.nota) lines.push(`ℹ️ *Nota:* ${item.nota}`);
    lines.push(
      ``,
      `📍 Av. Las Palmas #58, Herrera, Santo Domingo Oeste.`,
      `🌐 Más info e inscripción: https://www.crossoverrd.com/link`
    );
    return lines.join("\n");
  };

  const handleCopiar = async (item: OfertaItem) => {
    try {
      await navigator.clipboard.writeText(buildMensaje(item));
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      alert("No se pudo copiar al portapapeles.");
    }
  };

  const handleWhatsApp = (item: OfertaItem) => {
    const tel = prompt(
      `Enviar ficha de "${item.nombre}" por WhatsApp.\nIngresa el teléfono del cliente/padre (ej: 8095551234):`,
      "809"
    );
    if (!tel) return;
    const digits = tel.replace(/\D/g, "");
    if (digits.length < 10) {
      alert("Ingresa un número válido de 10 dígitos.");
      return;
    }
    const phone = digits.length === 10 ? `1${digits}` : digits;
    window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(buildMensaje(item))}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
      />
      <aside className="relative w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col z-10">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <h3 className="text-base font-extrabold text-slate-900">
                Catálogo Oficial de Ofertas (2027)
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Horarios, tarifas y requisitos actualizados para responder en mostrador o WhatsApp.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-sm"
          >
            ✕
          </button>
        </div>

        {/* Buscador + Filtros */}
        <div className="p-4 border-b border-slate-100 space-y-2.5">
          <div className="relative">
            <span className="material-symbols-outlined text-[16px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2">
              search
            </span>
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar por curso, edad, horario o área (ej. Inglés, Karate, Sábado)..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#990000] focus:bg-white font-medium"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] font-bold">
            {(
              [
                { id: "TODOS", label: "Todos" },
                { id: "INSTITUTO", label: "Inglés" },
                { id: "INFORMATICA", label: "Informática" },
                { id: "DEPORTES", label: "Deportes" },
                { id: "COLEGIO", label: "Colegio 2027-28" },
                { id: "INFOTEP", label: "INFOTEP" },
              ] as { id: AreaCatalogo; label: string }[]
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setArea(btn.id)}
                className={`px-2.5 py-1 rounded-lg shrink-0 transition ${
                  area === btn.id
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {/* Lista de cursos */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/40">
          {filtrados.length === 0 ? (
            <div className="text-center py-12 text-xs text-slate-500">
              No se encontraron programas con "{search}".
            </div>
          ) : (
            filtrados.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-2xl border border-slate-200 bg-white shadow-2xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span
                      className={`border text-[9px] font-black uppercase px-2 py-0.5 rounded ${item.badgeClass}`}
                    >
                      {item.areaLabel}
                    </span>
                    <h4 className="text-sm font-black text-slate-900 mt-1">
                      {item.nombre}
                    </h4>
                    <p className="text-[11px] text-slate-500">{item.subtitulo}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-mono font-black text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md border border-emerald-200 inline-block">
                      {item.precioBadge}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] font-bold text-[#990000] bg-rose-50/60 border border-rose-100 rounded-lg px-2.5 py-1.5">
                  {item.inscripcion}
                </p>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs text-slate-700 space-y-1">
                  <p className="font-bold text-slate-900 text-[11px]">Horarios disponibles:</p>
                  <ul className="list-disc list-inside text-[11px] text-slate-600 space-y-0.5 pl-1">
                    {item.horarios.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                  {item.fechas && (
                    <p className="text-[11px] text-amber-800 font-semibold pt-1">
                      📅 {item.fechas}
                    </p>
                  )}
                  {item.nota && (
                    <p className="text-[10px] text-slate-500 pt-0.5">
                      * {item.nota}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleWhatsApp(item)}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-2 px-3 rounded-xl transition flex items-center justify-center gap-1.5"
                  >
                    <span>💬 Enviar por WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopiar(item)}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl transition"
                  >
                    {copiedId === item.id ? "✓ Copiado" : "📋 Copiar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRegistrarProspecto(item.nombre)}
                    className="px-3 py-2 bg-slate-900 hover:bg-black text-white font-bold text-xs rounded-xl transition"
                  >
                    + Prospecto
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
