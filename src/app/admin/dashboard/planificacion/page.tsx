import React from "react";
import { getPlanificacionDashboardData } from "@/app/actions/planificacion";
import PlanificacionClient from "./PlanificacionClient";

export const dynamic = "force-dynamic";

export default async function PlanificacionPage() {
  const initialData = await getPlanificacionDashboardData();

  return (
    <PlanificacionClient
      initialCursos={initialData.cursos || []}
      initialPlanificaciones={initialData.planificaciones || []}
      initialCierres={initialData.cierres || []}
      isDirector={Boolean(initialData.isDirector)}
      hoy={initialData.hoy}
      perfilNombre={initialData.perfil?.nombre || ""}
    />
  );
}
