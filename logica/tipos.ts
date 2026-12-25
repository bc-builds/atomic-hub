export type Plataforma = 'pc' | 'android';
export interface Estado { plataforma: Plataforma; version: string; abis: string[]; instaladas: Record<string, string>; /** la del Hub ya bajada, a falta de ponerla */ lista: string }
export interface Respuesta { codigo: number; texto: string; /** segundos desde 1970: cuándo deja GitHub volver a mirar */ hasta?: number }
export interface Bajable { url: string; sha256: string; bytes: number }
export interface Encargo extends Bajable { id: string; nombre: string; version: string; portatil: boolean }
export interface Avance { id: string; fase: 'bajar' | 'instalar' | 'confirmar'; hecho: number; total: number }
/** Lo que la interfaz le pide al aparato: [lo que se manda, lo que contesta] */
export interface Peticiones {
  estado: [undefined, Estado];
  leer: [{ de: 'api' | 'crudo'; ruta: string }, Respuesta];
  instalar: [Encargo, null];
  cancelar: [undefined, null];
  abrir: [{ id: string; nombre: string }, null];
  /** baja la versión nueva del Hub por detrás (solo en el ordenador) */
  preparar: [{ version: string } & Bajable, null];
  actualizar: [undefined, null];
}
