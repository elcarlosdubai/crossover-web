import React from "react";
import { getPoncheDashboardData } from "@/app/actions/ponche";
import KioscoClient from "./KioscoClient";

export const dynamic = "force-dynamic";

export default async function KioscoPonchePage() {
  const data = await getPoncheDashboardData();

  return (
    <KioscoClient
      maestros={data.maestros || []}
      hoy={data.hoy}
    />
  );
}
