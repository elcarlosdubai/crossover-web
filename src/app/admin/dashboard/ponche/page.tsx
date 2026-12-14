import React from "react";
import { getPoncheDashboardData } from "@/app/actions/ponche";
import PoncheClient from "./PoncheClient";

export const dynamic = "force-dynamic";

export default async function PonchePage() {
  const initialData = await getPoncheDashboardData();

  return (
    <PoncheClient
      initialMaestros={initialData.maestros || []}
      initialRegistros={initialData.registros || []}
      hoy={initialData.hoy}
      directorNombre={initialData.directorNombre || "Dirección Académica"}
    />
  );
}
