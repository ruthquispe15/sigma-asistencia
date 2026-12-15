'use client';

import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import * as XLSX from 'xlsx';
import { Download, Radio, ShieldCheck, MapPin, Image as ImageIcon } from 'lucide-react';

export default function PanelGerencia() {
  const [autenticado, setAutenticado] = useState(false);
  const [pin, setPin] = useState('');

  const [fechaFiltro, setFechaFiltro] = useState(
    new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
  );
  const [modalidadHoy, setModalidadHoy] = useState<'PRESENCIAL' | 'REMOTO'>('PRESENCIAL');
  const [codigoPizarra, setCodigoPizarra] = useState('');
  const [responsable, setResponsable] = useState('Subgerencia');

  const [resumen, setResumen] = useState<any[]>([]);
  const [entregablesDia, setEntregablesDia] = useState<any[]>([]);
  const [pingCreado, setPingCreado] = useState<any>(null);

  function verificarPin(e: React.FormEvent) {
    e.preventDefault();
    if (pin === (process.env.NEXT_PUBLIC_ADMIN_PIN || '2026SIGMA')) {
      setAutenticado(true);
    } else {
      alert('PIN incorrecto');
    }
  }

  useEffect(() => {
    if (autenticado) cargarTablero();
  }, [autenticado, fechaFiltro]);

  async function cargarTablero() {
    const { data: cols } = await supabase.from('colaboradores').select('*').eq('activo', true).order('nombre');
    const { data: asist } = await supabase.from('asistencias').select('*').eq('fecha', fechaFiltro);
    const { data: ents } = await supabase.from('entregables').select('*, colaboradores(nombre, area)').eq('fecha', fechaFiltro);
    const { data: ctrl } = await supabase.from('control_diario').select('*').eq('fecha', fechaFiltro).single();

    if (ctrl) {
      setModalidadHoy(ctrl.modalidad_oficial);
      setCodigoPizarra(ctrl.codigo_pizarra);
    }
    if (ents) setEntregablesDia(ents);

    if (cols) {
      const filas = cols.map((c) => {
        const a = asist?.find((x) => x.colaborador_id === c.id);
        const eCol = ents?.filter((x) => x.colaborador_id === c.id) || [];
        const b1 = eCol.filter((x) => x.bloque === 'BLOQUE_1').length;
        const b2 = eCol.filter((x) => x.bloque === 'BLOQUE_2').length;

        let semaforo = '🔴 Ausente';
        if (a) {
          if (b1 === 0 && (c.tipo_jornada === 'MEDIO_TIEMPO' || b2 === 0)) {
            semaforo = '⚠️ Asistió sin producción';
          } else {
            semaforo = '✅ Cumpliendo';
          }
        }

        return {
          ...c,
          asistencia: a,
          bloque1: b1,
          bloque2: c.tipo_jornada === 'MEDIO_TIEMPO' ? 'N/A' : b2,
          semaforo,
        };
      });
      setResumen(filas);
    }
  }

  async function guardarControlDia(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('control_diario').upsert({
      fecha: fechaFiltro,
      modalidad_oficial: modalidadHoy,
      codigo_pizarra: codigoPizarra.trim().toUpperCase(),
      responsable_apertura: responsable,
    });
    if (error) alert(error.message);
    else alert('Configuración del día guardada correctamente.');
  }

  async function lanzarPingSorpresa() {
    const codigoAleatorio = 'PING-' + Math.floor(100 + Math.random() * 900);
    const limite = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from('pings_remotos')
      .insert({
        fecha: fechaFiltro,
        codigo_ping: codigoAleatorio,
        hora_limite: limite,
        activo: true,
      })
      .select()
      .single();

    if (error) alert(error.message);
    else {
      setPingCreado(data);
      alert(`¡Ping lanzado! Código: ${codigoAleatorio}. Compártelo en el grupo oficial (tienen 10 minutos).`);
    }
  }

  function exportarExcel() {
    const dataAsistencia = resumen.map((r) => ({
      Fecha: fechaFiltro,
      Colaborador: r.nombre,
      Area: r.area,
      Jornada: r.tipo_jornada,
      Estado_Asistencia: r.asistencia?.estado_asistencia || 'AUSENTE',
      Hora_Ingreso: r.asistencia?.hora_registro || '-',
      Modalidad: r.asistencia?.modalidad || '-',
      Dispositivo: r.asistencia?.dispositivo || '-',
      Entregables_1PM: r.bloque1,
      Entregables_6PM: r.bloque2,
      Semaforo_Operativo: r.semaforo,
      Maps_Campo: r.asistencia?.latitud
        ? `https://www.google.com/maps?q=${r.asistencia.latitud},${r.asistencia.longitud}`
        : 'N/A',
    }));

    const dataEntregables = entregablesDia.map((e) => ({
      Fecha: e.fecha,
      Hora: e.hora_registro,
      Colaborador: e.colaboradores?.nombre,
      Area: e.colaboradores?.area,
      Bloque: e.bloque,
      ID_Operacion: e.id_operacion_cliente,
      Descripcion: e.descripcion,
      Evidencia: e.evidencia,
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dataAsistencia), 'Asistencia_Semaforo');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dataEntregables), 'Detalle_Entregables');
    XLSX.writeFile(wb, `SIGMA_Control_${fechaFiltro}.xlsx`);
  }

  if (!autenticado) {
    return (
      <main className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <form onSubmit={verificarPin} className="bg-white p-6 rounded-2xl max-w-sm w-full space-y-4">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-700" /> Acceso Gerencia SIGMA
          </h2>
          <input
            type="password"
            placeholder="Ingresa PIN de Administración"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            className="w-full border rounded-lg p-2.5 text-sm"
          />
          <button className="w-full bg-blue-700 text-white font-bold py-2.5 rounded-lg text-sm">Ingresar</button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="bg-white p-5 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Dashboard Operativo — SIGMA</h1>
            <p className="text-xs text-slate-500">Control de Asistencia, Campo GPS, Remoto y Micro-Entregables</p>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="date"
              value={fechaFiltro}
              onChange={(e) => setFechaFiltro(e.target.value)}
              className="border rounded-lg px-3 py-2 text-sm"
            />
            <button
              onClick={exportarExcel}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2"
            >
              <Download className="w-4 h-4" /> Exportar Excel
            </button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <form onSubmit={guardarControlDia} className="bg-white p-5 rounded-2xl shadow-sm space-y-3">
            <h2 className="font-bold text-sm text-slate-800">1. Apertura del Día (Pizarra / Meet)</h2>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={modalidadHoy}
                onChange={(e) => setModalidadHoy(e.target.value as any)}
                className="border rounded-lg p-2 text-sm"
              >
                <option value="PRESENCIAL">PRESENCIAL (Oficina)</option>
                <option value="REMOTO">REMOTO (Casa / Paro)</option>
              </select>
              <input
                type="text"
                required
                placeholder="Código (Ej. SIGMA-84)"
                value={codigoPizarra}
                onChange={(e) => setCodigoPizarra(e.target.value)}
                className="border rounded-lg p-2 text-sm uppercase"
              />
            </div>
            <button className="bg-blue-700 text-white px-4 py-2 rounded-lg text-xs font-bold">
              Guardar Código del Día
            </button>
          </form>

          <div className="bg-white p-5 rounded-2xl shadow-sm flex flex-col justify-between">
            <div>
              <h2 className="font-bold text-sm text-slate-800">2. Control Trabajo Remoto (Ping Sorpresa)</h2>
              <p className="text-xs text-slate-500 mt-1">
                Lanza una verificación aleatoria de 10 minutos para confirmar presencia activa frente a la laptop.
              </p>
              {pingCreado && (
                <div className="mt-2 p-2 bg-amber-100 rounded text-xs font-bold text-amber-900">
                  Ping Activo: {pingCreado.codigo_ping} (Expira en 10 min)
                </div>
              )}
            </div>
            <button
              onClick={lanzarPingSorpresa}
              className="mt-3 bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 w-fit"
            >
              <Radio className="w-4 h-4" /> Lanzar Ping Remoto Ahora
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="p-3">Colaborador</th>
                <th className="p-3">Área / Jornada</th>
                <th className="p-3">Ingreso</th>
                <th className="p-3">Modalidad</th>
                <th className="p-3">Evidencia Campo</th>
                <th className="p-3">Bloque 1 (1PM)</th>
                <th className="p-3">Bloque 2 (6PM)</th>
                <th className="p-3">Semáforo</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {resumen.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="p-3 font-bold text-slate-900">{r.nombre}</td>
                  <td className="p-3">
                    {r.area} <span className="text-slate-400">({r.tipo_jornada})</span>
                  </td>
                  <td className="p-3">
                    {r.asistencia ? `${r.asistencia.hora_registro} (${r.asistencia.estado_asistencia})` : '-'}
                  </td>
                  <td className="p-3">{r.asistencia?.modalidad || '-'}</td>
                  <td className="p-3">
                    {r.asistencia?.modalidad === 'CAMPO' ? (
                      <div className="flex gap-2">
                        <a
                          href={`https://www.google.com/maps?q=${r.asistencia.latitud},${r.asistencia.longitud}`}
                          target="_blank"
                          className="text-blue-600 underline flex items-center gap-0.5"
                        >
                          <MapPin className="w-3.5 h-3.5" /> Maps
                        </a>
                        {r.asistencia.foto_url && (
                          <a
                            href={r.asistencia.foto_url}
                            target="_blank"
                            className="text-emerald-600 underline flex items-center gap-0.5"
                          >
                            <ImageIcon className="w-3.5 h-3.5" /> Foto
                          </a>
                        )}
                      </div>
                    ) : (
                      'N/A'
                    )}
                  </td>
                  <td className="p-3 font-bold">{r.bloque1}</td>
                  <td className="p-3 font-bold">{r.bloque2}</td>
                  <td className="p-3 font-bold">{r.semaforo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
