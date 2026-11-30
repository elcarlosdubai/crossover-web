import { createClient } from "@supabase/supabase-js";
import QRCode from "qrcode";
import { verificarTokenConfigPin } from "@/lib/poncheToken";
import ConfigurarPinClient from "./ConfigurarPinClient";

export const dynamic = "force-dynamic";

export default async function ConfigurarPinPage({
  searchParams,
}: {
  searchParams: { token?: string };
}) {
  const token = searchParams?.token || "";
  const check = verificarTokenConfigPin(token);

  if (!check.valid || !check.profesorId) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-[#990000] flex items-center justify-center mx-auto font-black text-xl">
            !
          </div>
          <h1 className="text-xl font-black text-slate-900">Enlace inválido o expirado</h1>
          <p className="text-sm text-slate-600">
            {check.error || "Este enlace no es válido. Solicita uno nuevo a Dirección."}
          </p>
        </div>
      </div>
    );
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://dummy.supabase.co",
    process.env.SUPABASE_SERVICE_ROLE_KEY || "dummy"
  );

  const { data: userRes } = await supabase.auth.admin.getUserById(check.profesorId);
  if (!userRes?.user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4 shadow-sm">
          <h1 className="text-xl font-black text-slate-900">Docente no encontrado</h1>
          <p className="text-sm text-slate-600">Contacta con Dirección para verificar tu usuario.</p>
        </div>
      </div>
    );
  }

  const nombre =
    userRes.user.user_metadata?.nombre_completo ||
    userRes.user.user_metadata?.full_name ||
    userRes.user.email?.split("@")[0] ||
    "Docente";
  const codigoPonche =
    userRes.user.user_metadata?.codigo_ponche ||
    `CK-${check.profesorId.slice(0, 4).toUpperCase()}`;

  const qrDataUrl = await QRCode.toDataURL(codigoPonche, {
    width: 340,
    margin: 2,
    color: { dark: "#0f172a", light: "#ffffff" },
  });

  return (
    <ConfigurarPinClient
      token={token}
      nombre={nombre}
      codigoPonche={codigoPonche}
      qrDataUrl={qrDataUrl}
      yaTienePin={Boolean(userRes.user.user_metadata?.pin_ponche)}
    />
  );
}
