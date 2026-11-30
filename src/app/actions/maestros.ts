"use server";

import { createClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { requireRole } from '@/utils/supabase/server';
import { crearUsuario } from '@/app/actions/usuarios';

const ROLES_MAESTROS = ['admin', 'director'];

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://dummy.supabase.co';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy';
const supabase = createClient(supabaseUrl, supabaseKey);

export async function getMaestros() {
  try {
    await requireRole(ROLES_MAESTROS);
    const { data: maestros, error } = await supabase
      .from('perfiles_usuarios')
      .select(`
        id,
        nombre,
        email,
        telefono,
        rol,
        activo,
        cursos:cursos(id, nombre, tipo, hora_inicio, hora_fin)
      `)
      .eq('rol', 'profesor')
      .order('nombre', { ascending: true });

    if (error) throw error;

    return (maestros || []).map(m => ({
      ...m,
      totalCursos: m.cursos?.length || 0,
      estudiantesACargo: (m.cursos?.length || 0) * 15
    }));
  } catch (err: any) {
    console.error("Error en getMaestros:", err);
    return [];
  }
}

export async function createMaestro(data: {
  nombre: string;
  username?: string;
  email: string;
  telefono: string;
  departamento?: string;
  especialidad?: string;
  tanda?: string;
  password?: string;
}) {
  try {
    await requireRole(ROLES_MAESTROS);
    const cleanEmail = data.email.trim().toLowerCase();
    const parts = data.nombre.trim().split(/\s+/);
    const nombres = parts[0] || data.nombre.trim();
    const apellidos = parts.slice(1).join(" ");

    const rawUsername =
      data.username && data.username.trim().length >= 3
        ? data.username
        : cleanEmail.includes("@")
        ? cleanEmail.split("@")[0]
        : `${nombres}${apellidos ? `.${apellidos.split(" ")[0]}` : ""}`;

    const res = await crearUsuario({
      nombres,
      apellidos,
      username: rawUsername,
      emailNotificaciones: cleanEmail,
      telefono: data.telefono,
      rol: "profesor",
      password: data.password,
      extraMetadata: {
        departamento: data.departamento || "Idiomas",
        especialidad: data.especialidad || "Inglés General",
        tanda: data.tanda || "Matutina",
      },
    });

    if (!res.success) {
      return { success: false, error: res.error };
    }

    revalidatePath('/admin/dashboard/maestros');
    revalidatePath('/admin/dashboard/cursos');
    return { success: true, username: res.username, inviteSent: res.inviteSent };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteMaestro(id: string) {
  try {
    await requireRole(ROLES_MAESTROS);
    await supabase.from('perfiles_usuarios').delete().eq('id', id);
    await supabase.auth.admin.deleteUser(id);
    revalidatePath('/admin/dashboard/maestros');
    revalidatePath('/admin/dashboard/cursos');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function toggleEstadoMaestro(id: string, activo: boolean) {
  try {
    await requireRole(ROLES_MAESTROS);
    const { error } = await supabase
      .from('perfiles_usuarios')
      .update({ activo })
      .eq('id', id);

    if (error) throw error;
    revalidatePath('/admin/dashboard/maestros');
    revalidatePath('/admin/dashboard/cursos');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
