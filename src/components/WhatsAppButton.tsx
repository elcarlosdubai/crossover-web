"use client";
import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { pushDataLayerEvent } from '@/lib/analytics';
import { captureAndGetUtm, getWhatsAppMessageForUtm, UtmParams } from '@/lib/utm';

export default function WhatsAppButton() {
  const pathname = usePathname();
  const [utm, setUtm] = useState<UtmParams>({});

  useEffect(() => {
    setUtm(captureAndGetUtm());
  }, [pathname]);
  
  // Ocultar el botón en el panel de administrador y en la página tipo Linktree (asumiendo que es /links o similar)
  if (pathname.startsWith('/admin') || pathname.startsWith('/link')) return null;

  const whatsappNumber = "18099220880"; // Este es el que me diste
  const defaultMessage = "Hola, me gustaría recibir más información sobre Crossover.";
  const finalMessage = getWhatsAppMessageForUtm(utm, defaultMessage);
  const waLink = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(finalMessage)}`;

  return (
    <a
      href={waLink}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() =>
        pushDataLayerEvent("whatsapp_click", {
          click_location: "floating_button",
          button_label: "Botón flotante WhatsApp",
          page_path: pathname,
          lead_curso: utm.utm_content || "General",
          utm_source: utm.utm_source,
          utm_content: utm.utm_content,
        })
      }
      className="fixed bottom-6 right-6 z-50 bg-[#25D366] text-white w-14 h-14 rounded-full flex items-center justify-center shadow-[0_4px_14px_rgba(37,211,102,0.4)] hover:scale-110 hover:shadow-[0_6px_20px_rgba(37,211,102,0.6)] transition-all duration-300 group"
      aria-label="Contactar por WhatsApp"
    >
      <span className="absolute right-16 bg-white text-gray-800 text-sm font-bold py-2 px-4 rounded-xl shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
        ¡Escríbenos! 👋
      </span>
      <svg viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8">
        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.888-.788-1.489-1.761-1.663-2.06-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.82 9.82 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"/>
      </svg>
    </a>
  );
}
