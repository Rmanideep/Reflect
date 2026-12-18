import { NextResponse } from "next/server";
import nodemailer from "nodemailer";

export const runtime = "nodejs";

interface SavedFeedback {
  id?: string;
  sender_name?: string;
  sender_email?: string;
  detail?: string;
}

export async function POST(request: Request) {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) {
    return NextResponse.json({ detail: "Sign in to send feedback." }, { status: 401 });
  }

  let body: { category?: string; message?: string };
  try {
    body = (await request.json()) as { category?: string; message?: string };
  } catch {
    return NextResponse.json({ detail: "Invalid feedback." }, { status: 400 });
  }

  const message = (body.message || "").trim();
  const category = (body.category || "Suggestion").trim().slice(0, 40);
  if (message.length < 5) {
    return NextResponse.json(
      { detail: "Write a bit more so we can act on it." },
      { status: 400 },
    );
  }

  const backend =
    process.env.BACKEND_INTERNAL_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";
  if (!backend) {
    return NextResponse.json(
      { detail: "Feedback is not available right now." },
      { status: 503 },
    );
  }

  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  const canSendHere = Boolean(host && from && user && pass);

  const savedRes = await fetch(`${backend}/api/v1/auth/feedback`, {
    method: "POST",
    headers: {
      Authorization: auth,
      "Content-Type": "application/json",
      ...(canSendHere ? { "X-Mail-Via": "app" } : {}),
    },
    body: JSON.stringify({ category, message }),
    signal: AbortSignal.timeout(10000),
  });
  const saved = (await savedRes.json().catch(() => ({}))) as SavedFeedback;
  if (!savedRes.ok) {
    return NextResponse.json(
      { detail: saved.detail || "Could not save feedback." },
      { status: savedRes.status },
    );
  }

  if (!canSendHere || !saved.sender_email || !from || !user || !pass || !host) {
    return NextResponse.json({
      email_sent: false,
      message: "Thanks, we saved your feedback.",
    });
  }

  try {
    const transport = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT || 587),
      secure: false,
      auth: { user, pass },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 8000,
    });
    await transport.sendMail({
      from,
      to: from,
      replyTo: saved.sender_email,
      subject: `Reflect Feedback (${category}) — ${saved.sender_name || saved.sender_email}`,
      text: `From: ${saved.sender_name || saved.sender_email} <${saved.sender_email}>\nCategory: ${category}\n\n${message}\n`,
    });
  } catch {
    return NextResponse.json({
      email_sent: false,
      message: "Thanks, we saved your feedback.",
    });
  }

  if (saved.id) {
    await fetch(`${backend}/api/v1/auth/feedback/${saved.id}/sent`, {
      method: "POST",
      headers: { Authorization: auth },
    }).catch(() => undefined);
  }

  return NextResponse.json({
    email_sent: true,
    message: "Thank you! Your feedback has been sent.",
  });
}
