import nodemailer from "nodemailer";
import { DateTime } from "luxon";
import { JsonRepository } from "../../repositories/json-repository.js";
import { formatLocal } from "../../domain/time.js";

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]!));

export class OutboxWorker {
  private timer?: NodeJS.Timeout;
  constructor(private repository: JsonRepository, private transport: nodemailer.Transporter, private intervalMs = 1000) {}
  start() {
    if (this.timer) return;
    this.timer = setInterval(() => void this.runOnce().catch(() => {}), this.intervalMs);
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = undefined; }

  async runOnce() {
    const snapshot = this.repository.getSnapshot();
    for (const item of snapshot.outbox) {
      if (item.status === "SENT" || item.status === "FAILED") continue;
      const claimed = await this.repository.claimOutbox(item.id);
      if (!claimed) continue;
      const booking = this.repository.getSnapshot().bookings[claimed.bookingId];
      if (!booking) continue;
      const recipientTimezone = claimed.role === "PARENT" ? booking.parentTimezone : "Asia/Kolkata";
      const mentorZone = this.repository.getSnapshot().mentors.find(m => m.id === booking.mentorId)?.timezone ?? "Asia/Kolkata";
      const zone = claimed.role === "PARENT" ? recipientTimezone : mentorZone;
      const local = formatLocal(booking.startAt, zone);
      const roleText = claimed.role === "PARENT" ? "You have a" : "You are assigned to a";
      const text = `${roleText} demo trial class. Booking ${booking.id}. Time: ${local}. Duration: 30 minutes. Demo link: ${booking.meetingUrl}`;
      try {
        await this.transport.sendMail({
          from: process.env.SMTP_FROM || "demo@example.com",
          to: claimed.recipient,
          subject: `Demo trial class - ${booking.id}`,
          text,
          html: `<p>${escapeHtml(roleText)} demo trial class.</p><p><strong>Booking:</strong> ${escapeHtml(booking.id)}</p><p><strong>Time:</strong> ${escapeHtml(local)}</p><p><strong>Duration:</strong> 30 minutes</p><p><a href="${escapeHtml(booking.meetingUrl)}">Demo meeting link</a></p>`
        });
        await this.repository.finalizeOutbox(claimed.id, claimed.claimToken!, true);
      } catch {
        await this.repository.finalizeOutbox(claimed.id, claimed.claimToken!, false);
      }
    }
  }
}
