import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { pin } = await req.json();
    const pinCorrecto = process.env.PIN_GERENCIA || "2026SIGMA";

    if (typeof pin === "string" && pin.trim() === pinCorrecto) {
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "PIN incorrecto." }, { status: 401 });
  } catch {
    return NextResponse.json({ ok: false, error: "Error en la solicitud." }, { status: 400 });
  }
}
