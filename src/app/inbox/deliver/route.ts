import { NextResponse } from "next/server";
import nodemailer from "nodemailer";

export const runtime = "nodejs";

const MAIL_BRIDGE_TOKEN = process.env.MAIL_BRIDGE_TOKEN?.trim() || "zNn8RZiMM9CVxe1zzyO4z2WJvQEUHod-";

function asText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(request: Request) {
  if (request.headers.get("x-reflect-mail") !== MAIL_BRIDGE_TOKEN) {
    return NextResponse.json({ sent: false }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ sent: false }, { status: 400 });
  }

  const to = asText(body.to, 320);
  const subject = asText(body.subject, 200);
  const text = asText(body.text, 8000);
  const html = asText(body.html, 20000);
  const replyTo = asText(body.reply_to, 320);
  const host = asText(body.host, 120);
  const user = asText(body.user, 320);
  const rawFrom = asText(body.from, 320) || user;
  const from = rawFrom.includes("<") ? rawFrom : `Reflect <${rawFrom}>`;
  const password = asText(body.password, 64).replace(/\s/g, "");
  const port = Number(body.port) === 465 ? 465 : 587;

  if (host !== "smtp.gmail.com" || !to.includes("@") || !user.includes("@") || !subject || !text || password.length < 16) {
    return NextResponse.json({ sent: false }, { status: 400 });
  }

  try {
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass: password },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 10000,
    });
    await transport.sendMail({
      from,
      to,
      replyTo: replyTo || undefined,
      subject,
      text,
      html: html || undefined,
    });
    return NextResponse.json({ sent: true });
  } catch {
    return NextResponse.json({ sent: false }, { status: 502 });
  }
}
