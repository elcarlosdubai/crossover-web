"use server";

import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import crypto from "crypto";
import {
  enviarEmailConfirmacion,
  generarHtmlBienvenidaUsuario,
  generarHtmlRecuperarPassword,
} from "@/lib/email";
import { checkAuth, requireRole } from "@/utils/supabase/server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://dummy.supabase.co";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "dummy";
const supabase = createClient(supabaseUrl, supabaseKey);

export type RolUsuario = "admin" | "director" | "recepcion" | "caja" | "profesor" | "editor";

export interface UsuarioPerfil {
  id: string;
  nombre: string;
  email: string; // Puede ser correo real o usuario@crossover.local
  email_notificaciones?: string | null;
  username?: string;
  telefono: string | null;
  rol: RolUsuario;
  activo: boolean;
  created_at: string;
  last_sign_in_at?: string | null;
}

/**
 * Obtener todos los perfiles de usuario
 */
export async function getUsuarios(): Promise<UsuarioPerfil[]> {
  try {
    await requireRole(["admin"]);
    const { data: perfiles, error } = await supabase
      .from("perfiles_usuarios")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Error al obtener perfiles:", error);
      return [];
    }

    try {
      const { data: authData } = await supabase.auth.admin.listUsers();
      const authUsersMap = new Map((authData?.users || []).map((u) => [u.id, u]));

      return (perfiles || []).map((p) => {
        const authUser = authUsersMap.get(p.id);
        const userMeta = authUser?.user_metadata || {};
        const extractedUsername = userMeta.username || (p.email.includes("@crossover") ? p.email.split("@")[0] : null);
        const emailNotif = userMeta.email_notificaciones || (p.email.includes("@") && !p.email.endsWith(".local") ? p.email : null);

        return {
          ...p,
          username: extractedUsername,
          email_notificaciones: emailNotif,
          last_sign_in_at: authUser?.last_sign_in_at || null,
        };
      });
    } catch {
      return perfiles || [];
    }
  } catch (err: any) {
    console.error("Error inesperado en getUsuarios:", err);
    return [];
  }
}

/**
 * Obtener la URL base dinámica (soporta localhost y producción)
 */
async function getSiteUrl(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  }
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    const proto = h.get("x-forwarded-proto") || (host?.includes("localhost") ? "http" : "https");
    if (host) return `${proto}://${host}`;
  } catch {
    // fallback silencioso
  }
  return "https://www.crossoverrd.com";
}

/**
 * Resolver identificador de login (username o correo electrónico real)
 * hacia el correo exacto registrado en Supabase Auth.
 */
export async function resolverEmailLogin(identificador: string): Promise<{ authEmail: string | null }> {
  try {
    const cleanId = identificador.trim().toLowerCase().replace(/^@/, "");
    if (!cleanId) return { authEmail: null };

    const { data: authData, error } = await supabase.auth.admin.listUsers();
    if (error || !authData?.users) {
      return {
        authEmail: cleanId.includes("@") ? cleanId : `${cleanId}@crossover.local`,
      };
    }

    const user = authData.users.find((u) => {
      const meta = u.user_metadata || {};
      const username = (meta.username || "").toLowerCase();
      const notifEmail = (meta.email_notificaciones || "").toLowerCase();
      const authEmail = (u.email || "").toLowerCase();

      return (
        username === cleanId ||
        notifEmail === cleanId ||
        authEmail === cleanId ||
        authEmail === `${cleanId}@crossover.local`
      );
    });

    if (user?.email) {
      return { authEmail: user.email };
    }

    // Respaldo: buscar en perfiles_usuarios por email real si existiera sin metadata
    const { data: perfil } = await supabase
      .from("perfiles_usuarios")
      .select("id")
      .eq("email", cleanId)
      .maybeSingle();

    if (perfil?.id) {
      const matched = authData.users.find((u) => u.id === perfil.id);
      if (matched?.email) return { authEmail: matched.email };
    }

    return {
      authEmail: cleanId.includes("@") ? cleanId : `${cleanId}@crossover.local`,
    };
  } catch (err) {
    console.error("Error en resolverEmailLogin:", err);
    return { authEmail: null };
  }
}

/**
 * Crear un nuevo usuario por NOMBRE DE USUARIO (Username), Nombre, Apellidos y Correo
 */
export async function crearUsuario(data: {
  nombres: string;
  apellidos: string;
  username: string;
  emailNotificaciones?: string;
  telefono?: string;
  rol: RolUsuario;
  password?: string;
  extraMetadata?: Record<string, any>;
}) {
  try {
    const actor = await requireRole(["admin", "director"]);
    if (actor.perfil.rol === "director" && data.rol !== "profesor") {
      return { success: false, error: "Como Director solo puedes crear cuentas para Maestros." };
    }

    const cleanNombres = data.nombres.trim();
    const cleanApellidos = (data.apellidos || "").trim();
    const nombreCompleto = `${cleanNombres} ${cleanApellidos}`.trim();
    const cleanEmailNotif = data.emailNotificaciones ? data.emailNotificaciones.trim().toLowerCase() : null;
    const rawPassword = (data.password || "").trim();

    // Limpiar username (solo letras, numeros, puntos y guiones bajos)
    const cleanUsername = data.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");

    if (!cleanUsername || cleanUsername.length < 3) {
      return { success: false, error: "El nombre de usuario debe tener al menos 3 caracteres (sin espacios ni caracteres especiales)." };
    }

    if (rawPassword && rawPassword.length < 6) {
      return { success: false, error: "Si asignas una contraseña manual debe tener al menos 6 caracteres." };
    }

    if (!rawPassword && !cleanEmailNotif) {
      return {
        success: false,
        error: "Si dejas la contraseña vacía debes indicar un correo electrónico real para enviarle el enlace de activación.",
      };
    }

    // Verificar si ese correo real ya pertenece a otro usuario
    if (cleanEmailNotif) {
      const { data: existingPerfil } = await supabase
        .from("perfiles_usuarios")
        .select("id")
        .eq("email", cleanEmailNotif)
        .maybeSingle();
      if (existingPerfil) {
        return { success: false, error: `El correo "${cleanEmailNotif}" ya está asociado a otra cuenta.` };
      }
    }

    // Correo sintético interno para Supabase Auth (garantiza login con username y email real)
    const internalEmail = `${cleanUsername}@crossover.local`;
    const isAutoInvite = !rawPassword;
    const finalPassword = isAutoInvite ? crypto.randomBytes(18).toString("hex") : rawPassword;
    const setupToken = isAutoInvite ? crypto.randomBytes(32).toString("hex") : null;
    const setupExpiresAt = isAutoInvite ? Date.now() + 24 * 60 * 60 * 1000 : null;

    // 1. Crear en Supabase Auth
    const { data: authUser, error: authErr } = await supabase.auth.admin.createUser({
      email: internalEmail,
      password: finalPassword,
      email_confirm: true,
      user_metadata: {
        nombre: nombreCompleto,
        nombres: cleanNombres,
        apellidos: cleanApellidos,
        username: cleanUsername,
        email_notificaciones: cleanEmailNotif,
        rol: data.rol,
        telefono: data.telefono || null,
        ...(data.extraMetadata || {}),
        ...(setupToken
          ? {
              reset_token: setupToken,
              reset_token_expires_at: setupExpiresAt,
            }
          : {}),
      },
    });

    if (authErr) {
      if (authErr.message.includes("already been registered") || authErr.message.includes("already exists")) {
        return { success: false, error: `El nombre de usuario "${cleanUsername}" ya está en uso. Por favor elige otro.` };
      }
      return { success: false, error: authErr.message };
    }

    const userId = authUser.user.id;

    // 2. Guardar en perfiles_usuarios
    const { error: profErr } = await supabase.from("perfiles_usuarios").upsert({
      id: userId,
      nombre: nombreCompleto,
      email: cleanEmailNotif || internalEmail,
      telefono: data.telefono?.trim() || null,
      rol: data.rol,
      activo: true,
      created_at: new Date().toISOString(),
    });

    if (profErr) {
      return { success: false, error: profErr.message };
    }

    // 3. Enviar correo corporativo de bienvenida / activación al instante
    let emailEnviado = false;
    if (cleanEmailNotif) {
      const siteUrl = await getSiteUrl();
      const setupUrl = setupToken ? `${siteUrl}/admin/recuperar?token=${setupToken}` : undefined;
      const bienvenidaHtml = generarHtmlBienvenidaUsuario({
        nombre: cleanNombres,
        username: cleanUsername,
        password: isAutoInvite ? undefined : finalPassword,
        rol: data.rol,
        setupUrl,
        siteUrl,
      });

      const asunto = isAutoInvite
        ? "Activa tu cuenta y crea tu contraseña — Crossover"
        : "¡Bienvenido al Sistema de Gestión Crossover! — Credenciales de Acceso";

      const emailRes = await enviarEmailConfirmacion({
        to: cleanEmailNotif,
        subject: asunto,
        nombre: cleanNombres,
        curso: "Acceso al Portal",
        horario: data.rol,
        customHtml: bienvenidaHtml,
      });

      emailEnviado = Boolean(emailRes.success);

      await supabase.from("registro_comunicaciones").insert([
        {
          canal: "email",
          tipo_evento: "seguimiento",
          destinatario_nombre: nombreCompleto,
          destinatario_contacto: cleanEmailNotif,
          asunto_o_titulo: asunto,
          contenido_preview: bienvenidaHtml,
          estado: emailEnviado ? "enviado" : "fallido",
          responsable: "Sistema de Usuarios",
          created_at: new Date().toISOString(),
        },
      ]);
    }

    revalidatePath("/admin/dashboard/usuarios");
    revalidatePath("/admin/dashboard/maestros");
    return {
      success: true,
      userId,
      username: cleanUsername,
      inviteSent: isAutoInvite && emailEnviado,
      passwordUtilizada: isAutoInvite ? undefined : finalPassword,
    };
  } catch (err: any) {
    return { success: false, error: err.message || "Error al crear el usuario." };
  }
}

/**
 * Solicitar Token de Recuperación de Contraseña y Encolar Correo
 */
export async function solicitarRecuperacionPassword(identificador: string) {
  try {
    const cleanId = identificador.trim().toLowerCase().replace(/^@/, "");
    if (!cleanId) return { success: false, error: "Ingresa tu usuario o correo electrónico." };

    // Buscar el usuario en Auth
    const { data: authData, error: authErr } = await supabase.auth.admin.listUsers();
    if (authErr) throw authErr;

    const user = (authData.users || []).find((u) => {
      const meta = u.user_metadata || {};
      const username = (meta.username || "").toLowerCase();
      const notifEmail = (meta.email_notificaciones || "").toLowerCase();
      const authEmail = (u.email || "").toLowerCase();

      return (
        username === cleanId ||
        notifEmail === cleanId ||
        authEmail === cleanId ||
        authEmail === `${cleanId}@crossover.local`
      );
    });

    // Medida de seguridad: Si no existe, no decimos "no existe", respondemos éxito neutro
    if (!user) {
      return { success: true };
    }

    const meta = user.user_metadata || {};
    const destinoEmail = meta.email_notificaciones || (user.email && !user.email.endsWith(".local") ? user.email : null);

    if (!destinoEmail) {
      return {
        success: false,
        error: "Esta cuenta no tiene un correo electrónico asignado. Contacta al Súper Administrador para que restablezca tu acceso.",
      };
    }

    // Generar Token criptográfico de 32 bytes (64 caracteres hex)
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = Date.now() + 60 * 60 * 1000; // 60 minutos de validez

    // Guardar el token en la metadata del usuario
    await supabase.auth.admin.updateUserById(user.id, {
      user_metadata: {
        ...meta,
        reset_token: token,
        reset_token_expires_at: expiresAt,
      },
    });

    const siteUrl = await getSiteUrl();
    const resetUrl = `${siteUrl}/admin/recuperar?token=${token}`;
    const displayUsername = meta.username || (user.email?.endsWith(".local") ? user.email.split("@")[0] : cleanId);
    const recoveryHtml = generarHtmlRecuperarPassword({
      nombre: meta.nombres || meta.nombre || "Usuario",
      username: displayUsername,
      resetUrl,
    });

    const asunto = "Instrucciones para Restablecer tu Contraseña — Crossover";
    const emailRes = await enviarEmailConfirmacion({
      to: destinoEmail,
      subject: asunto,
      nombre: meta.nombres || meta.nombre || "Usuario",
      curso: "Recuperación de Acceso",
      horario: "60 minutos",
      customHtml: recoveryHtml,
    });

    await supabase.from("registro_comunicaciones").insert([
      {
        canal: "email",
        tipo_evento: "seguimiento",
        destinatario_nombre: meta.nombre || "Usuario Crossover",
        destinatario_contacto: destinoEmail,
        asunto_o_titulo: asunto,
        contenido_preview: recoveryHtml,
        estado: emailRes.success ? "enviado" : "fallido",
        responsable: "Recuperación de Contraseña",
        created_at: new Date().toISOString(),
      },
    ]);

    if (!emailRes.success) {
      return {
        success: false,
        error: "No se pudo enviar el correo en este momento. Intenta de nuevo o contacta al administrador.",
      };
    }

    return { success: true };
  } catch (err: any) {
    console.error("Error en solicitarRecuperacionPassword:", err);
    return { success: false, error: err.message || "Error al procesar la solicitud." };
  }
}

/**
 * Validar Token y Restablecer Contraseña
 */
export async function restablecerPasswordConToken(token: string, nuevaPassword: string) {
  try {
    if (!token) return { success: false, error: "Token inválido o expirado." };
    if (!nuevaPassword || nuevaPassword.length < 6) {
      return { success: false, error: "La contraseña debe tener mínimo 6 caracteres." };
    }

    const { data: authData, error: authErr } = await supabase.auth.admin.listUsers();
    if (authErr) throw authErr;

    const user = (authData.users || []).find((u) => {
      const meta = u.user_metadata || {};
      return meta.reset_token === token;
    });

    if (!user) {
      return { success: false, error: "El enlace de recuperación es inválido o ya fue utilizado." };
    }

    const meta = user.user_metadata || {};
    const expiresAt = Number(meta.reset_token_expires_at || 0);

    if (Date.now() > expiresAt) {
      return { success: false, error: "El enlace de recuperación ha expirado (más de 60 minutos). Solicita uno nuevo." };
    }

    // Actualizar contraseña y destruir el token para que sea de un solo uso
    const { error: upErr } = await supabase.auth.admin.updateUserById(user.id, {
      password: nuevaPassword,
      user_metadata: {
        ...meta,
        reset_token: null,
        reset_token_expires_at: null,
      },
    });

    if (upErr) {
      return { success: false, error: upErr.message };
    }

    return { success: true };
  } catch (err: any) {
    console.error("Error en restablecerPasswordConToken:", err);
    return { success: false, error: err.message || "Error al restablecer la contraseña." };
  }
}

/**
 * Cambiar contraseña de cualquier usuario
 */
export async function cambiarPasswordUsuario(id: string, nuevaPassword: string) {
  try {
    await requireRole(["admin"]);
    if (!nuevaPassword || nuevaPassword.length < 6) {
      return { success: false, error: "La contraseña debe tener mínimo 6 caracteres." };
    }

    const { error } = await supabase.auth.admin.updateUserById(id, {
      password: nuevaPassword,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Actualizar datos básicos (Nombre, Rol, Teléfono)
 */
export async function actualizarUsuario(
  id: string,
  data: {
    nombre: string;
    rol: RolUsuario;
    telefono?: string;
  }
) {
  try {
    await requireRole(["admin"]);
    const { error } = await supabase
      .from("perfiles_usuarios")
      .update({
        nombre: data.nombre.trim(),
        rol: data.rol,
        telefono: data.telefono?.trim() || null,
      })
      .eq("id", id);

    if (error) {
      return { success: false, error: error.message };
    }

    await supabase.auth.admin.updateUserById(id, {
      user_metadata: {
        nombre: data.nombre.trim(),
        rol: data.rol,
        telefono: data.telefono?.trim() || null,
      },
    });

    revalidatePath("/admin/dashboard/usuarios");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Suspender o Reactivar un usuario
 */
export async function toggleEstadoUsuario(id: string, activo: boolean) {
  try {
    await requireRole(["admin"]);
    const { error } = await supabase
      .from("perfiles_usuarios")
      .update({ activo })
      .eq("id", id);

    if (error) throw error;

    if (!activo) {
      await supabase.auth.admin.updateUserById(id, { ban_duration: "876000h" });
    } else {
      await supabase.auth.admin.updateUserById(id, { ban_duration: "none" });
    }

    revalidatePath("/admin/dashboard/usuarios");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Eliminar un usuario permanentemente
 */
export async function eliminarUsuario(id: string) {
  try {
    await requireRole(["admin"]);
    await supabase.from("perfiles_usuarios").delete().eq("id", id);
    await supabase.auth.admin.deleteUser(id);
    revalidatePath("/admin/dashboard/usuarios");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Obtener perfil del usuario autenticado actual (para modal "Mi Perfil")
 */
export async function getMiPerfil(userId: string) {
  try {
    const user = await checkAuth();
    if (user.id !== userId) {
      return { success: false, error: "No autorizado para ver este perfil." };
    }
    const { data: perfil, error } = await supabase
      .from("perfiles_usuarios")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (error || !perfil) {
      return { success: false, error: "Perfil no encontrado" };
    }

    const { data: authData } = await supabase.auth.admin.getUserById(userId);
    const meta = authData?.user?.user_metadata || {};
    const username = meta.username || (perfil.email.includes("@crossover") ? perfil.email.split("@")[0] : null);
    const emailNotificaciones = meta.email_notificaciones || (perfil.email.includes("@") && !perfil.email.endsWith(".local") ? perfil.email : null);

    return {
      success: true,
      perfil: {
        ...perfil,
        username,
        email_notificaciones: emailNotificaciones,
        created_at: authData?.user?.created_at || perfil.created_at,
        last_sign_in_at: authData?.user?.last_sign_in_at || null,
      },
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Actualizar perfil propio (Nombre, Teléfono, Correo de Notificaciones)
 */
export async function actualizarMiPerfil(
  userId: string,
  data: {
    nombre: string;
    telefono?: string;
    emailNotificaciones?: string;
  }
) {
  try {
    const user = await checkAuth();
    if (user.id !== userId) {
      return { success: false, error: "No autorizado para modificar este perfil." };
    }
    const { error } = await supabase
      .from("perfiles_usuarios")
      .update({
        nombre: data.nombre.trim(),
        telefono: data.telefono?.trim() || null,
      })
      .eq("id", userId);

    if (error) throw error;

    const { data: authUser } = await supabase.auth.admin.getUserById(userId);
    const currentMeta = authUser?.user?.user_metadata || {};

    await supabase.auth.admin.updateUserById(userId, {
      user_metadata: {
        ...currentMeta,
        nombre: data.nombre.trim(),
        telefono: data.telefono?.trim() || null,
        email_notificaciones: data.emailNotificaciones?.trim().toLowerCase() || currentMeta.email_notificaciones,
      },
    });

    revalidatePath("/admin/dashboard");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Error al actualizar perfil." };
  }
}
