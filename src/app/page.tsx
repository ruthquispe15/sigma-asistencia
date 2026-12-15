'use client';

import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { Camera, MapPin, Laptop, CheckCircle2, AlertTriangle, Send, Radio } from 'lucide-react';

export default function PortalColaborador() {
  const [tab, setTab] = useState<'asistencia' | 'entregables' | 'ping'>('asistencia');
  const [colaboradores, setColaboradores] = useState<any[]>([]);
  const [controlDia, setControlDia] = useState<any>(null);
  const [pingActivo, setPingActivo] = useState<any>(null);
  const [esMovil, setEsMovil] = useState(false);

  const [colabId, setColabId] = useState('');
  const [correo, setCorreo] = useState('');
  const [modalidad, setModalidad] = useState<'PRESENCIAL' | 'CAMPO' | 'REMOTO'>('PRESENCIAL');
  const [codigoPizarra, setCodigoPizarra] = useState('');
  const [fotoBlob, setFotoBlob] = useState<Blob | null>(null);
  const [previewFoto, setPreviewFoto] = useState('');
  const [loading, setLoading] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'err'; texto: string } | null>(null);

  const [bloque, setBloque] = useState<'BLOQUE_1' | 'BLOQUE_2'>('BLOQUE_1');
  const [idOperacion, setIdOperacion] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [evidencia, setEvidencia] = useState('');

  const [codigoPingInput, setCodigoPingInput] = useState('');
  const [actividadActual, setActividadActual] = useState('');

  const fechaHoyLima = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });

  useEffect(() => {
    const movilDetectado =
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 1 && window.innerWidth < 820);
    setEsMovil(movilDetectado);
    cargarDatos();
  }, []);

  async function cargarDatos() {
    const { data: cols } = await supabase
      .from('colaboradores')
      .select('*')
      .eq('activo', true)
      .order('nombre');
    if (cols) {
      setColaboradores(cols);
      if (cols.length > 0) setColabId(cols[0].id);
    }

    const { data: ctrl } = await supabase
      .from('control_diario')
      .select('*')
      .eq('fecha', fechaHoyLima)
      .single();
    if (ctrl) {
      setControlDia(ctrl);
      if (ctrl.modalidad_oficial === 'REMOTO') setModalidad('REMOTO');
    }

    const { data: pings } = await supabase
      .from('pings_remotos')
      .select('*')
      .eq('fecha', fechaHoyLima)
      .eq('activo', true)
      .gte('hora_limite', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1);

    if (pings && pings.length > 0) {
      setPingActivo(pings[0]);
    }
  }

  function handleCapturaFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 800;
        const scale = maxW / img.width;
        canvas.width = maxW;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (blob) {
              setFotoBlob(blob);
              setPreviewFoto(URL.createObjectURL(blob));
            }
          },
          'image/jpeg',
          0.7
        );
      };
      img.src = ev.target?.result as string;
    };
    reader.readAsDataURL(file);
  }

  async function registrarAsistencia(e: React.FormEvent) {
    e.preventDefault();
    setMensaje(null);

    if ((modalidad === 'PRESENCIAL' || modalidad === 'REMOTO') && esMovil) {
      setMensaje({
        tipo: 'err',
        texto: `Acceso denegado: En modalidad ${modalidad} debes registrar asistencia obligatoriamente desde tu laptop corporativa.`,
      });
      return;
    }

    const colab = colaboradores.find((c) => c.id === colabId);
    if (!colab || colab.correo.toLowerCase() !== correo.trim().toLowerCase()) {
      setMensaje({ tipo: 'err', texto: 'El correo corporativo no coincide con el colaborador seleccionado.' });
      return;
    }

    if (modalidad === 'PRESENCIAL' || modalidad === 'REMOTO') {
      if (!controlDia) {
        setMensaje({ tipo: 'err', texto: 'Subgerencia aún no ha habilitado el código del día de hoy.' });
        return;
      }
      if (codigoPizarra.trim().toUpperCase() !== controlDia.codigo_pizarra.trim().toUpperCase()) {
        setMensaje({ tipo: 'err', texto: 'Código incorrecto. Verifica el código escrito en pizarra o dictado en Meet.' });
        return;
      }
    }

    setLoading(true);

    try {
      let latitud = null;
      let longitud = null;
      let foto_url = null;

      if (modalidad === 'CAMPO') {
        if (!fotoBlob) {
          throw new Error('En modalidad Campo debes tomar una foto en vivo en el punto de visita.');
        }
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 })
        );
        latitud = Number(pos.coords.latitude.toFixed(6));
        longitud = Number(pos.coords.longitude.toFixed(6));

        const fileName = `${fechaHoyLima}_${colab.nombre.replace(/\s+/g, '_')}_${Date.now()}.jpg`;
        const { error: upErr } = await supabase.storage
          .from('evidencias-campo')
          .upload(fileName, fotoBlob, { contentType: 'image/jpeg' });

        if (upErr) throw new Error('Error al subir foto: ' + upErr.message);

        const { data: pubUrl } = supabase.storage.from('evidencias-campo').getPublicUrl(fileName);
        foto_url = pubUrl.publicUrl;
      }

      const horaActualLima = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Lima', hour12: false });
      const estado_asistencia = horaActualLima <= colab.hora_entrada_limite ? 'PUNTUAL' : 'TARDANZA';

      const { error: insErr } = await supabase.from('asistencias').insert({
        fecha: fechaHoyLima,
        hora_registro: horaActualLima,
        colaborador_id: colab.id,
        modalidad,
        codigo_ingresado: modalidad === 'CAMPO' ? 'GPS-CAMPO' : codigoPizarra.trim().toUpperCase(),
        latitud,
        longitud,
        foto_url,
        dispositivo: esMovil ? 'Móvil (Campo)' : 'Laptop Corporativa',
        estado_asistencia,
      });

      if (insErr) {
        if (insErr.code === '23505') throw new Error('Ya registraste tu asistencia el día de hoy.');
        throw new Error(insErr.message);
      }

      setMensaje({
        tipo: 'ok',
        texto: `Asistencia registrada (${estado_asistencia}) a las ${horaActualLima}.`,
      });
    } catch (err: any) {
      setMensaje({ tipo: 'err', texto: err.message || 'Error al registrar asistencia.' });
    } finally {
      setLoading(false);
    }
  }

  async function registrarEntregable(e: React.FormEvent) {
    e.preventDefault();
    setMensaje(null);

    if (esMovil && modalidad !== 'CAMPO') {
      setMensaje({ tipo: 'err', texto: 'Los entregables deben registrarse desde tu laptop corporativa.' });
      return;
    }

    const colab = colaboradores.find((c) => c.id === colabId);
    if (!colab || colab.correo.toLowerCase() !== correo.trim().toLowerCase()) {
      setMensaje({ tipo: 'err', texto: 'El correo corporativo no coincide con el colaborador seleccionado.' });
      return;
    }

    if (colab.tipo_jornada === 'MEDIO_TIEMPO' && bloque === 'BLOQUE_2') {
      setMensaje({ tipo: 'err', texto: 'Tu jornada es MEDIO TIEMPO: solo debes reportar el Bloque 1 (1:00 PM).' });
      return;
    }

    if (descripcion.trim().length < 10) {
      setMensaje({ tipo: 'err', texto: 'Describe con mayor detalle el entregable completado (mínimo 10 caracteres).' });
      return;
    }

    setLoading(true);
    const horaActualLima = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Lima', hour12: false });

    const { error } = await supabase.from('entregables').insert({
      fecha: fechaHoyLima,
      hora_registro: horaActualLima,
      colaborador_id: colab.id,
      bloque,
      id_operacion_cliente: idOperacion.trim().toUpperCase(),
      descripcion: descripcion.trim(),
      evidencia: evidencia.trim(),
    });

    setLoading(false);
    if (error) {
      setMensaje({ tipo: 'err', texto: error.message });
    } else {
      setIdOperacion('');
      setDescripcion('');
      setEvidencia('');
      setMensaje({ tipo: 'ok', texto: `Entregable guardado en ${bloque === 'BLOQUE_1' ? 'Bloque 1 (1:00 PM)' : 'Bloque 2 (6:00 PM)'}.` });
    }
  }

  async function responderPing(e: React.FormEvent) {
    e.preventDefault();
    setMensaje(null);

    if (esMovil) {
      setMensaje({ tipo: 'err', texto: 'El Ping Remoto debe responderse obligatoriamente desde tu laptop corporativa.' });
      return;
    }
    if (!pingActivo) return;

    const colab = colaboradores.find((c) => c.id === colabId);
    if (!colab || colab.correo.toLowerCase() !== correo.trim().toLowerCase()) {
      setMensaje({ tipo: 'err', texto: 'Correo corporativo inválido.' });
      return;
    }
    if (codigoPingInput.trim().toUpperCase() !== pingActivo.codigo_ping.trim().toUpperCase()) {
      setMensaje({ tipo: 'err', texto: 'Código de Ping incorrecto.' });
      return;
    }

    setLoading(true);
    const aTiempo = new Date() <= new Date(pingActivo.hora_limite);

    const { error } = await supabase.from('respuestas_ping').insert({
      ping_id: pingActivo.id,
      colaborador_id: colab.id,
      actividad_actual: actividadActual.trim(),
      a_tiempo: aTiempo,
    });

    setLoading(false);
    if (error) {
      setMensaje({ tipo: 'err', texto: error.code === '23505' ? 'Ya respondiste este Ping.' : error.message });
    } else {
      setActividadActual('');
      setCodigoPingInput('');
      setMensaje({ tipo: 'ok', texto: aTiempo ? 'Ping remoto confirmado a tiempo.' : 'Ping registrado fuera de tiempo.' });
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 py-8 px-4">
      <div className="max-w-lg mx-auto bg-white rounded-2xl shadow-md p-6 border border-slate-200">
        <div className="flex items-center justify-between border-b pb-4 mb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">SIGMA COMUNICACIONES</h1>
            <p className="text-xs text-slate-500">
              Fecha: {fechaHoyLima} • Día Oficial:{' '}
              <span className="font-semibold text-blue-700">{controlDia?.modalidad_oficial || 'PRESENCIAL'}</span>
            </p>
          </div>
          <a href="/gerencia" className="text-xs bg-slate-800 text-white px-3 py-1.5 rounded-lg hover:bg-slate-700">
            Gerencia
          </a>
        </div>

        {pingActivo && (
          <div
            onClick={() => setTab('ping')}
            className="mb-4 p-3 bg-amber-100 border border-amber-400 rounded-xl flex items-center justify-between cursor-pointer animate-pulse"
          >
            <div className="flex items-center gap-2 text-amber-900 text-sm font-semibold">
              <Radio className="w-5 h-5 text-red-600" />
              <span>¡PING REMOTO ACTIVO! Responde antes de las {new Date(pingActivo.hora_limite).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 mb-6">
          <button
            type="button"
            onClick={() => { setTab('asistencia'); setMensaje(null); }}
            className={`py-2 px-3 rounded-lg text-xs font-bold ${tab === 'asistencia' ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'}`}
          >
            1. Asistencia
          </button>
          <button
            type="button"
            onClick={() => { setTab('entregables'); setMensaje(null); }}
            className={`py-2 px-3 rounded-lg text-xs font-bold ${tab === 'entregables' ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'}`}
          >
            2. Entregables
          </button>
          <button
            type="button"
            onClick={() => { setTab('ping'); setMensaje(null); }}
            className={`py-2 px-3 rounded-lg text-xs font-bold ${tab === 'ping' ? 'bg-amber-600 text-white' : 'bg-slate-200 text-slate-700'}`}
          >
            3. Ping Remoto
          </button>
        </div>

        <div className="space-y-3 mb-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Colaborador</label>
            <select
              value={colabId}
              onChange={(e) => setColabId(e.target.value)}
              className="w-full border border-slate-300 rounded-lg p-2.5 text-sm bg-white"
            >
              {colaboradores.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre} ({c.area})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Correo Corporativo</label>
            <input
              type="email"
              required
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              placeholder="usuario@sigmacomunicaciones.com.pe"
              className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
            />
          </div>
        </div>

        {tab === 'asistencia' && (
          <form onSubmit={registrarAsistencia} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Modalidad de Trabajo</label>
              <select
                value={modalidad}
                onChange={(e) => setModalidad(e.target.value as any)}
                className="w-full border border-slate-300 rounded-lg p-2.5 text-sm bg-white"
              >
                <option value="PRESENCIAL">Presencial (Oficina - Código Pizarra)</option>
                <option value="CAMPO">Campo / Visita a Cliente (GPS + Foto en Vivo)</option>
                <option value="REMOTO">Remoto (Solo Laptop + Código Meet)</option>
              </select>
            </div>

            {(modalidad === 'PRESENCIAL' || modalidad === 'REMOTO') && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                  <Laptop className="w-4 h-4 text-blue-600" />
                  {modalidad === 'PRESENCIAL' ? 'Código de Pizarra del Día' : 'Código Dictado en Meet (8:30 AM)'}
                </label>
                <input
                  type="text"
                  required
                  value={codigoPizarra}
                  onChange={(e) => setCodigoPizarra(e.target.value)}
                  placeholder="Ej. SIGMA-105"
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm uppercase"
                />
              </div>
            )}

            {modalidad === 'CAMPO' && (
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl space-y-2">
                <label className="block text-xs font-bold text-blue-900 flex items-center gap-1">
                  <Camera className="w-4 h-4" /> Foto en Vivo en el Punto (Sin Galería)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleCapturaFoto}
                  className="w-full text-xs"
                />
                {previewFoto && (
                  <img src={previewFoto} alt="Vista previa" className="w-full h-40 object-cover rounded-lg border" />
                )}
                <p className="text-[11px] text-blue-700 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" /> Se capturarán tus coordenadas GPS exactas al enviar.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl text-sm transition"
            >
              {loading ? 'Validando y guardando...' : 'Registrar Ingreso'}
            </button>
          </form>
        )}

        {tab === 'entregables' && (
          <form onSubmit={registrarEntregable} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Bloque Horario</label>
              <select
                value={bloque}
                onChange={(e) => setBloque(e.target.value as any)}
                className="w-full border border-slate-300 rounded-lg p-2.5 text-sm bg-white"
              >
                <option value="BLOQUE_1">Bloque 1 (Corte 1:00 PM)</option>
                <option value="BLOQUE_2">Bloque 2 (Cierre 6:00 PM - Solo Tiempo Completo)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">ID Operación / Cliente / Odoo</label>
              <input
                type="text"
                required
                value={idOperacion}
                onChange={(e) => setIdOperacion(e.target.value)}
                placeholder="Ej. S00145 / Mun. San Juan de Miraflores"
                className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Entregable Concreto Completado</label>
              <textarea
                rows={2}
                required
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder="Ej. Cotización enviada y expediente técnico revisado"
                className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Evidencia (N° Cotización, Factura, Serie/IMEI o Link)</label>
              <input
                type="text"
                required
                value={evidencia}
                onChange={(e) => setEvidencia(e.target.value)}
                placeholder="Ej. COT-2026-089 / Serie 8645210..."
                className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-700 hover:bg-blue-800 text-white font-bold py-3 rounded-xl text-sm flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" /> {loading ? 'Guardando...' : 'Enviar Micro-Entregable'}
            </button>
          </form>
        )}

        {tab === 'ping' && (
          <div className="space-y-4">
            {!pingActivo ? (
              <p className="text-sm text-slate-500 text-center py-6">
                No hay ningún Ping Remoto activo en este momento.
              </p>
            ) : (
              <form onSubmit={responderPing} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Código del Ping Sorpresa</label>
                  <input
                    type="text"
                    required
                    value={codigoPingInput}
                    onChange={(e) => setCodigoPingInput(e.target.value)}
                    placeholder="Código enviado por Subgerencia"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">¿Qué actividad exacta estás realizando ahora?</label>
                  <textarea
                    rows={2}
                    required
                    value={actividadActual}
                    onChange={(e) => setActividadActual(e.target.value)}
                    placeholder="Ej. Configurando flota de 12 radios PoC en plataforma"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-3 rounded-xl text-sm"
                >
                  Confirmar Presencia en Laptop
                </button>
              </form>
            )}
          </div>
        )}

        {mensaje && (
          <div
            className={`mt-4 p-3 rounded-xl text-xs font-semibold flex items-start gap-2 ${
              mensaje.tipo === 'ok' ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'
            }`}
          >
            {mensaje.tipo === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{mensaje.texto}</span>
          </div>
        )}
      </div>
    </main>
  );
}
