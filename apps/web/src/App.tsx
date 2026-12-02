import { useEffect, useMemo, useState } from "react";

type Slot = { startAt: string; endAt: string; localLabel: string };
type Availability = { date: string; timezone: string; slots: Slot[]; alternatives: Slot[] };
type Confirmation = { bookingId: string; mentorName: string; startAt: string; endAt: string; parentTimezone: string; localStart: string; meetingUrl: string; notificationStatus: string };

const ZONES = ["America/New_York","America/Chicago","America/Denver","America/Los_Angeles","Europe/London","Europe/Dublin","Asia/Kolkata","Asia/Dubai","UTC"];

function localToday(zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(new Date());
  const get = (type:string) => parts.find(p => p.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export default function App() {
  let detected = "UTC";
  try { detected = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch {}
  const [timezone, setTimezone] = useState(detected);
  const [date, setDate] = useState(() => localToday(detected));
  const [availability, setAvailability] = useState<Availability>();
  const [slot, setSlot] = useState<Slot>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [idempotencyKey, setIdempotencyKey] = useState("");

  const dates = useMemo(() => {
    const today = localToday(timezone);
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date(`${today}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + i);
      return d.toISOString().slice(0, 10);
    });
  }, [timezone]);

  async function loadAvailability(nextDate = date) {
    setLoading(true); setError("");
    try {
      const res = await fetch(`/api/v1/availability?date=${encodeURIComponent(nextDate)}&timezone=${encodeURIComponent(timezone)}`);
      if (!res.ok) throw new Error((await res.json()).message || "Could not load availability");
      setAvailability(await res.json()); setSlot(undefined);
    } catch (e) { setError(e instanceof Error ? e.message : "Network error"); }
    finally { setLoading(false); }
  }
  useEffect(() => { void loadAvailability(date); }, [date, timezone]);

  function changeZone(next: string) {
    setTimezone(next); setDate(localToday(next)); setSlot(undefined); setError("");
  }

  async function submit() {
    if (!slot || !name.trim() || !email.trim()) { setError("Please complete all fields and choose a slot."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError("Please enter a valid email address."); return; }
    setLoading(true); setError("");
    const key = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(key);
    try {
      const res = await fetch("/api/v1/bookings", {
        method: "POST",
        headers: { "Content-Type":"application/json", "Idempotency-Key":key },
        body: JSON.stringify({ parentName:name, parentEmail:email, parentTimezone:timezone, startAt:slot.startAt })
      });
      const body = await res.json();
      if (res.status === 409) {
        setError(body.message || "This slot is no longer available.");
        await loadAvailability(date);
      } else if (!res.ok) throw new Error(body.message || "Could not complete booking");
      else setConfirmation(body);
    } catch (e) { setError(e instanceof Error ? e.message : "Network error"); }
    finally { setLoading(false); }
  }

  if (confirmation) return (
    <main className="shell"><section className="confirmation" aria-live="polite">
      <div className="brand"><span className="brand-mark">CY</span> Trial Class Scheduler</div>
      <div className="success-icon" aria-hidden="true">✓</div>
      <p className="eyebrow">Booking confirmed</p>
      <h1>Your trial is scheduled</h1>
      <dl>
        <div><dt>Reference</dt><dd>{confirmation.bookingId}</dd></div>
        <div><dt>Mentor</dt><dd>{confirmation.mentorName}</dd></div>
        <div><dt>Date & time</dt><dd>{confirmation.localStart}</dd></div>
        <div><dt>Duration</dt><dd>30 minutes</dd></div>
      </dl>
      <p className="demo"><strong>Demo only:</strong> This is not a real class.</p>
      <a className="meeting" href={confirmation.meetingUrl} target="_blank" rel="noreferrer">{confirmation.meetingUrl}</a>
      <p>Notification status: <strong>{confirmation.notificationStatus}</strong></p>
      <button className="secondary" onClick={() => navigator.clipboard.writeText(confirmation.meetingUrl)}>Copy demo link</button>
    </section></main>
  );

  return (
    <main className="shell">
      <header><div className="brand"><span className="brand-mark">CY</span> Trial Class Scheduler</div><span className="demo-pill">Assessment demo</span></header>
      <div className="layout">
        <section className="card selection">
          <p className="eyebrow">Step 1 of 2</p><h1>Choose a trial class</h1>
          <label className="field">Time zone
            <select value={timezone} onChange={e => changeZone(e.target.value)} aria-label="Time zone">
              {[...new Set([timezone, ...ZONES])].map(z => <option key={z} value={z}>{z}</option>)}
            </select>
          </label>
          <div className="date-grid" aria-label="Available dates">
            {dates.map(d => <button key={d} className={d === date ? "date active" : "date"} onClick={() => setDate(d)} aria-pressed={d === date}>
              <span>{new Intl.DateTimeFormat("en", { month:"short", timeZone:"UTC" }).format(new Date(`${d}T12:00:00Z`))}</span>
              <strong>{d.slice(-2)}</strong>
            </button>)}
          </div>
          {loading && <p role="status">Loading available times…</p>}
          {!loading && availability?.slots.length === 0 && <div className="empty"><strong>No mentors are available at this time. Please choose another slot.</strong>
            {availability.alternatives.length > 0 && <div className="alternatives">{availability.alternatives.map(s => <button key={s.startAt} onClick={() => {setSlot(s); setDate(s.startAt.slice(0,10));}}>{s.localLabel}</button>)}</div>}
          </div>}
          <div className="slots" role="radiogroup" aria-label="Available times">
            {availability?.slots.map(s => <button key={s.startAt} role="radio" aria-checked={slot?.startAt === s.startAt} className={slot?.startAt === s.startAt ? "slot active" : "slot"} onClick={() => setSlot(s)}>
              {s.localLabel}<small>{timezone}</small>
            </button>)}
          </div>
        </section>
        <aside className="card summary">
          <p className="eyebrow">Step 2 of 2</p><h2>Your details</h2>
          <label className="field">Parent name<input value={name} onChange={e => {setName(e.target.value); setIdempotencyKey("");}} placeholder="Alex Example" /></label>
          <label className="field">Email<input type="email" value={email} onChange={e => {setEmail(e.target.value); setIdempotencyKey("");}} placeholder="alex@example.com" /></label>
          {slot && <div className="selected"><span>Selected</span><strong>{slot.localLabel}</strong><small>{timezone} · 30 minutes</small></div>}
          {error && <div className="error" role="alert" aria-live="assertive">{error}</div>}
          <button className="primary" disabled={loading || !slot || !name.trim() || !email.trim()} onClick={submit}>{loading ? "Booking…" : "Confirm trial class"}</button>
        </aside>
      </div>
    </main>
  );
}
