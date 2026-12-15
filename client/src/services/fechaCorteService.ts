import { api } from './api';
import type { FechaCorte, RegistroAsistencia } from '../types/domain';

export interface FechaCortePayload {
  fechaInicio: string;
  fechaFin: string;
  descripcion?: string;
  empresa?: string | null;
}

export interface FinalizarFechaCorteResult {
  blob: Blob;
  emailSent: boolean;
  emailEmpresa?: string;
  emailError?: string;
}

function decodeHeaderValue(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export const fechaCorteService = {
  async list(empresa?: string): Promise<FechaCorte[]> {
    const params: Record<string, string> = {};
    if (empresa) params.empresa = empresa;
    const response = await api.get<FechaCorte[]>('/fechas-corte', { params });
    return response.data;
  },

  async create(payload: FechaCortePayload): Promise<FechaCorte> {
    const response = await api.post<FechaCorte>('/fechas-corte', payload);
    return response.data;
  },

  async update(id: number, payload: FechaCortePayload): Promise<FechaCorte> {
    const response = await api.put<FechaCorte>(`/fechas-corte/${id}`, payload);
    return response.data;
  },

  async remove(id: number): Promise<void> {
    await api.delete(`/fechas-corte/${id}`);
  },

  async finalizar(id: number, empresa?: string): Promise<FinalizarFechaCorteResult> {
    const params: Record<string, string> = {};
    if (empresa) params.empresa = empresa;
    const response = await api.post(`/fechas-corte/${id}/finalizar`, null, {
      responseType: 'blob',
      timeout: 30000,
      params
    });
    const emailSentHeader = String(response.headers['x-email-sent'] ?? '').toLowerCase();
    const emailEmpresaHeader = String(response.headers['x-email-empresa'] ?? '').trim();
    const emailError = decodeHeaderValue(response.headers['x-email-error']);

    return {
      blob: response.data,
      emailSent: emailSentHeader === 'true',
      emailEmpresa: emailEmpresaHeader || undefined,
      emailError
    };
  },

  async listRegistros(id: number, empresa?: string): Promise<RegistroAsistencia[]> {
    const params: Record<string, string> = {};
    if (empresa) params.empresa = empresa;
    const response = await api.get<RegistroAsistencia[]>(`/fechas-corte/${id}/registros`, { params });
    return response.data;
  }
};
