"use client";

import React, { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import Link from "next/link";

interface Colaborador {
  id: string;
  nombre: string;
  correo: string;
  area: string;
  tipo_jornada: string;
  hora_entrada_limite: string;
}

interface Asistencia {
  id: string;
  fecha?: string;
  colaborador_id: string;
  modalidad: string;
  hora_registro: string;
  hora_retorno_oficina?: string | null;
  hora_salida?: string | null;
  estado_puntualidad: string;
  gps_lat_lng: string | null;
  foto_url: string | null;
  minutos_inactivo?: number;
  ultima_actividad?: string | null;
}

interface Entregable {
  id: string;
  fecha?: string;
  colaborador_id: string;
  bloque: string;
  tipo_reporte?: string;
  id_operacion: string;
  descripcion: string;
  evidencia: string;
  archivo_url?: string | null;
  hora_registro: string;
}

interface PingRemoto {
  id: string;
  codigo_ping: string;
  creado_en: string;
  visible_desde?: string;
  expira_en: string;
  colaborador_id?: string | null;
}

interface RespuestaPing {
  id: string;
  ping_id: string;
  colaborador_id: string;
  actividad_actual: string;
  respondido_en: string;
  a_tiempo: boolean;
}

const MODALIDADES_EXCEPCION = ["VACACIONES", "DESCANSO_MEDICO", "JUSTIFICADO"];

export default function PanelGerencia() {
  const [autenticado, setAutenticado] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [validandoPin, setValidandoPin] = useState(false);

  const [tab, setTab] = useState<"dashboard" | "operacion">("dashboard");
  const [filtroTabla, setFiltroTabla] = useState<"todos" | "ausentes" | "alertas">("todos");

  const hoyISO = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const [fechaSeleccionada, setFechaSeleccionada] = useState(hoyISO);
  const [rangoInicio, setRangoInicio] = useState(hoyISO.slice(0, 8) + "01");
  const [rangoFin, setRangoFin] = useState(hoyISO);
  const [exportandoRango, setExportandoRango] = useState(false);

  const [modalidadOficial, setModalidadOficial] = useState("PRESENCIAL");
  const [codigoPizarraInput, setCodigoPizarraInput] = useState("");
  const [codigoPizarraActivo, setCodigoPizarraActivo] = useState("");
  const [horaGuardadoCodigo, setHoraGuardadoCodigo] = useState<string | null>(null);
  const [ipOficina, setIpOficina] = useState<string>("");
  const [codigoAperturaTemp, setCodigoAperturaTemp] = useState<string | null>(null);
  const [aperturaExpiraEn, setAperturaExpiraEn] = useState<string | null>(null);
  const [pingsAutoActivos, setPingsAutoActivos] = useState<boolean>(false);

  const [colaboradores, setColaboradores] = useState<Colaborador[]>([]);
  const [asistencias, setAsistencias] = useState<Asistencia[]>([]);
  const [entregables, setEntregables] = useState<Entregable[]>([]);
  const [pings, setPings] = useState<PingRemoto[]>([]);
  const [respuestasPing, setRespuestasPing] = useState<RespuestaPing[]>([]);

  const [colaboradorExpandido, setColaboradorExpandido] = useState<string | null>(null);
  const [msgStatus, setMsgStatus] = useState("");

  useEffect(() => {
    if (autenticado) {
      cargarTablero();
    }
  }, [autenticado, fechaSeleccionada]);

  async function verificarPin(e: React.FormEvent) {
    e.preventDefault();
    setPinError("");
    setValidandoPin(true);
    try {
      const res = await fetch("/api/ip/validar-gerencia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinInput.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setAutenticado(true);
        setPinError("");
      } else {
        setPinError(data.error || "PIN incorrecto.");
      }
    } catch {
      setPinError("Error de conexión al validar el PIN.");
    } finally {
      setValidandoPin(false);
    }
  }

  async function cargarTablero() {
    const { data: cols } = await supabase
      .from("colaboradores")
      .select("*")
      .eq("activo", true)
      .order("nombre", { ascending: true });
    if (cols) setColaboradores(cols);

    const { data: ctrl } = await supabase
      .from("control_diario")
      .select("*")
      .eq("fecha", fechaSeleccionada)
      .maybeSingle();

    if (ctrl) {
      setModalidadOficial(ctrl.modalidad_oficial);
      setCodigoPizarraActivo(ctrl.codigo_pizarra || "");
      setIpOficina(ctrl.ip_oficina || "");
      setCodigoAperturaTemp(ctrl.codigo_apertura_temp || null);
      setAperturaExpiraEn(ctrl.apertura_expira_en || null);
      setPingsAutoActivos(Boolean(ctrl.pings_auto_activos));

      if (ctrl.actualizado_en) {
        setHoraGuardadoCodigo(
          new Date(ctrl.actualizado_en).toLocaleTimeString("es-PE", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
            timeZone: "America/Lima",
          })
        );
      } else {
        setHoraGuardadoCodigo(null);
      }
    } else {
      setCodigoPizarraActivo("");
      setHoraGuardadoCodigo(null);
      setIpOficina("");
      setCodigoAperturaTemp(null);
      setAperturaExpiraEn(null);
      setPingsAutoActivos(false);
    }

    const { data: asis } = await supabase
      .from("asistencias")
      .select("*")
      .eq("fecha", fechaSeleccionada);
    if (asis) setAsistencias(asis);

    const { data: ents } = await supabase
      .from("entregables")
      .select("*")
      .eq("fecha", fechaSeleccionada)
      .order("hora_registro", { ascending: true });
    if (ents) setEntregables(ents);

    const { data: pingsData } = await supabase
      .from("pings_remotos")
      .select("*")
      .eq("fecha", fechaSeleccionada)
      .order("creado_en", { ascending: false });
    if (pingsData) {
      setPings(pingsData);
      const pingIds = pingsData.map((p) => p.id);
      if (pingIds.length > 0) {
        const { data: respData } = await supabase
          .from("respuestas_ping")
          .select("*")
          .in("ping_id", pingIds)
          .order("respondido_en", { ascending: false });
        if (respData) setRespuestasPing(respData);
      } else {
        setRespuestasPing([]);
      }
    }
  }

  async function guardarControlDiario(e: React.FormEvent) {
    e.preventDefault();
    setMsgStatus("");

    const codigoFinal =
      modalidadOficial === "REMOTO"
        ? "NO_APLICA"
        : codigoPizarraInput.trim().toUpperCase() || codigoPizarraActivo || "SIGMA-01";

    const ahoraISO = new Date().toISOString();

    const { error } = await supabase.from("control_diario").upsert(
      {
        fecha: fechaSeleccionada,
        modalidad_oficial: modalidadOficial,
        codigo_pizarra: codigoFinal,
        ip_oficina: ipOficina || null,
        actualizado_en: ahoraISO,
        ...(modalidadOficial === "PRESENCIAL"
          ? { codigo_apertura_temp: null, apertura_expira_en: null }
          : {}),
      },
      { onConflict: "fecha" }
    );

    if (error) {
      setMsgStatus("Error: " + error.message);
    } else {
      const horaActual = new Date(ahoraISO).toLocaleTimeString("es-PE", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
        timeZone: "America/Lima",
      });
      setCodigoPizarraActivo(codigoFinal);
      setCodigoPizarraInput("");
      setHoraGuardadoCodigo(horaActual);
      if (modalidadOficial === "PRESENCIAL") {
        setCodigoAperturaTemp(null);
        setAperturaExpiraEn(null);
      }
      setMsgStatus(
        modalidadOficial === "REMOTO"
          ? "Día configurado como REMOTO (código físico deshabilitado para evitar uso por AnyDesk)."
          : `Control diario guardado: ${codigoFinal} (${fechaSeleccionada} a las ${horaActual}).`
      );
    }
  }

  async function fijarIpOficinaActual() {
    setMsgStatus("");
    try {
      const res = await fetch("/api/ip");
      const data = await res.json();
      const ipDetectada = data.ip;

      if (!ipDetectada || ipDetectada === "DESCONOCIDA") {
        setMsgStatus("No se pudo detectar tu IP pública actual.");
        return;
      }

      const { error } = await supabase.from("control_diario").upsert(
        {
          fecha: fechaSeleccionada,
          modalidad_oficial: modalidadOficial,
          codigo_pizarra:
            modalidadOficial === "REMOTO" ? "NO_APLICA" : codigoPizarraActivo || "SIGMA-01",
          ip_oficina: ipDetectada,
        },
        { onConflict: "fecha" }
      );

      if (error) {
        setMsgStatus("Error al guardar IP: " + error.message);
      } else {
        setIpOficina(ipDetectada);
        setMsgStatus(
          `IP de Oficina fijada hoy: ${ipDetectada}. Solo quienes estén en esta red podrán marcar PRESENCIAL.`
        );
      }
    } catch {
      setMsgStatus("Error de conexión al consultar la IP.");
    }
  }

  async function abrirVentanaIngresoTemporal() {
    setMsgStatus("");
    const randomNum = Math.floor(100 + Math.random() * 900);
    const code = `IN-${randomNum}`;
    const ahora = new Date();
    const expira = new Date(ahora.getTime() + 10 * 60000);

    const { error } = await supabase.from("control_diario").upsert(
      {
        fecha: fechaSeleccionada,
        modalidad_oficial: modalidadOficial,
        codigo_pizarra:
          modalidadOficial === "REMOTO" ? "NO_APLICA" : codigoPizarraActivo || "SIGMA-01",
        ip_oficina: ipOficina || null,
        codigo_apertura_temp: code,
        apertura_expira_en: expira.toISOString(),
      },
      { onConflict: "fecha" }
    );

    if (error) {
      setMsgStatus("Error al abrir ventana: " + error.message);
    } else {
      setCodigoAperturaTemp(code);
      setAperturaExpiraEn(expira.toISOString());
      setMsgStatus(`Ventana de ingreso abierta por 10 min. Código visible en pantalla: ${code}`);
    }
  }

  async function programarPingsAleatoriosEscalonados() {
    setMsgStatus("");
    if (colaboradores.length === 0) return;

    const ahora = new Date();
    const inserts = colaboradores.map((c) => {
      const offsetMinutos = Math.floor(1 + Math.random() * 20);
      const visibleDesde = new Date(ahora.getTime() + offsetMinutos * 60000);
      const expiraEn = new Date(visibleDesde.getTime() + 7 * 60000);
      const code = `P-${Math.floor(100 + Math.random() * 900)}`;

      return {
        fecha: fechaSeleccionada,
        colaborador_id: c.id,
        codigo_ping: code,
        creado_en: ahora.toISOString(),
        visible_desde: visibleDesde.toISOString(),
        expira_en: expiraEn.toISOString(),
      };
    });

    const { error: pingErr } = await supabase.from("pings_remotos").insert(inserts);
    if (pingErr) {
      setMsgStatus("Error programando pings: " + pingErr.message);
      return;
    }

    await supabase.from("control_diario").upsert(
      {
        fecha: fechaSeleccionada,
        modalidad_oficial: modalidadOficial,
        codigo_pizarra:
          modalidadOficial === "REMOTO" ? "NO_APLICA" : codigoPizarraActivo || "SIGMA-01",
        ip_oficina: ipOficina || null,
        pings_auto_activos: true,
      },
      { onConflict: "fecha" }
    );

    setPingsAutoActivos(true);
    setMsgStatus(
      `Ronda aleatoria programada: ${colaboradores.length} pings individuales con desfase escalonado (ventana de 7 min c/u).`
    );
    cargarTablero();
  }

  async function lanzarPingInmediatoGlobal() {
    setMsgStatus("");
    const randomNum = Math.floor(100 + Math.random() * 900);
    const codigoPing = `PING-${randomNum}`;
    const ahora = new Date();
    const expira = new Date(ahora.getTime() + 10 * 60000);

    const { error } = await supabase.from("pings_remotos").insert({
      fecha: fechaSeleccionada,
      colaborador_id: null,
      codigo_ping: codigoPing,
      creado_en: ahora.toISOString(),
      visible_desde: ahora.toISOString(),
      expira_en: expira.toISOString(),
    });

    if (error) {
      setMsgStatus("Error al lanzar ping: " + error.message);
    } else {
      setMsgStatus(`Ping global lanzado ahora: ${codigoPing} (válido por 10 minutos).`);
      cargarTablero();
    }
  }

  async function registrarExcepcion(
    colabId: string,
    nombre: string,
    tipo: "VACACIONES" | "DESCANSO_MEDICO" | "JUSTIFICADO"
  ) {
    setMsgStatus("");
    const { error } = await supabase.from("asistencias").insert({
      fecha: fechaSeleccionada,
      colaborador_id: colabId,
      modalidad: tipo,
      hora_registro: "00:00:00",
      estado_puntualidad: "JUSTIFICADO",
      codigo_usado: "GERENCIA",
      ultima_actividad: new Date().toISOString(),
      minutos_inactivo: 0,
    });

    if (error) {
      setMsgStatus("Error al registrar excepción: " + error.message);
    } else {
      setMsgStatus(`${nombre} marcado como ${tipo.replace("_", " ")} para ${fechaSeleccionada}.`);
      cargarTablero();
    }
  }

  function evaluarSemaforo(colab: Colaborador, asis?: Asistencia, entsColab: Entregable[] = []) {
    if (!asis) {
      return { badge: "Ausente", color: "bg-red-50 text-red-700 border-red-200" };
    }

    if (MODALIDADES_EXCEPCION.includes(asis.modalidad)) {
      return {
        badge: asis.modalidad.replace("_", " "),
        color: "bg-blue-50 text-blue-700 border-blue-200",
      };
    }

    const ahoraLima = new Date().toLocaleTimeString("en-GB", {
      timeZone: "America/Lima",
      hour12: false,
    });
    const esHoy =
      fechaSeleccionada === new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });

    const b1 = entsColab.filter((e) => e.bloque === "BLOQUE_1_13H");
    const b2 = entsColab.filter((e) => e.bloque === "BLOQUE_2_18H");
    const esMedioTiempo = colab.tipo_jornada === "MEDIO_TIEMPO";

    if (!esHoy || ahoraLima >= "18:30:00") {
      if (b1.length === 0 || (!esMedioTiempo && b2.length === 0)) {
        return {
          badge: "Día Observado (Falta corte)",
          color: "bg-rose-100 text-rose-800 border-rose-300",
        };
      }
    }

    if (entsColab.length === 0) {
      return {
        badge: "Asistió sin producción",
        color: "bg-amber-50 text-amber-800 border-amber-200",
      };
    }

    return {
      badge: "Cumplió / Activo",
      color: "bg-emerald-50 text-emerald-800 border-emerald-200",
    };
  }

  function exportarCSV() {
    const headers = [
      "Fecha",
      "Colaborador",
      "Area",
      "Jornada",
      "Modalidad",
      "Hora Ingreso",
      "Hora Salida",
      "Retorno Oficina",
      "Puntualidad",
      "Max Minutos Inactivo",
      "Entregables Bloque 1",
      "Entregables Bloque 2",
      "Estado Semaforo",
      "Detalle Entregables",
    ];

    const rows = colaboradores.map((c) => {
      const asis = asistencias.find((a) => a.colaborador_id === c.id);
      const ents = entregables.filter((e) => e.colaborador_id === c.id);
      const b1 = ents.filter((e) => e.bloque === "BLOQUE_1_13H").length;
      const b2 = ents.filter((e) => e.bloque === "BLOQUE_2_18H").length;
      const sem = evaluarSemaforo(c, asis, ents).badge;
      const detalle = ents
        .map((e) => `[${e.hora_registro}] ${e.id_operacion}: ${e.descripcion} (${e.evidencia})`)
        .join(" | ");

      return [
        fechaSeleccionada,
        c.nombre,
        c.area,
        c.tipo_jornada,
        asis?.modalidad || "AUSENTE",
        asis?.hora_registro || "-",
        asis?.hora_salida || "-",
        asis?.hora_retorno_oficina || "-",
        asis?.estado_puntualidad || "-",
        asis?.minutos_inactivo ?? 0,
        b1,
        b2,
        sem,
        `"${detalle.replace(/"/g, '""')}"`,
      ].join(";");
    });

    const csvContent =
      "data:text/csv;charset=utf-8,\uFEFFsep=;\n" + [headers.join(";"), ...rows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `SIGMA_Control_${fechaSeleccionada}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async function exportarCSVRango() {
    if (!rangoInicio || !rangoFin) return;
    setExportandoRango(true);
    setMsgStatus("");
    try {
      const { data: asisRango } = await supabase
        .from("asistencias")
        .select("*")
        .gte("fecha", rangoInicio)
        .lte("fecha", rangoFin)
        .order("fecha", { ascending: true });

      const { data: entsRango } = await supabase
        .from("entregables")
        .select("*")
        .gte("fecha", rangoInicio)
        .lte("fecha", rangoFin)
        .order("fecha", { ascending: true });

      const headers = [
        "Fecha",
        "Colaborador",
        "Area",
        "Modalidad",
        "Hora Ingreso",
        "Hora Salida",
        "Retorno Oficina",
        "Puntualidad",
        "Entregables Totales",
        "Bloque 1",
        "Bloque 2",
      ];

      const rows = (asisRango || []).map((a) => {
        const c = colaboradores.find((col) => col.id === a.colaborador_id);
        const ents = (entsRango || []).filter(
          (e) => e.colaborador_id === a.colaborador_id && e.fecha === a.fecha
        );
        const b1 = ents.filter((e) => e.bloque === "BLOQUE_1_13H").length;
        const b2 = ents.filter((e) => e.bloque === "BLOQUE_2_18H").length;

        return [
          a.fecha || "-",
          c?.nombre || "Desconocido",
          c?.area || "-",
          a.modalidad,
          a.hora_registro || "-",
          a.hora_salida || "-",
          a.hora_retorno_oficina || "-",
          a.estado_puntualidad || "-",
          ents.length,
          b1,
          b2,
        ].join(";");
      });

      const csvContent =
        "data:text/csv;charset=utf-8,\uFEFFsep=;\n" + [headers.join(";"), ...rows].join("\n");
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `SIGMA_Mensual_${rangoInicio}_a_${rangoFin}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setMsgStatus(`Reporte descargado (${rangoInicio} a ${rangoFin}).`);
    } catch {
      setMsgStatus("Error al exportar rango de fechas.");
    } finally {
      setExportandoRango(false);
    }
  }

  if (!autenticado) {
    return (
      <div className="min-h-screen bg-neutral-900 flex items-center justify-center p-4">
        <form
          onSubmit={verificarPin}
          className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-xl border-t-4 border-t-red-700 space-y-4"
        >
          <div className="flex justify-center">
            <img src="/1631354461608.jpg" alt="SIGMA Comunicaciones" className="h-14 w-auto object-contain" />
          </div>
          <h1 className="text-center text-sm font-extrabold text-neutral-800 uppercase tracking-wider">
            Acceso Gerencia
          </h1>
          <input
            type="password"
            placeholder="Ingresa PIN operativo"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            className="w-full border border-neutral-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-red-700"
          />
          {pinError && <p className="text-xs text-red-700 font-semibold">{pinError}</p>}
          <button
            type="submit"
            disabled={validandoPin}
            className="w-full bg-red-700 hover:bg-red-800 text-white font-bold py-2.5 rounded-lg text-sm disabled:opacity-50"
          >
            {validandoPin ? "Validando..." : "Ingresar al Dashboard"}
          </button>
          <Link href="/" className="block text-center text-xs text-neutral-500 hover:underline">
            Volver al Portal Colaborador
          </Link>
        </form>
      </div>
    );
  }

  const mostrarVentanaTemporal = modalidadOficial !== "PRESENCIAL";

  // --- Cálculos para el Dashboard Visual ---
  const totalColabs = colaboradores.length;
  const asistenciasExcepcion = asistencias.filter((a) =>
    MODALIDADES_EXCEPCION.includes(a.modalidad)
  );
  const asistenciasLaborales = asistencias.filter(
    (a) => !MODALIDADES_EXCEPCION.includes(a.modalidad)
  );
  const baseAsistencia = Math.max(0, totalColabs - asistenciasExcepcion.length);
  const totalPresentes = asistenciasLaborales.length;
  const totalPuntuales = asistenciasLaborales.filter((a) => a.estado_puntualidad === "PUNTUAL").length;
  const totalTardanzas = asistenciasLaborales.filter((a) => a.estado_puntualidad !== "PUNTUAL").length;
  const totalAusentes = Math.max(0, baseAsistencia - totalPresentes);

  const countPresencial = asistenciasLaborales.filter((a) => a.modalidad === "PRESENCIAL").length;
  const countCampo = asistenciasLaborales.filter((a) => a.modalidad === "CAMPO").length;
  const countRemoto = asistenciasLaborales.filter((a) => a.modalidad === "REMOTO").length;

  const colabsConB1 = new Set(
    entregables.filter((e) => e.bloque === "BLOQUE_1_13H").map((e) => e.colaborador_id)
  ).size;
  const colabsConB2 = new Set(
    entregables.filter((e) => e.bloque === "BLOQUE_2_18H").map((e) => e.colaborador_id)
  ).size;

  const pingsATiempo = respuestasPing.filter((r) => r.a_tiempo).length;
  const pingsTarde = respuestasPing.filter((r) => !r.a_tiempo).length;

  const areasUnicas = Array.from(new Set(colaboradores.map((c) => c.area))).sort();
  const resumenPorArea = areasUnicas.map((area) => {
    const delArea = colaboradores.filter((c) => c.area === area);
    const conEntregable = delArea.filter((c) =>
      entregables.some((e) => e.colaborador_id === c.id)
    ).length;
    const porcentaje =
      delArea.length > 0 ? Math.round((conEntregable / delArea.length) * 100) : 0;
    return {
      area,
      total: delArea.length,
      conEntregable,
      porcentaje,
    };
  });

  const pctAsistencia = baseAsistencia > 0 ? Math.round((totalPresentes / baseAsistencia) * 100) : 100;
  const pctPuntualidad = totalPresentes > 0 ? Math.round((totalPuntuales / totalPresentes) * 100) : 0;

  const colaboradoresFiltrados = colaboradores.filter((c) => {
    const asis = asistencias.find((a) => a.colaborador_id === c.id);
    const ents = entregables.filter((e) => e.colaborador_id === c.id);
    const sem = evaluarSemaforo(c, asis, ents).badge;
    if (filtroTabla === "ausentes") return !asis;
    if (filtroTabla === "alertas")
      return sem !== "Cumplió / Activo" && !MODALIDADES_EXCEPCION.includes(asis?.modalidad || "");
    return true;
  });

  return (
    <div className="min-h-screen bg-neutral-100 p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Cabecera */}
        <div className="bg-white rounded-2xl p-5 shadow-sm border-t-4 border-t-red-700 border border-neutral-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/1631354461608.jpg"
              alt="SIGMA Comunicaciones"
              className="h-12 w-auto object-contain"
            />
            <div>
              <h1 className="text-lg font-extrabold text-neutral-900">Dashboard Operativo</h1>
              <p className="text-xs text-neutral-500">
                Control de asistencia, bloques 1:00 PM / 6:00 PM y auditoría en vivo
              </p>
              <p className="text-xs font-bold text-red-700 mt-0.5">
                Fecha seleccionada: {fechaSeleccionada}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="date"
              value={fechaSeleccionada}
              onChange={(e) => setFechaSeleccionada(e.target.value)}
              className="border border-neutral-300 rounded-lg px-3 py-2 text-xs font-semibold"
            />
            <button
              onClick={exportarCSV}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg"
            >
              Exportar Día
            </button>
            <button
              onClick={cargarTablero}
              className="bg-neutral-200 hover:bg-neutral-300 text-neutral-800 text-xs font-bold px-3 py-2 rounded-lg"
            >
              Actualizar
            </button>
            <Link href="/" className="bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold px-3.5 py-2 rounded-lg">
              Portal Colaborador
            </Link>
          </div>
        </div>

        {/* Selector de 2 Pestañas + Exportador Mensual */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="bg-white rounded-xl p-1.5 shadow-sm border border-neutral-200 grid grid-cols-2 gap-1.5 w-full sm:w-auto sm:min-w-[360px]">
            <button
              type="button"
              onClick={() => setTab("dashboard")}
              className={`py-2 px-3 rounded-lg text-xs font-extrabold transition ${
                tab === "dashboard"
                  ? "bg-red-700 text-white shadow-sm"
                  : "text-neutral-600 hover:bg-neutral-100"
              }`}
            >
              📊 Resumen / Dashboard
            </button>
            <button
              type="button"
              onClick={() => setTab("operacion")}
              className={`py-2 px-3 rounded-lg text-xs font-extrabold transition ${
                tab === "operacion"
                  ? "bg-red-700 text-white shadow-sm"
                  : "text-neutral-600 hover:bg-neutral-100"
              }`}
            >
              ⚙️ Operación / Tabla
            </button>
          </div>

          <div className="bg-white rounded-xl px-3 py-2 shadow-sm border border-neutral-200 flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold text-neutral-600">Reporte Rango:</span>
            <input
              type="date"
              value={rangoInicio}
              onChange={(e) => setRangoInicio(e.target.value)}
              className="border border-neutral-300 rounded px-2 py-1 text-[11px]"
            />
            <span className="text-[11px] text-neutral-400">a</span>
            <input
              type="date"
              value={rangoFin}
              onChange={(e) => setRangoFin(e.target.value)}
              className="border border-neutral-300 rounded px-2 py-1 text-[11px]"
            />
            <button
              type="button"
              disabled={exportandoRango}
              onClick={exportarCSVRango}
              className="bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg disabled:opacity-50"
            >
              {exportandoRango ? "Generando..." : "Excel Mensual"}
            </button>
          </div>
        </div>

        {msgStatus && (
          <div className="bg-neutral-900 text-white text-xs font-bold px-4 py-3 rounded-xl">
            {msgStatus}
          </div>
        )}

        {/* PESTAÑA 1: RESUMEN / DASHBOARD */}
        {tab === "dashboard" && (
          <div className="space-y-5">
            {/* Tarjetas KPI del Día */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-neutral-200">
                <p className="text-[11px] font-bold uppercase text-neutral-500">Asistencia Hoy</p>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="text-2xl font-extrabold text-neutral-900">
                    {totalPresentes}/{baseAsistencia}
                  </span>
                  <span className="text-xs font-bold text-emerald-700">{pctAsistencia}%</span>
                </div>
                <div className="w-full bg-neutral-100 h-2 rounded-full mt-2 overflow-hidden">
                  <div
                    className="bg-emerald-600 h-2 rounded-full transition-all"
                    style={{ width: `${pctAsistencia}%` }}
                  />
                </div>
                <p className="text-[11px] text-neutral-500 mt-1.5">
                  Ausentes: {totalAusentes}
                  {asistenciasExcepcion.length > 0 && ` • Excepción: ${asistenciasExcepcion.length}`}
                </p>
              </div>

              <div className="bg-white rounded-2xl p-4 shadow-sm border border-neutral-200">
                <p className="text-[11px] font-bold uppercase text-neutral-500">Puntualidad</p>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="text-2xl font-extrabold text-neutral-900">
                    {totalPuntuales}
                  </span>
                  <span className="text-xs font-bold text-emerald-700">{pctPuntualidad}%</span>
                </div>
                <div className="w-full bg-neutral-100 h-2 rounded-full mt-2 overflow-hidden">
                  <div
                    className="bg-emerald-500 h-2 rounded-full transition-all"
                    style={{ width: `${pctPuntualidad}%` }}
                  />
                </div>
                <p className="text-[11px] text-neutral-500 mt-1.5">
                  Tardanzas: <span className="font-bold text-red-700">{totalTardanzas}</span>
                </p>
              </div>

              <div className="bg-white rounded-2xl p-4 shadow-sm border border-neutral-200">
                <p className="text-[11px] font-bold uppercase text-neutral-500">Entregables</p>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="text-2xl font-extrabold text-neutral-900">{entregables.length}</span>
                  <span className="text-[11px] font-bold text-red-700">reportes</span>
                </div>
                <div className="flex justify-between text-[11px] text-neutral-600 mt-2.5 pt-2 border-t border-neutral-100">
                  <span>
                    B1 (1PM): <strong className="text-neutral-900">{colabsConB1}</strong> colabs
                  </span>
                  <span>
                    B2 (6PM): <strong className="text-neutral-900">{colabsConB2}</strong> colabs
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-4 shadow-sm border border-neutral-200">
                <p className="text-[11px] font-bold uppercase text-neutral-500">Pings Remotos</p>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="text-2xl font-extrabold text-orange-600">
                    {respuestasPing.length}
                  </span>
                  <span className="text-[11px] font-bold text-neutral-500">
                    de {pings.length} emitidos
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-neutral-600 mt-2.5 pt-2 border-t border-neutral-100">
                  <span className="text-emerald-700 font-semibold">OK: {pingsATiempo}</span>
                  <span className="text-amber-700 font-semibold">Tarde: {pingsTarde}</span>
                </div>
              </div>
            </div>

            {/* Gráficos en Barras: Cumplimiento por Área (2 cols) + Modalidades */}
            <div className="grid md:grid-cols-2 gap-5">
              <div className="bg-white rounded-2xl p-5 shadow-sm border border-neutral-200 space-y-3">
                <h2 className="text-sm font-extrabold text-neutral-900">
                  Cumplimiento de Entregables por Área
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">
                  {resumenPorArea.map((item) => (
                    <div key={item.area}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-bold text-neutral-700 truncate pr-1">{item.area}</span>
                        <span className="text-neutral-500 font-semibold shrink-0">
                          {item.conEntregable}/{item.total} ({item.porcentaje}%)
                        </span>
                      </div>
                      <div className="w-full bg-neutral-100 h-2 rounded-full overflow-hidden">
                        <div
                          className={`h-2 rounded-full transition-all ${
                            item.porcentaje >= 80
                              ? "bg-emerald-600"
                              : item.porcentaje >= 40
                              ? "bg-amber-500"
                              : "bg-red-600"
                          }`}
                          style={{ width: `${item.porcentaje}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-2xl p-5 shadow-sm border border-neutral-200 space-y-3">
                <h2 className="text-sm font-extrabold text-neutral-900">Distribución por Modalidad</h2>
                <div className="space-y-3">
                  {[
                    { label: "Presencial (Oficina)", count: countPresencial, color: "bg-emerald-600" },
                    { label: "Campo / Visita", count: countCampo, color: "bg-red-700" },
                    { label: "Remoto", count: countRemoto, color: "bg-orange-500" },
                    { label: "Vacaciones / Permiso / DM", count: asistenciasExcepcion.length, color: "bg-blue-500" },
                    { label: "Sin registro (Ausente)", count: totalAusentes, color: "bg-neutral-300" },
                  ].map((m) => {
                    const pct = totalColabs > 0 ? Math.round((m.count / totalColabs) * 100) : 0;
                    return (
                      <div key={m.label}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="font-semibold text-neutral-700">{m.label}</span>
                          <span className="font-bold text-neutral-900">
                            {m.count} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full bg-neutral-100 h-2.5 rounded-full overflow-hidden">
                          <div
                            className={`${m.color} h-2.5 rounded-full transition-all`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Feed en vivo de Respuestas de Pings */}
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-neutral-200 space-y-3">
              <h2 className="text-sm font-extrabold text-neutral-900">
                Respuestas de Pings Recibidas Hoy ({respuestasPing.length})
              </h2>
              {respuestasPing.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Aún nadie ha respondido un Ping Remoto en esta fecha.
                </p>
              ) : (
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pr-1">
                  {respuestasPing.map((r) => {
                    const colab = colaboradores.find((c) => c.id === r.colaborador_id);
                    const horaResp = new Date(r.respondido_en).toLocaleTimeString("es-PE", {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                      hour12: false,
                      timeZone: "America/Lima",
                    });
                    return (
                      <div
                        key={r.id}
                        className="bg-orange-50/70 border border-orange-200 rounded-xl p-3 text-xs flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-neutral-900 truncate">
                            {colab?.nombre || "Colaborador"}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                              r.a_tiempo
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {r.a_tiempo ? "A tiempo" : "Tarde"} • {horaResp}
                          </span>
                        </div>
                        <p className="text-neutral-700">{r.actividad_actual}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* PESTAÑA 2: OPERACIÓN / TABLA */}
        {tab === "operacion" && (
          <div className="space-y-5">
            {/* Controles superiores */}
            <div className="grid md:grid-cols-2 gap-5">
              <form onSubmit={guardarControlDiario} className="bg-white rounded-2xl p-5 shadow-sm border border-neutral-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-neutral-900">Configuración del Día (Apertura 8:30 AM)</h2>
                  <button
                    type="button"
                    onClick={fijarIpOficinaActual}
                    className="text-[11px] bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-bold px-2.5 py-1 rounded-lg border border-neutral-300"
                  >
                    {ipOficina ? `IP Oficina: ${ipOficina}` : "Fijar IP de Oficina"}
                  </button>
                </div>

                {codigoPizarraActivo && codigoPizarraActivo !== "NO_APLICA" ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-emerald-700">
                        Código Pizarra Activo ({fechaSeleccionada})
                      </p>
                      <p className="text-sm font-extrabold text-emerald-900 font-mono mt-0.5">
                        {codigoPizarraActivo}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="inline-block bg-emerald-600 text-white text-[10px] font-bold px-2 py-0.5 rounded">
                        {modalidadOficial}
                      </span>
                      {horaGuardadoCodigo && (
                        <p className="text-[10px] text-emerald-700 font-semibold mt-1">
                          Guardado: {horaGuardadoCodigo}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-[11px] font-semibold text-amber-800">
                    {modalidadOficial === "REMOTO"
                      ? `Día configurado como REMOTO (${fechaSeleccionada}). Código físico deshabilitado.`
                      : `Aún no hay código de pizarra guardado para ${fechaSeleccionada}.`}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-neutral-600 mb-1">Modalidad Oficial</label>
                    <select
                      value={modalidadOficial}
                      onChange={(e) => setModalidadOficial(e.target.value)}
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-xs font-semibold"
                    >
                      <option value="PRESENCIAL">PRESENCIAL (Oficina)</option>
                      <option value="REMOTO">REMOTO (Meet / Casa)</option>
                      <option value="HIBRIDO">HÍBRIDO / CAMPO</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-neutral-600 mb-1">
                      Nuevo Código Pizarra
                    </label>
                    <input
                      type="text"
                      disabled={modalidadOficial === "REMOTO"}
                      placeholder={modalidadOficial === "REMOTO" ? "NO_APLICA" : "EJ. SIGMA-02"}
                      value={modalidadOficial === "REMOTO" ? "NO_APLICA" : codigoPizarraInput}
                      onChange={(e) => setCodigoPizarraInput(e.target.value)}
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-xs font-mono uppercase disabled:bg-neutral-100"
                    />
                  </div>
                </div>

                <div className={mostrarVentanaTemporal ? "grid grid-cols-2 gap-2" : ""}>
                  <button
                    type="submit"
                    className={`${
                      mostrarVentanaTemporal ? "" : "w-full"
                    } bg-red-700 hover:bg-red-800 text-white font-bold py-2.5 rounded-xl text-xs`}
                  >
                    Guardar Modalidad
                  </button>
                  {mostrarVentanaTemporal && (
                    <button
                      type="button"
                      onClick={abrirVentanaIngresoTemporal}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-xs"
                    >
                      Abrir Ventana Ingreso (10m)
                    </button>
                  )}
                </div>

                {mostrarVentanaTemporal && codigoAperturaTemp && aperturaExpiraEn && (
                  <p className="text-[11px] text-emerald-700 font-semibold">
                    Último código temporal: <span className="font-mono">{codigoAperturaTemp}</span> (expira{" "}
                    {new Date(aperturaExpiraEn).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })})
                  </p>
                )}
              </form>

              <div className="bg-white rounded-2xl p-5 shadow-sm border border-neutral-200 flex flex-col justify-between space-y-4">
                <div>
                  <h2 className="text-sm font-extrabold text-neutral-900">Control Trabajo Remoto (Pings y Actividad)</h2>
                  <p className="text-xs text-neutral-500 mt-1">
                    Pings emitidos hoy: <span className="font-bold text-neutral-900">{pings.length}</span> • Respondidos:{" "}
                    <span className="font-bold text-emerald-700">{respuestasPing.length}</span>
                    {pingsAutoActivos && " • Ronda escalonada activa"}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={programarPingsAleatoriosEscalonados}
                    className="bg-neutral-900 hover:bg-neutral-800 text-white font-bold py-2.5 rounded-xl text-xs"
                  >
                    Programar Ronda Escalonada
                  </button>
                  <button
                    type="button"
                    onClick={lanzarPingInmediatoGlobal}
                    className="bg-orange-600 hover:bg-orange-700 text-white font-bold py-2.5 rounded-xl text-xs"
                  >
                    Ping Global Ahora (10m)
                  </button>
                </div>
              </div>
            </div>

            {/* Filtro rápido de la tabla */}
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-neutral-200">
                <button
                  type="button"
                  onClick={() => setFiltroTabla("todos")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    filtroTabla === "todos"
                      ? "bg-neutral-900 text-white"
                      : "text-neutral-600 hover:bg-neutral-100"
                  }`}
                >
                  Todos ({totalColabs})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroTabla("ausentes")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    filtroTabla === "ausentes"
                      ? "bg-red-700 text-white"
                      : "text-neutral-600 hover:bg-neutral-100"
                  }`}
                >
                  Ausentes ({totalAusentes})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroTabla("alertas")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    filtroTabla === "alertas"
                      ? "bg-amber-600 text-white"
                      : "text-neutral-600 hover:bg-neutral-100"
                  }`}
                >
                  Observados / Alertas
                </button>
              </div>
              <span className="text-xs text-neutral-500 font-semibold">
                Mostrando {colaboradoresFiltrados.length} de {totalColabs} colaboradores
              </span>
            </div>

            {/* Tabla Principal */}
            <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-extrabold text-neutral-600 uppercase">
                    <th className="p-3.5">Colaborador</th>
                    <th className="p-3.5">Área / Jornada</th>
                    <th className="p-3.5">Ingreso / Salida</th>
                    <th className="p-3.5">Modalidad</th>
                    <th className="p-3.5">Evidencia / Actividad</th>
                    <th className="p-3.5">Bloque 1 (1PM)</th>
                    <th className="p-3.5">Bloque 2 (6PM)</th>
                    <th className="p-3.5">Semáforo</th>
                    <th className="p-3.5">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-xs">
                  {colaboradoresFiltrados.map((c) => {
                    const asis = asistencias.find((a) => a.colaborador_id === c.id);
                    const ents = entregables.filter((e) => e.colaborador_id === c.id);
                    const b1 = ents.filter((e) => e.bloque === "BLOQUE_1_13H");
                    const b2 = ents.filter((e) => e.bloque === "BLOQUE_2_18H");
                    const semaforo = evaluarSemaforo(c, asis, ents);
                    const expandido = colaboradorExpandido === c.id;

                    const b1Tarde = b1.some((e) => e.hora_registro > "13:15:00");
                    const b2Tarde = b2.some((e) => e.hora_registro > "18:15:00");

                    return (
                      <React.Fragment key={c.id}>
                        <tr className="hover:bg-neutral-50">
                          <td className="p-3.5 font-bold text-neutral-900">{c.nombre}</td>
                          <td className="p-3.5 text-neutral-600">
                            {c.area} • <span className="text-[11px]">{c.tipo_jornada}</span>
                          </td>
                          <td className="p-3.5">
                            {asis && !MODALIDADES_EXCEPCION.includes(asis.modalidad) ? (
                              <div className="space-y-0.5">
                                <div>
                                  <span className="font-mono font-semibold text-neutral-900">{asis.hora_registro}</span>
                                  <span
                                    className={`ml-2 px-2 py-0.5 rounded text-[10px] font-bold ${
                                      asis.estado_puntualidad === "PUNTUAL"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-red-100 text-red-800"
                                    }`}
                                  >
                                    {asis.estado_puntualidad}
                                  </span>
                                </div>
                                {asis.hora_salida && (
                                  <div className="text-[10px] text-neutral-500 font-mono">
                                    Salida: {asis.hora_salida}
                                  </div>
                                )}
                              </div>
                            ) : asis && MODALIDADES_EXCEPCION.includes(asis.modalidad) ? (
                              <span className="text-blue-700 font-semibold text-[11px]">Justificado</span>
                            ) : (
                              <span className="text-neutral-400">Sin registro</span>
                            )}
                          </td>
                          <td className="p-3.5 font-semibold text-neutral-700">
                            {asis ? (
                              asis.modalidad === "CAMPO" && asis.hora_retorno_oficina ? (
                                <div>
                                  <span>CAMPO → OFICINA</span>
                                  <span className="block text-[10px] text-red-700 font-mono">
                                    Retorno: {asis.hora_retorno_oficina}
                                  </span>
                                </div>
                              ) : (
                                asis.modalidad.replace("_", " ")
                              )
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="p-3.5">
                            {!asis ? (
                              <div className="flex flex-wrap gap-1">
                                <button
                                  type="button"
                                  onClick={() => registrarExcepcion(c.id, c.nombre, "VACACIONES")}
                                  className="text-[10px] bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded font-bold"
                                >
                                  Vac.
                                </button>
                                <button
                                  type="button"
                                  onClick={() => registrarExcepcion(c.id, c.nombre, "DESCANSO_MEDICO")}
                                  className="text-[10px] bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded font-bold"
                                >
                                  DM
                                </button>
                                <button
                                  type="button"
                                  onClick={() => registrarExcepcion(c.id, c.nombre, "JUSTIFICADO")}
                                  className="text-[10px] bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded font-bold"
                                >
                                  Perm.
                                </button>
                              </div>
                            ) : asis.modalidad === "CAMPO" ? (
                              <div className="flex gap-2">
                                {asis.gps_lat_lng && (
                                  <a
                                    href={`https://www.google.com/maps?q=${asis.gps_lat_lng}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-red-700 underline font-semibold"
                                  >
                                    Maps
                                  </a>
                                )}
                                {asis.foto_url && (
                                  <a
                                    href={asis.foto_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-emerald-600 underline font-semibold"
                                  >
                                    Foto
                                  </a>
                                )}
                              </div>
                            ) : asis.modalidad === "PRESENCIAL" ? (
                              <span className="text-emerald-700 font-semibold text-[11px]">
                                En Oficina
                              </span>
                            ) : asis.modalidad === "REMOTO" ? (
                              (() => {
                                const respColab = respuestasPing.filter(
                                  (r) => r.colaborador_id === c.id
                                );
                                if (respColab.length > 0) {
                                  const ultima = respColab[0];
                                  return (
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                        ultima.a_tiempo
                                          ? "bg-emerald-100 text-emerald-800"
                                          : "bg-amber-100 text-amber-800"
                                      }`}
                                    >
                                      Ping {ultima.a_tiempo ? "OK" : "Tarde"} ({respColab.length})
                                    </span>
                                  );
                                }
                                return (
                                  <span className="text-neutral-600 font-semibold text-[11px]">
                                    Remoto (Sin pings resp.)
                                  </span>
                                );
                              })()
                            ) : (
                              <span className="text-blue-600 text-[11px] font-semibold">Excepción</span>
                            )}
                          </td>
                          <td className="p-3.5">
                            <span className="font-bold text-neutral-900">{b1.length}</span>
                            {b1Tarde && (
                              <span className="ml-1.5 text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-semibold">
                                Fuera de corte
                              </span>
                            )}
                          </td>
                          <td className="p-3.5">
                            {c.tipo_jornada === "MEDIO_TIEMPO" ? (
                              <span className="text-neutral-400">N/A</span>
                            ) : (
                              <>
                                <span className="font-bold text-neutral-900">{b2.length}</span>
                                {b2Tarde && (
                                  <span className="ml-1.5 text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-semibold">
                                    Fuera de corte
                                  </span>
                                )}
                              </>
                            )}
                          </td>
                          <td className="p-3.5">
                            <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${semaforo.color}`}>
                              {semaforo.badge}
                            </span>
                          </td>
                          <td className="p-3.5">
                            <button
                              type="button"
                              onClick={() => setColaboradorExpandido(expandido ? null : c.id)}
                              className="text-red-700 hover:underline font-bold text-xs"
                            >
                              {expandido ? "Ocultar" : `Ver (${ents.length})`}
                            </button>
                          </td>
                        </tr>

                        {expandido && (
                          <tr className="bg-neutral-50">
                            <td colSpan={9} className="p-4">
                              <div className="space-y-2">
                                <p className="text-xs font-extrabold text-neutral-700">
                                  Detalle de Entregables y Pings de {c.nombre}:
                                </p>
                                {ents.length === 0 ? (
                                  <p className="text-xs text-neutral-500">No ha registrado entregables hoy.</p>
                                ) : (
                                  <div className="grid gap-2">
                                    {ents.map((ent) => (
                                      <div
                                        key={ent.id}
                                        className="bg-white p-3 rounded-xl border border-neutral-200 flex flex-wrap items-center justify-between gap-2"
                                      >
                                        <div>
                                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-red-50 text-red-700 mr-2">
                                            {ent.bloque === "BLOQUE_1_13H" ? "1:00 PM" : "6:00 PM"} •{" "}
                                            {ent.tipo_reporte || "AVANCE"}
                                          </span>
                                          <span className="font-bold text-neutral-900">{ent.id_operacion}</span>
                                          <span className="text-neutral-400 ml-2 text-[11px]">({ent.hora_registro})</span>
                                          <p className="text-neutral-700 mt-1">{ent.descripcion}</p>
                                          <p className="text-[11px] text-neutral-500 mt-0.5">Respaldo: {ent.evidencia}</p>
                                        </div>
                                        {ent.archivo_url && (
                                          <a
                                            href={ent.archivo_url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="bg-neutral-900 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                                          >
                                            Descargar Archivo
                                          </a>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {respuestasPing
                                  .filter((r) => r.colaborador_id === c.id)
                                  .map((r) => (
                                    <div
                                      key={r.id}
                                      className="bg-orange-50 border border-orange-200 p-2.5 rounded-lg text-xs text-orange-900"
                                    >
                                      <span className="font-bold">Respuesta Ping ({r.a_tiempo ? "A tiempo" : "Tarde"}):</span>{" "}
                                      {r.actividad_actual}
                                    </div>
                                  ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
