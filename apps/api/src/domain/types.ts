export type MentorWindow = { weekday: number; start: string; end: string };
export type Mentor = {
  id: string; name: string; email: string; timezone: string; active: boolean;
  version: number; windows: MentorWindow[];
};
export type Booking = {
  id: string; parentName: string; parentEmailHash: string; parentTimezone: string;
  mentorId: string; mentorName: string; startAt: string; endAt: string;
  mentorLocalDate: string; meetingUrl: string; createdAt: string;
};
export type OutboxItem = {
  id: string; bookingId: string; role: "PARENT" | "MENTOR"; recipient: string;
  status: "PENDING" | "PROCESSING" | "SENT" | "FAILED"; attempts: number;
  nextAttemptAt: string; leaseUntil?: string; claimToken?: string;
  payload: Record<string, unknown>;
};
export type Db = {
  mentors: Mentor[]; parentProfiles: { name: string; email: string; timezone: string }[];
  bookings: Record<string, Booking>; reservations: Record<string, string>;
  dailyQuotas: Record<string, number>; parentSlotGuards: Record<string, string>;
  idempotency: Record<string, { requestHash: string; bookingId: string }>;
  outbox: OutboxItem[];
};
