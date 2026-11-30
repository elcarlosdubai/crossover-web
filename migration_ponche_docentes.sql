-- Tabla de Ponche y Control de Horas Trabajadas de Maestros
CREATE TABLE IF NOT EXISTS public.ponches_docentes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  profesor_id UUID NOT NULL REFERENCES public.perfiles_usuarios(id) ON DELETE CASCADE,
  profesor_nombre TEXT NOT NULL,
  fecha DATE NOT NULL,
  hora_entrada VARCHAR(10),
  hora_salida VARCHAR(10),
  horas_trabajadas NUMERIC(6,2) DEFAULT 0,
  tipo VARCHAR(20) NOT NULL DEFAULT 'CLASE' CHECK (tipo IN ('CLASE', 'WORKSHOP', 'SUSTITUTO', 'EXTRA')),
  estado VARCHAR(20) NOT NULL DEFAULT 'A_TIEMPO' CHECK (estado IN ('A_TIEMPO', 'TARDE', 'AUSENTE', 'SIN_SALIDA')),
  minutos_tarde INTEGER DEFAULT 0,
  nivel_materia TEXT,
  observaciones TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ponches_docentes_fecha ON public.ponches_docentes(fecha DESC);
CREATE INDEX IF NOT EXISTS idx_ponches_docentes_profesor ON public.ponches_docentes(profesor_id, fecha DESC);
