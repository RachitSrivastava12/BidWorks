import nodemailer from "nodemailer";
import type { EmailDeliveryMode } from "@prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { enqueue, JOBS } from "../jobs/queue";
import { sendViaGmail } from "../integrations/google";

export interface QueueEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
  dedupeKey?: string;
  /** Force delivery to the local sink regardless of org mode (used by automation tests). */
  forceSink?: boolean;
}

/** Queue an email in the outbox. Delivery mode defaults to the local sink. */
export async function queueEmail(orgId: string, input: QueueEmailInput) {
  const org = await db.organization.findUniqueOrThrow({
    where: { id: orgId },
    select: { emailDeliveryMode: true },
  });
  const transport: EmailDeliveryMode = input.forceSink ? "SINK" : org.emailDeliveryMode;
  if (input.dedupeKey) {
    const existing = await db.emailOutbox.findUnique({
      where: { orgId_dedupeKey: { orgId, dedupeKey: input.dedupeKey } },
    });
    if (existing) return existing;
  }
  const email = await db.emailOutbox.create({
    data: {
      orgId,
      toAddress: input.to,
      subject: input.subject.slice(0, 300),
      textBody: input.text,
      htmlBody: input.html,
      transport,
      dedupeKey: input.dedupeKey,
    },
  });
  await enqueue(JOBS.emailSend, { emailId: email.id }, { singletonKey: email.id });
  return email;
}

/** Deliver a queued email. Idempotent: already-sent emails are not re-sent. */
export async function deliverEmail(emailId: string) {
  const email = await db.emailOutbox.findUnique({ where: { id: emailId } });
  if (!email || email.status === "SENT" || email.status === "CAPTURED") return email;
  const e = env();
  try {
    if (email.transport === "SINK") {
      if (e.EMAIL_SINK_SMTP_URL) {
        await nodemailer.createTransport(e.EMAIL_SINK_SMTP_URL).sendMail({
          from: e.EMAIL_FROM,
          to: email.toAddress,
          subject: email.subject,
          text: email.textBody,
          html: email.htmlBody ?? undefined,
          headers: { "X-BidWorks-Sink": "true" },
        });
      }
      return await db.emailOutbox.update({
        where: { id: email.id },
        data: { status: "CAPTURED", sentAt: new Date(), attempts: { increment: 1 }, lastError: null },
      });
    }
    if (email.transport === "SMTP") {
      if (!e.SMTP_URL) throw new Error("SMTP delivery selected but SMTP_URL is not configured");
      await nodemailer.createTransport(e.SMTP_URL).sendMail({
        from: e.EMAIL_FROM,
        to: email.toAddress,
        subject: email.subject,
        text: email.textBody,
        html: email.htmlBody ?? undefined,
      });
    } else {
      await sendViaGmail(email.orgId, { to: email.toAddress, subject: email.subject, text: email.textBody });
    }
    return await db.emailOutbox.update({
      where: { id: email.id },
      data: { status: "SENT", sentAt: new Date(), attempts: { increment: 1 }, lastError: null },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.warn({ emailId, transport: email.transport, err: message }, "email delivery failed");
    await db.emailOutbox.update({
      where: { id: email.id },
      data: { status: "FAILED", attempts: { increment: 1 }, lastError: message.slice(0, 1000) },
    });
    throw err;
  }
}
