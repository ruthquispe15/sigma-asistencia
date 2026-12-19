"use client";

import React, { useState, useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";
import Link from "next/link";

interface Colaborador {
  id: string;
  nombre: string;
  correo: string;
  area: string;
  tipo_jornada: string;
  hora_entrada_limite: string;
  pin_personal?: string | null;
}

interface ControlDiario {
  fecha: string;
  modalidad_oficial: string;
  codigo_pizarra: string;
  ip_oficina?: string | null;
  codigo_apertura_temp?: string | null;
  apertura_expira_en?: string | null;
  pings_auto_activos?: boolean;
}

interface AsistenciaHoy {
  id: string;
  modalidad: string;
  hora_registro: string;
  hora_retorno_oficina?: string | null;
  hora_salida?: string | null;
}

interface PingActivo {
  id: string;
  codigo_ping: string;
  creado_en: string;
  visible_desde?: string;
  expira_en: string;
  colaborador_id?: string | null;
}

export default function PortalColaborador() {
  const [tab, setTab] = useState<"asistencia" | "entregables" | "ping">("asistencia");
  const [colaboradores, setColaboradores] = useState<Colaborador[]>([]);
  const [controlDiario, setControlDiario] = useState<ControlDiario | null>(null);
  const [asistenciaHoy, setAsistenciaHoy] = useState<AsistenciaHoy | null>(null);
  const [pingActivo, setPingActivo] = useState<PingActivo | null>(null);
  const [ahoraTick, setAhoraTick] = useState<number>(() => Date.now());
  const [colaboradorId, setColaboradorId] = useState("");
  const [correoInput, setCorreoInput] = useState("");
  const [pinPersonalInput, setPinPersonalInput] = useState("");
  const [modalidad, setModalidad] = useState<"PRESENCIAL" | "CAMPO" | "REMOTO">("PRESENCIAL");
  const [codigoInput, setCodigoInput] = useState("");
  const [codigoRetornoInput, setCodigoRetornoInput] = useState("");
  const [gpsCoords, setGpsCoords] = useState<string>("");
  const [fotoFile, setFotoFile] = useState<File | null>(null);
  const [fotoPreview, setFotoPreview] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [bloque, setBloque] = useState<"BLOQUE_1_13H" | "BLOQUE_2_18H">("BLOQUE_1_13H");
  const [tipoReporte, setTipoReporte] = useState<"AVANCE_EN_CURSO" | "EXCEL_DIARIO" | "ENTREGABLE_FINAL">("AVANCE_EN_CURSO");
  const [idOperacion, setIdOperacion] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [evidencia, setEvidencia] = useState("");
  const [archivoEntregable, setArchivoEntregable] = useState<File | null>(null);
  const [codigoPingInput, setCodigoPingInput] = useState("");
  const [actividadPing, setActividadPing] = useState("");
  const [loading, setLoading] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  const ultimaInteraccionRef = useRef<number>(Date.now());
  const ultimoPingNotificadoRef = useRef<string | null>(null);
  const fechaHoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });

  const activarNotificaciones = async () => {
    if (typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "default") {
        await Notification.requestPermission();
      }
    }
  };

  const reproducirAlertaPing = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const ahora = ctx.currentTime;

      [0, 0.25].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, ahora + offset);
        gain.gain.setValueAtTime(0.15, ahora + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, ahora + offset + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ahora + offset);
        osc.stop(ahora + offset + 0.2);
      });
    } catch {
      // El navegador puede bloquear el sonido si aún no hubo interacción previa
    }
  };

  useEffect(() => {
    const tituloOriginal = "SIGMA Comunicaciones - Control Operativo";

    if (pingActivo) {
      document.title = `🔴 ¡PING ACTIVO! (${pingActivo.codigo_ping}) - SIGMA`;

      if (ultimoPingNotificadoRef.current !== pingActivo.id) {
        ultimoPingNotificadoRef.current = pingActivo.id;
        reproducirAlertaPing();

        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          const noti = new Notification("¡Ping Remoto SIGMA!", {
            body: `Código: ${pingActivo.codigo_ping}. Responde en la pestaña 3. Ping Remoto.`,
            requireInteraction: true,
          });

          noti.onclick = () => {
            window.focus();
            noti.close();
          };
        }
      }
    } else {
      document.title = tituloOriginal;
    }

    return () => {
      document.title = tituloOriginal;
    };
  }, [pingActivo]);

  useEffect(() => {
    cargarDatosIniciales();
    const timer = setInterval(() => setAhoraTick(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (colaboradorId) {
      buscarPingParaColaborador(colaboradorId);
      verificarAsistenciaHoy(colaboradorId);
    }
  }, [colaboradorId, ahoraTick]);

  useEffect(() => {
    const marcarActividad = () => {
      ultimaInteraccionRef.current = Date.now();
    };
    window.addEventListener("mousemove", marcarActividad);
    window.addEventListener("keydown", marcarActividad);
    window.addEventListener("click", marcarActividad);

    const intervaloHeartbeat = setInterval(async () => {
      if (!colaboradorId) return;
      const ahoraLima = new Date().toLocaleTimeString("en-GB", {
        timeZone: "America/Lima",
        hour12: false,
      });
      if (
        ahoraLima < "08:30:00" ||
        ahoraLima > "18:30:00" ||
        (ahoraLima >= "13:00:00" && ahoraLima <= "14:00:00")
      ) {
        return;
      }
      const minutosSinActividad = Math.floor((Date.now() - ultimaInteraccionRef.current) / 60000);
      const { data: asisHoy } = await supabase
        .from("asistencias")
        .select("id, minutos_inactivo")
        .eq("fecha", fechaHoy)
        .eq("colaborador_id", colaboradorId)
        .maybeSingle();

      if (asisHoy) {
        if (minutosSinActividad < 15) {
          await supabase
            .from("asistencias")
            .update({ ultima_actividad: new Date().toISOString() })
            .eq("id", asisHoy.id);
        } else {
          const nuevoMax = Math.max(asisHoy.minutos_inactivo || 0, minutosSinActividad);
          await supabase
            .from("asistencias")
            .update({ minutos_inactivo: nuevoMax })
            .eq("id", asisHoy.id);
        }
      }
    }, 15 * 60 * 1000);

    return () => {
      window.removeEventListener("mousemove", marcarActividad);
      window.removeEventListener("keydown", marcarActividad);
      window.removeEventListener("click", marcarActividad);
      clearInterval(intervaloHeartbeat);
    };
  }, [colaboradorId, fechaHoy]);

  async function cargarDatosIniciales() {
    const { data: cols } = await supabase
      .from("colaboradores")
      .select("*")
      .eq("activo", true)
      .order("nombre", { ascending: true });

    if (cols && cols.length > 0) {
      setColaboradores(cols);
      setColaboradorId(cols[0].id);
      buscarPingParaColaborador(cols[0].id);
      verificarAsistenciaHoy(cols[0].id);
    }

    const { data: ctrl } = await supabase
      .from("control_diario")
      .select("*")
      .eq("fecha", fechaHoy)
      .maybeSingle();

    if (ctrl) {
      setControlDiario(ctrl);
    }
  }

  async function verificarAsistenciaHoy(colabId: string) {
    const { data } = await supabase
      .from("asistencias")
      .select("id, modalidad, hora_registro, hora_retorno_oficina, hora_salida")
      .eq("fecha", fechaHoy)
      .eq("colaborador_id", colabId)
      .maybeSingle();
    setAsistenciaHoy(data || null);
  }

  async function buscarPingParaColaborador(colabId: string) {
    const ahoraISO = new Date().toISOString();
    const { data: pings } = await supabase
      .from("pings_remotos")
      .select("*")
      .eq("fecha", fechaHoy)
      .lte("visible_desde", ahoraISO)
      .gte("expira_en", ahoraISO)
      .or(`colaborador_id.is.null,colaborador_id.eq.${colabId}`)
      .order("creado_en", { ascending: false })
      .limit(1);

    if (pings && pings.length > 0) {
      const { data: yaResp } = await supabase
        .from("respuestas_ping")
        .select("id")
        .eq("ping_id", pings[0].id)
        .eq("colaborador_id", colabId)
        .maybeSingle();
      setPingActivo(yaResp ? null : pings[0]);
    } else {
      setPingActivo(null);
    }
  }

  function esDispositivoMovil() {
    if (typeof navigator === "undefined") return false;
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  }

  function obtenerGPS() {
    setMensaje(null);
    if (!navigator.geolocation) {
      setMensaje({ tipo: "error", texto: "Tu navegador no soporta geolocalización GPS." });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`;
        setGpsCoords(coords);
      },
      () => {
        setMensaje({ tipo: "error", texto: "No se pudo obtener el GPS. Activa los permisos de ubicación." });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function manejarFotoCampo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFotoFile(file);
    setFotoPreview(URL.createObjectURL(file));
  }

  function validarColaboradorYCorreo(): Colaborador | null {
    const colab = colaboradores.find((c) => c.id === colaboradorId);
    if (!colab) {
      setMensaje({ tipo: "error", texto: "Selecciona un colaborador válido." });
      return null;
    }
    if (colab.correo.trim().toLowerCase() !== correoInput.trim().toLowerCase()) {
      setMensaje({ tipo: "error", texto: "El correo corporativo no coincide con el colaborador seleccionado." });
      return null;
    }
    const pinEsperado = (colab.pin_personal || "1234").trim();
    if (pinPersonalInput.trim() !== pinEsperado) {
      setMensaje({ tipo: "error", texto: "PIN personal incorrecto. Verifica tus 4 dígitos." });
      return null;
    }
    return colab;
  }

  const ventanaAperturaVigente =
    controlDiario?.codigo_apertura_temp &&
    controlDiario?.apertura_expira_en &&
    new Date(controlDiario.apertura_expira_en).getTime() > ahoraTick;

  const segundosRestantesApertura = ventanaAperturaVigente
    ? Math.max(0, Math.floor((new Date(controlDiario!.apertura_expira_en!).getTime() - ahoraTick) / 1000))
    : 0;

  async function registrarAsistencia(e: React.FormEvent) {
    e.preventDefault();
    setMensaje(null);
    const colab = validarColaboradorYCorreo();
    if (!colab) return;

    const esMovil = esDispositivoMovil();
    if ((modalidad === "PRESENCIAL" || modalidad === "REMOTO") && esMovil) {
      setMensaje({
        tipo: "error",
        texto: `Bloqueado: La modalidad ${modalidad} solo permite registro desde laptop o PC corporativa (celulares bloqueados).`,
      });
      return;
    }

    if (modalidad === "PRESENCIAL" && controlDiario?.modalidad_oficial === "REMOTO") {
      setMensaje({
        tipo: "error",
        texto: "Hoy la modalidad oficial declarada por Gerencia es REMOTO. Selecciona modalidad Remoto o Campo.",
      });
      return;
    }

    if (modalidad === "PRESENCIAL" && controlDiario?.ip_oficina) {
      try {
        const resIp = await fetch("/api/ip");
        const dataIp = await resIp.json();
        if (dataIp.ip && dataIp.ip !== controlDiario.ip_oficina) {
          setMensaje({
            tipo: "error",
            texto: "No estás conectado a la red de la oficina de SIGMA. Si trabajas desde casa, marca modalidad REMOTO.",
          });
          return;
        }
      } catch {
        // Continúa validación de código
      }
    }

    let entroConVentanaTemp = false;
    if (modalidad === "PRESENCIAL" || modalidad === "REMOTO") {
      const codeEntered = codigoInput.trim().toUpperCase();
      const matchPizarra =
        controlDiario?.codigo_pizarra &&
        controlDiario.codigo_pizarra !== "NO_APLICA" &&
        codeEntered === controlDiario.codigo_pizarra.trim().toUpperCase();
      const matchTemp =
        ventanaAperturaVigente &&
        controlDiario?.codigo_apertura_temp &&
        codeEntered === controlDiario.codigo_apertura_temp.trim().toUpperCase();

      if (!matchPizarra && !matchTemp) {
        setMensaje({
          tipo: "error",
          texto: "Código incorrecto o la ventana temporal de ingreso ya expiró.",
        });
        return;
      }
      if (matchTemp) entroConVentanaTemp = true;
    }

    if (modalidad === "CAMPO") {
      if (!gpsCoords) {
        setMensaje({ tipo: "error", texto: "Debes capturar tu ubicación GPS en vivo antes de registrar." });
        return;
      }
      if (!fotoFile) {
        setMensaje({ tipo: "error", texto: "Debes tomar una foto en vivo con la cámara en el punto de visita." });
        return;
      }
    }

    setLoading(true);
    try {
      let fotoUrl = null;
      if (modalidad === "CAMPO" && fotoFile) {
        const ext = fotoFile.name.split(".").pop() || "jpg";
        const fileName = `${fechaHoy}/${colab.id}-${Date.now()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from("evidencias-campo")
          .upload(fileName, fotoFile, { upsert: true });
        if (uploadError) throw new Error("Error al subir la foto en vivo: " + uploadError.message);
        const { data: pubUrl } = supabase.storage.from("evidencias-campo").getPublicUrl(fileName);
        fotoUrl = pubUrl.publicUrl;
      }

      const ahoraLima = new Date().toLocaleTimeString("en-GB", {
        timeZone: "America/Lima",
        hour12: false,
      });
      const estadoPuntualidad = entroConVentanaTemp || ahoraLima <= colab.hora_entrada_limite ? "PUNTUAL" : "TARDANZA";

      const { error } = await supabase.from("asistencias").insert({
        fecha: fechaHoy,
        colaborador_id: colab.id,
        modalidad,
        hora_registro: ahoraLima,
        estado_puntualidad: estadoPuntualidad,
        codigo_usado: modalidad === "CAMPO" ? "GPS+CAMARA" : codigoInput.trim().toUpperCase(),
        gps_lat_lng: gpsCoords || null,
        foto_url: fotoUrl,
        user_agent: navigator.userAgent,
        ultima_actividad: new Date().toISOString(),
        minutos_inactivo: 0,
      });

      if (error) {
        if (error.code === "23505") {
          throw new Error("Ya registraste tu asistencia el día de hoy.");
        }
        throw new Error(error.message);
      }

      setMensaje({
        tipo: "ok",
        texto: `Ingreso registrado (${estadoPuntualidad}) a las ${ahoraLima} en modalidad ${modalidad}.`,
      });
      setCodigoInput("");
      verificarAsistenciaHoy(colab.id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error inesperado al registrar.";
      setMensaje({ tipo: "error", texto: msg });
    } finally {
      setLoading(false);
    }
  }

  async function registrarSalida() {
    setMensaje(null);
    const colab = validarColaboradorYCorreo();
    if (!colab || !asistenciaHoy) return;

    setLoading(true);
    try {
      const ahoraLima = new Date().toLocaleTimeString("en-GB", {
        timeZone: "America/Lima",
        hour12: false,
      });

      const { error } = await supabase
        .from("asistencias")
        .update({
          hora_salida: ahoraLima,
          ultima_actividad: new Date().toISOString(),
        })
        .eq("id", asistenciaHoy.id);

      if (error) throw new Error(error.message);

      setMensaje({
        tipo: "ok",
        texto: `Salida registrada exitosamente a las ${ahoraLima}.`,
      });
      verificarAsistenciaHoy(colab.id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al registrar salida.";
      setMensaje({ tipo: "error", texto: msg });
    } finally {
      setLoading(false);
    }
  }

  async function registrarRetornoOficina(e: React.FormEvent) {
    e.preventDefault();
    setMensaje(null);
    const colab = validarColaboradorYCorreo();
    if (!colab || !asistenciaHoy) return;

    if (esDispositivoMovil()) {
      setMensaje({
        tipo: "error",
        texto: "El retorno a oficina debe registrarse desde tu laptop o PC en la oficina.",
      });
      return;
    }

    if (controlDiario?.ip_oficina) {
      try {
        const resIp = await fetch("/api/ip");
        const dataIp = await resIp.json();
        if (dataIp.ip && dataIp.ip !== controlDiario.ip_oficina) {
          setMensaje({
            tipo: "error",
            texto: "No estás conectado a la red de la oficina de SIGMA para marcar retorno.",
          });
          return;
        }
      } catch {
        // Continúa validación de código
      }
    }

    const codeEntered = codigoRetornoInput.trim().toUpperCase();
    const matchPizarra =
      controlDiario?.codigo_pizarra &&
      controlDiario.codigo_pizarra !== "NO_APLICA" &&
      codeEntered === controlDiario.codigo_pizarra.trim().toUpperCase();

    if (!matchPizarra) {
      setMensaje({
        tipo: "error",
        texto: "Código de pizarra incorrecto. Verifica el código escrito en la oficina.",
      });
      return;
    }

    setLoading(true);
    try {
      const ahoraLima = new Date().toLocaleTimeString("en-GB", {
        timeZone: "America/Lima",
        hour12: false,
      });
      const { error } = await supabase
        .from("asistencias")
        .update({
          hora_retorno_oficina: ahoraLima,
          ultima_actividad: new Date().toISOString(),
        })
        .eq("id", asistenciaHoy.id);

      if (error) throw new Error(error.message);

      setMensaje({
        tipo: "ok",
        texto: `Retorno a oficina registrado exitosamente a las ${ahoraLima}.`,
      });
      setCodigoRetornoInput("");
      verificarAsistenciaHoy(colab.id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al registrar retorno.";
      setMensaje({ tipo: "error", texto: msg });
    } finally {
      setLoading(false);
    }
  }

  async function registrarEntregable(e: React.FormEvent) {
    e.preventDefault();
    setMensaje(null);
    const colab = validarColaboradorYCorreo();
    if (!colab) return;

    if (!idOperacion.trim() || !descripcion.trim()) {
      setMensaje({ tipo: "error", texto: "Completa el Cliente/Encargo y la descripción de tu avance." });
      return;
    }

    if (!evidencia.trim() && !archivoEntregable) {
      setMensaje({
        tipo: "error",
        texto: "Ingresa un link de Drive / referencia o adjunta el archivo Word/Excel trabajado.",
      });
      return;
    }

    setLoading(true);
    try {
      let archivoUrl = null;
      if (archivoEntregable) {
        const cleanName = archivoEntregable.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${fechaHoy}/${colab.id}-${Date.now()}-${cleanName}`;
        const { error: upErr } = await supabase.storage
          .from("archivos-entregables")
          .upload(path, archivoEntregable, { upsert: true });
        if (upErr) throw new Error("Error subiendo archivo: " + upErr.message);
        const { data: pub } = supabase.storage.from("archivos-entregables").getPublicUrl(path);
        archivoUrl = pub.publicUrl;
      }

      const ahoraLima = new Date().toLocaleTimeString("en-GB", {
        timeZone: "America/Lima",
        hour12: false,
      });

      const { error } = await supabase.from("entregables").insert({
        fecha: fechaHoy,
        colaborador_id: colab.id,
        bloque,
        tipo_reporte: tipoReporte,
        id_operacion: idOperacion.trim(),
        descripcion: descripcion.trim(),
        evidencia: evidencia.trim() || (archivoEntregable ? archivoEntregable.name : "Archivo adjunto"),
        archivo_url: archivoUrl,
        hora_registro: ahoraLima,
      });

      if (error) throw new Error(error.message);

      setMensaje({
        tipo: "ok",
        texto: `Reporte guardado en ${bloque === "BLOQUE_1_13H" ? "Bloque 1 (1:00 PM)" : "Bloque 2 (6:00 PM)"} a las ${ahoraLima}.`,
      });
      setIdOperacion("");
      setDescripcion("");
      setEvidencia("");
      setArchivoEntregable(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al guardar entregable.";
      setMensaje({ tipo: "error", texto: msg });
    } finally {
      setLoading(false);
    }
  }

  async function responderPing(e: React.FormEvent) {
    e.preventDefault();
    setMensaje(null);
    const colab = validarColaboradorYCorreo();
    if (!colab) return;

    if (esDispositivoMovil()) {
      setMensaje({ tipo: "error", texto: "El Ping Remoto solo puede responderse desde tu laptop o PC." });
      return;
    }

    if (!pingActivo) {
      setMensaje({ tipo: "error", texto: "No hay ningún Ping Remoto vigente para ti en este momento." });
      return;
    }

    if (codigoPingInput.trim().toUpperCase() !== pingActivo.codigo_ping.toUpperCase()) {
      setMensaje({ tipo: "error", texto: "El código del Ping Remoto no coincide." });
      return;
    }

    setLoading(true);
    try {
      const ahora = new Date();
      const expira = new Date(pingActivo.expira_en);
      const aTiempo = ahora <= expira;

      const { error } = await supabase.from("respuestas_ping").insert({
        ping_id: pingActivo.id,
        colaborador_id: colab.id,
        actividad_actual: actividadPing.trim(),
        respondido_en: ahora.toISOString(),
        a_tiempo: aTiempo,
      });

      if (error) throw new Error(error.message);

      setMensaje({
        tipo: "ok",
        texto: aTiempo
          ? "Ping Remoto respondido dentro del tiempo límite."
          : "Ping Remoto registrado fuera de tiempo.",
      });
      setCodigoPingInput("");
      setActividadPing("");
      setPingActivo(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al responder ping.";
      setMensaje({ tipo: "error", texto: msg });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-neutral-100 py-8 px-4">
      <div className="max-w-xl mx-auto bg-white rounded-2xl shadow-md border-t-4 border-t-red-700 border border-neutral-200 p-6">
        <div className="flex items-center justify-between border-b border-neutral-100 pb-4 mb-5">
          <div className="flex items-center gap-3">
            <img
              src="/1631354461608.jpg"
              alt="SIGMA Comunicaciones"
              className="h-12 w-auto object-contain rounded"
            />
            <div>
              <p className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider">
                Control Operativo
              </p>
              <p className="text-xs text-neutral-600 mt-0.5">
                {fechaHoy} •{" "}
                <span className="font-bold text-red-700">
                  {controlDiario?.modalidad_oficial || "PRESENCIAL"}
                </span>
              </p>
            </div>
          </div>
          <Link
            href="/gerencia"
            className="bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold px-3.5 py-2 rounded-lg transition"
          >
            Gerencia
          </Link>
        </div>

        {/* Banner de Ventana Temporal de Apertura */}
        {ventanaAperturaVigente && !esDispositivoMovil() && (
          <div className="mb-5 bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center justify-between">
            <div>
              <p className="text-xs font-extrabold text-emerald-900">
                Ventana de Ingreso Puntual Abierta
              </p>
              <p className="text-[11px] text-emerald-700 mt-0.5">
                Código vigente:{" "}
                <span className="font-mono font-extrabold bg-white px-2 py-0.5 rounded border border-emerald-300">
                  {controlDiario?.codigo_apertura_temp}
                </span>
              </p>
            </div>
            <div className="text-right">
              <span className="font-mono text-sm font-extrabold text-emerald-800">
                {Math.floor(segundosRestantesApertura / 60)}:
                {String(segundosRestantesApertura % 60).padStart(2, "0")}
              </span>
              <p className="text-[10px] text-emerald-600">restantes</p>
            </div>
          </div>
        )}

        {/* Botón para activar notificaciones de Windows/Chrome */}
        {typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission !== "granted" && (
            <div className="mb-4 flex justify-end">
              <button
                type="button"
                onClick={activarNotificaciones}
                className="text-xs font-semibold px-3 py-1.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 hover:bg-amber-200 transition"
              >
                🔔 Activar alertas de Ping en Windows/Chrome
              </button>
            </div>
          )}

        {/* Banner de Ping Sorpresa Activo */}
        {pingActivo && (
          <div className="mb-5 bg-orange-50 border border-orange-300 rounded-xl p-3.5 flex items-center justify-between">
            <div>
              <p className="text-xs font-extrabold text-orange-900">
                Ping Remoto Sorpresa Activo
              </p>
              <p className="text-[11px] text-orange-800 mt-0.5">
                Ingresa el código{" "}
                <span className="font-mono font-bold">{pingActivo.codigo_ping}</span> en la pestaña{" "}
                <strong>3. Ping Remoto</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab("ping")}
              className="bg-orange-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
            >
              Responder
            </button>
          </div>
        )}

        {/* Navegación de 3 pestañas */}
        <div className="grid grid-cols-3 gap-2 mb-6">
          <button
            type="button"
            onClick={() => {
              setTab("asistencia");
              setMensaje(null);
            }}
            className={`py-2.5 text-xs font-bold rounded-lg transition ${
              tab === "asistencia"
                ? "bg-red-700 text-white shadow-sm"
                : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
            }`}
          >
            1. Asistencia
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("entregables");
              setMensaje(null);
            }}
            className={`py-2.5 text-xs font-bold rounded-lg transition ${
              tab === "entregables"
                ? "bg-red-700 text-white shadow-sm"
                : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
            }`}
          >
            2. Entregables
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("ping");
              setMensaje(null);
            }}
            className={`py-2.5 text-xs font-bold rounded-lg transition relative ${
              tab === "ping"
                ? "bg-red-700 text-white shadow-sm"
                : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
            }`}
          >
            3. Ping Remoto
            {pingActivo && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-orange-500 rounded-full animate-ping" />
            )}
          </button>
        </div>

        {mensaje && (
          <div
            className={`mb-5 p-3.5 rounded-xl text-xs font-semibold border ${
              mensaje.tipo === "ok"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-red-50 text-red-800 border-red-200"
            }`}
          >
            {mensaje.texto}
          </div>
        )}

        {/* Identificación común con PIN personal */}
        <div className="space-y-4 mb-5">
          <div>
            <label className="block text-xs font-bold text-neutral-700 mb-1">Colaborador</label>
            <select
              value={colaboradorId}
              onChange={(e) => setColaboradorId(e.target.value)}
              className="w-full border border-neutral-300 rounded-lg px-3 py-2.5 text-sm text-neutral-900 bg-white focus:outline-none focus:border-red-700"
            >
              {colaboradores.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre} ({c.area})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Correo Corporativo
              </label>
              <input
                type="email"
                required
                placeholder="usuario@sigmacomunicaciones.com.pe"
                value={correoInput}
                onChange={(e) => setCorreoInput(e.target.value)}
                className="w-full border border-neutral-300 rounded-lg px-3 py-2.5 text-sm text-neutral-900 focus:outline-none focus:border-red-700"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                PIN Personal
              </label>
              <input
                type="password"
                maxLength={6}
                required
                placeholder="4 dígitos"
                value={pinPersonalInput}
                onChange={(e) => setPinPersonalInput(e.target.value)}
                className="w-full border border-neutral-300 rounded-lg px-3 py-2.5 text-sm text-center font-mono text-neutral-900 focus:outline-none focus:border-red-700"
              />
            </div>
          </div>
        </div>

        {/* PESTAÑA 1: ASISTENCIA */}
        {tab === "asistencia" && (
          <div className="space-y-5">
            {asistenciaHoy?.modalidad === "CAMPO" && !asistenciaHoy.hora_retorno_oficina && (
              <form
                onSubmit={registrarRetornoOficina}
                className="bg-neutral-900 text-white rounded-xl p-4 space-y-3"
              >
                <div>
                  <p className="text-xs font-extrabold">
                    ¿Regresaste de Campo a la Oficina de SIGMA?
                  </p>
                  <p className="text-[11px] text-neutral-300 mt-0.5">
                    Marcaste ingreso en Campo a las <strong>{asistenciaHoy.hora_registro}</strong>.
                    Ingresa el código de pizarra desde tu laptop en oficina para registrar tu
                    retorno.
                  </p>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Código Pizarra (Ej. SIGMA-01)"
                    value={codigoRetornoInput}
                    onChange={(e) => setCodigoRetornoInput(e.target.value)}
                    className="flex-1 border border-neutral-700 rounded-lg px-3 py-2 text-xs uppercase font-mono bg-white text-neutral-900"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="bg-red-700 hover:bg-red-800 text-white font-bold px-3.5 py-2 rounded-lg text-xs"
                  >
                    Registrar Retorno
                  </button>
                </div>
              </form>
            )}

            {asistenciaHoy?.hora_retorno_oficina && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-800 font-semibold">
                Ingreso en Campo ({asistenciaHoy.hora_registro}) • Retorno a Oficina registrado a
                las <strong>{asistenciaHoy.hora_retorno_oficina}</strong>.
              </div>
            )}

            {/* Tarjeta de Salida */}
            {asistenciaHoy && (
              <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold text-neutral-900">
                    Jornada de hoy ({asistenciaHoy.modalidad})
                  </p>
                  <p className="text-[11px] text-neutral-600 mt-0.5">
                    Ingreso: <strong>{asistenciaHoy.hora_registro}</strong>
                    {asistenciaHoy.hora_salida && (
                      <>
                        {" "}• Salida: <strong className="text-emerald-700">{asistenciaHoy.hora_salida}</strong>
                      </>
                    )}
                  </p>
                </div>
                {!asistenciaHoy.hora_salida ? (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={registrarSalida}
                    className="bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold px-3.5 py-2 rounded-lg shrink-0 disabled:opacity-50"
                  >
                    Registrar Salida
                  </button>
                ) : (
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded bg-emerald-100 text-emerald-800">
                    Salida OK
                  </span>
                )}
              </div>
            )}

            <form onSubmit={registrarAsistencia} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-neutral-700 mb-1">
                  Modalidad de Trabajo
                </label>
                <select
                  value={modalidad}
                  onChange={(e) =>
                    setModalidad(e.target.value as "PRESENCIAL" | "CAMPO" | "REMOTO")
                  }
                  className="w-full border border-neutral-300 rounded-lg px-3 py-2.5 text-sm text-neutral-900 bg-white focus:outline-none focus:border-red-700"
                >
                  <option value="PRESENCIAL">Presencial (Oficina - Código Pizarra)</option>
                  <option value="CAMPO">Campo / Visita a Cliente (GPS + Foto en Vivo)</option>
                  <option value="REMOTO">Remoto (Solo Laptop + Código Meet / Ventana)</option>
                </select>
              </div>

              {modalidad !== "CAMPO" ? (
                <div className="space-y-2">
                  {modalidad === "PRESENCIAL" &&
                    (controlDiario?.codigo_pizarra && controlDiario.codigo_pizarra !== "NO_APLICA" ? (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-[11px] font-semibold text-emerald-800">
                        Código de pizarra habilitado hoy por Gerencia. Míralo en la pizarra de
                        oficina e ingrésalo abajo.
                      </div>
                    ) : (
                      <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-[11px] font-semibold text-amber-800">
                        Gerencia aún no ha generado el código de pizarra para hoy ({fechaHoy}).
                      </div>
                    ))}
                  <div>
                    <label className="block text-xs font-bold text-neutral-700 mb-1">
                      {modalidad === "PRESENCIAL"
                        ? "Código de Pizarra o Ventana"
                        : "Código de Ventana o Meet"}
                    </label>
                    <input
                      type="text"
                      required
                      disabled={
                        modalidad === "PRESENCIAL" &&
                        (!controlDiario?.codigo_pizarra ||
                          controlDiario.codigo_pizarra === "NO_APLICA") &&
                        !ventanaAperturaVigente
                      }
                      placeholder="EJ. SIGMA-01"
                      value={codigoInput}
                      onChange={(e) => setCodigoInput(e.target.value)}
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2.5 text-sm uppercase font-mono focus:outline-none focus:border-red-700 disabled:bg-neutral-100 disabled:text-neutral-400"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3 bg-neutral-50 p-4 rounded-xl border border-neutral-200">
                  <div>
                    <button
                      type="button"
                      onClick={obtenerGPS}
                      className="w-full bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold py-2.5 rounded-lg"
                    >
                      {gpsCoords ? `GPS Capturado: ${gpsCoords}` : "1. Capturar Ubicación GPS en Vivo"}
                    </button>
                  </div>
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={manejarFotoCampo}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full bg-red-700 hover:bg-red-800 text-white text-xs font-bold py-2.5 rounded-lg"
                    >
                      {fotoFile ? "Foto Capturada (Cambiar)" : "2. Tomar Foto en Vivo (Cámara)"}
                    </button>
                    {fotoPreview && (
                      <img
                        src={fotoPreview}
                        alt="Vista previa campo"
                        className="mt-2 h-32 w-full object-cover rounded-lg border"
                      />
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-neutral-900 hover:bg-neutral-800 text-white font-bold py-3 rounded-xl text-sm transition disabled:opacity-50"
              >
                {loading ? "Registrando..." : "Registrar Ingreso"}
              </button>
            </form>
          </div>
        )}

        {/* PESTAÑA 2: ENTREGABLES */}
        {tab === "entregables" && (
          <form onSubmit={registrarEntregable} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-neutral-700 mb-1">
                  Bloque Horario
                </label>
                <select
                  value={bloque}
                  onChange={(e) => setBloque(e.target.value as "BLOQUE_1_13H" | "BLOQUE_2_18H")}
                  className="w-full border border-neutral-300 rounded-lg px-2.5 py-2 text-xs text-neutral-900 bg-white"
                >
                  <option value="BLOQUE_1_13H">Bloque 1 (Corte 1:00 PM)</option>
                  <option value="BLOQUE_2_18H">Bloque 2 (Cierre 6:00 PM)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-700 mb-1">
                  Tipo de Reporte
                </label>
                <select
                  value={tipoReporte}
                  onChange={(e) =>
                    setTipoReporte(
                      e.target.value as "AVANCE_EN_CURSO" | "EXCEL_DIARIO" | "ENTREGABLE_FINAL"
                    )
                  }
                  className="w-full border border-neutral-300 rounded-lg px-2.5 py-2 text-xs text-neutral-900 bg-white"
                >
                  <option value="AVANCE_EN_CURSO">Avance en Curso (Multi-día)</option>
                  <option value="EXCEL_DIARIO">Archivo / Excel Diario (NOC)</option>
                  <option value="ENTREGABLE_FINAL">Entregable / TDR Finalizado</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Cliente / Proyecto / Solicitante
              </label>
              <input
                type="text"
                required
                placeholder="Ej. Evento 16 / Encargo Leslie / Mun. Barranco"
                value={idOperacion}
                onChange={(e) => setIdOperacion(e.target.value)}
                className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm text-neutral-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                ¿Qué avanzaste o cerraste hoy?
              </label>
              <textarea
                rows={3}
                required
                placeholder="Ej. Edición TDR radio modelo AT700 por 12 meses / Preparación de equipos portafolio..."
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm text-neutral-900"
              />
            </div>

            <div className="bg-neutral-50 p-3.5 rounded-xl border border-neutral-200 space-y-3">
              <div>
                <label className="block text-xs font-bold text-neutral-700 mb-1">
                  Link de Drive, N° Cotización, Guía o Serie/IMEI
                </label>
                <input
                  type="text"
                  placeholder="https://drive.google.com/... o Cotiz. 045 / IMEI"
                  value={evidencia}
                  onChange={(e) => setEvidencia(e.target.value)}
                  className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-xs text-neutral-900 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-700 mb-1">
                  O adjuntar archivo directo (.doc, .docx, .xlsx, .pdf)
                </label>
                <input
                  type="file"
                  accept=".doc,.docx,.xls,.xlsx,.pdf,.png,.jpg,.jpeg"
                  onChange={(e) => setArchivoEntregable(e.target.files?.[0] || null)}
                  className="w-full text-xs text-neutral-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-red-50 file:text-red-700 hover:file:bg-red-100"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-red-700 hover:bg-red-800 text-white font-bold py-3 rounded-xl text-sm transition disabled:opacity-50"
            >
              {loading ? "Guardando reporte..." : "Registrar Micro-Entregable"}
            </button>
          </form>
        )}

        {/* PESTAÑA 3: PING REMOTO */}
        {tab === "ping" && (
          <form onSubmit={responderPing} className="space-y-4">
            {pingActivo ? (
              <div className="bg-orange-50 border border-orange-200 rounded-xl p-3.5 text-xs text-orange-900">
                <p className="font-bold">Ping Remoto Activo Detectado: {pingActivo.codigo_ping}</p>
                <p className="mt-1">
                  Expira a las:{" "}
                  <span className="font-mono font-bold">
                    {new Date(pingActivo.expira_en).toLocaleTimeString("es-PE", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </p>
              </div>
            ) : (
              <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3.5 text-xs text-neutral-600">
                No hay ningún Ping Remoto pendiente para tu usuario en este instante.
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Código del Ping
              </label>
              <input
                type="text"
                required
                placeholder="EJ. PING-443"
                value={codigoPingInput}
                onChange={(e) => setCodigoPingInput(e.target.value)}
                className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm uppercase font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                ¿Qué estás ejecutando ahora mismo?
              </label>
              <input
                type="text"
                required
                placeholder="Ej. Revisando TDR AT700 y enviando cuadro a Leslie"
                value={actividadPing}
                onChange={(e) => setActividadPing(e.target.value)}
                className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold py-3 rounded-xl text-sm transition disabled:opacity-50"
            >
              {loading ? "Enviando..." : "Confirmar Presencia Activa"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
