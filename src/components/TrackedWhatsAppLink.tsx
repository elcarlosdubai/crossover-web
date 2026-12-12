"use client";

import React from "react";
import { pushDataLayerEvent } from "@/lib/analytics";

interface TrackedWhatsAppLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  clickLocation: string;
  buttonLabel: string;
  leadCurso?: string;
}

export default function TrackedWhatsAppLink({
  clickLocation,
  buttonLabel,
  leadCurso,
  onClick,
  children,
  ...rest
}: TrackedWhatsAppLinkProps) {
  return (
    <a
      {...rest}
      onClick={(e) => {
        pushDataLayerEvent("whatsapp_click", {
          click_location: clickLocation,
          button_label: buttonLabel,
          lead_curso: leadCurso || "General",
        });
        onClick?.(e);
      }}
    >
      {children}
    </a>
  );
}
