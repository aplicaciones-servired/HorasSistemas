import { Request, Response } from 'express';
import { FechaCorte, RegistroAsistencia, Persona, Cargo } from '../models';
import { HorasExtrasService } from '../services/horasExtrasService';
import { sendExcelEmail, normalizeEmpresa, type EmpresaValida } from '../services/emailService';

const horasExtrasService = new HorasExtrasService();

export const listFechasCorte = async (req: Request, res: Response): Promise<void> => {
  const empresa = (req.query.empresa as string | undefined)?.trim();

  const where: any = {};
  if (empresa) where.empresa = empresa;

  const fechas = await FechaCorte.findAll({
    where,
    include: [
      {
        model: RegistroAsistencia,
        as: 'registros',
        attributes: ['id'],
        required: false
      }
    ],
    order: [['createdAt', 'DESC']]
  });

  res.json(fechas);
};

export const getFechaCorte = async (req: Request, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const fecha = await FechaCorte.findByPk(id, {
    include: [
      {
        model: RegistroAsistencia,
        as: 'registros',
        include: [
          { model: Persona, as: 'persona' },
          { model: Cargo, as: 'cargo' }
        ],
        order: [['fecha', 'ASC'], ['horaEntrada', 'ASC']]
      }
    ]
  });

  if (!fecha) {
    res.status(404).json({ message: 'Fecha de corte no encontrada' });
    return;
  }

  res.json(fecha);
};

export const createFechaCorte = async (req: Request, res: Response): Promise<void> => {
  const { fechaInicio, fechaFin, descripcion, empresa } = req.body as {
    fechaInicio?: string;
    fechaFin?: string;
    descripcion?: string;
    empresa?: string | null;
  };

  if (!fechaInicio || !fechaFin) {
    res.status(400).json({ message: 'fechaInicio y fechaFin son obligatorias' });
    return;
  }

  if (fechaFin < fechaInicio) {
    res.status(400).json({ message: 'La fecha fin no puede ser menor que la fecha inicio' });
    return;
  }

  const fecha = await FechaCorte.create({
    fechaInicio,
    fechaFin,
    descripcion: descripcion ?? null,
    empresa: empresa || null
  });

  res.status(201).json(fecha);
};

export const updateFechaCorte = async (req: Request, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const fecha = await FechaCorte.findByPk(id);

  if (!fecha) {
    res.status(404).json({ message: 'Fecha de corte no encontrada' });
    return;
  }

  if (fecha.completada) {
    res.status(400).json({ message: 'No se puede modificar una fecha de corte ya finalizada' });
    return;
  }

  const { fechaInicio, fechaFin, descripcion } = req.body as {
    fechaInicio?: string;
    fechaFin?: string;
    descripcion?: string;
  };

  const nuevaInicio = fechaInicio ?? fecha.fechaInicio;
  const nuevaFin = fechaFin ?? fecha.fechaFin;

  if (nuevaFin < nuevaInicio) {
    res.status(400).json({ message: 'La fecha fin no puede ser menor que la fecha inicio' });
    return;
  }

  if (fechaInicio !== undefined) fecha.fechaInicio = fechaInicio;
  if (fechaFin !== undefined) fecha.fechaFin = fechaFin;
  if (descripcion !== undefined) fecha.descripcion = descripcion;

  await fecha.save();
  res.json(fecha);
};

export const deleteFechaCorte = async (req: Request, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const fecha = await FechaCorte.findByPk(id);

  if (!fecha) {
    res.status(404).json({ message: 'Fecha de corte no encontrada' });
    return;
  }

  await RegistroAsistencia.destroy({ where: { fechaCorteId: fecha.id } });
  await fecha.destroy();
  res.status(204).send();
};

export const finalizarFechaCorte = async (req: Request, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const fecha = await FechaCorte.findByPk(id);

  if (!fecha) {
    res.status(404).json({ message: 'Fecha de corte no encontrada' });
    return;
  }

  const registros = await RegistroAsistencia.findAll({
    where: { fechaCorteId: fecha.id },
    include: [
      { model: Persona, as: 'persona' },
      { model: Cargo, as: 'cargo' }
    ]
  });

  if (registros.length === 0) {
    res.status(400).json({ message: 'No hay registros asociados a esta fecha de corte' });
    return;
  }

  const empresasEnRegistros = Array.from(
    new Set(
      registros
        .map((r: any) => normalizeEmpresa(r.persona?.empresa))
        .filter((emp): emp is EmpresaValida => Boolean(emp))
    )
  );

  const empresa: EmpresaValida | undefined =
    normalizeEmpresa(req.query.empresa as string | undefined) ??
    normalizeEmpresa(fecha.empresa) ??
    (empresasEnRegistros.length === 1 ? empresasEnRegistros[0] : undefined);

  if (!fecha.completada) {
    fecha.completada = true;
    await fecha.save();
  }

  const buffer = await horasExtrasService.generarExcel(registros, empresa);

  const empresaLabel = empresa ? `_${empresa}` : '';
  const filename = `Novedades_nomina_jamundi${empresaLabel}_${fecha.fechaInicio}_${fecha.fechaFin}.xlsx`;

  let emailSent = false;
  let emailError = '';

  if (empresa) {
    const registrosFiltrados = registros.filter((r: any) => normalizeEmpresa(r.persona?.empresa) === empresa);
    const fechas = registrosFiltrados.map((r: any) => new Date(`${r.fecha}T12:00:00`));
    let periodo = `${fecha.fechaInicio} al ${fecha.fechaFin}`;
    if (fechas.length > 0) {
      const minTs = fechas.reduce((min: number, d: Date) => Math.min(min, d.getTime()), Infinity);
      const maxTs = fechas.reduce((max: number, d: Date) => Math.max(max, d.getTime()), -Infinity);
      const fmt = (d: Date) => `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
      periodo = `${fmt(new Date(minTs))} al ${fmt(new Date(maxTs))}`;
    }

    try {
      await sendExcelEmail({
        empresa,
        filename,
        buffer: Buffer.from(buffer),
        periodo
      });
      emailSent = true;
    } catch (err) {
      console.error('Error enviando correo:', err);
      emailError = err instanceof Error ? err.message : 'Error desconocido al enviar el correo';
    }
  } else {
    emailError = 'La fecha de corte no tiene una empresa asignada (Servired o Multired)';
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Email-Sent', String(emailSent));
  res.setHeader('X-Email-Empresa', empresa ?? '');
  res.setHeader('X-Email-Error', emailError ? encodeURIComponent(emailError) : '');
  res.send(buffer);
};

export const listRegistrosByFechaCorte = async (req: Request, res: Response): Promise<void> => {
  const id = String(req.params.id);
  const empresa = (req.query.empresa as string | undefined)?.trim();
  const fecha = await FechaCorte.findByPk(id);

  if (!fecha) {
    res.status(404).json({ message: 'Fecha de corte no encontrada' });
    return;
  }

  const where: any = { fechaCorteId: fecha.id };

  if (empresa) {
    const personas = await Persona.findAll({ where: { empresa }, attributes: ['id'], raw: true });
    const personaIds = personas.map((p) => p.id);
    where.personaId = personaIds.length > 0 ? personaIds : [-1];
  }

  const registros = await RegistroAsistencia.findAll({
    where,
    include: [
      { model: Persona, as: 'persona' },
      { model: Cargo, as: 'cargo' }
    ],
    order: [['fecha', 'ASC'], ['horaEntrada', 'ASC']]
  });

  res.json(registros);
};
