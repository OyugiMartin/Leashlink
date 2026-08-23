import React, { useState, useEffect, useRef, useMemo } from "react";

/* ============================================================
   LeashLink — Kennel Operations SaaS (Front-end Prototype)
   ============================================================
   Persistence: window.storage (personal, per-account namespaced)
   Auth, trial/paywall, uploads and "cloud storage" are simulated
   client-side. See BillingView for a plain-language note on what
   a production build would still need (real backend, real
   payment gateway, real object storage).
   ============================================================ */

/* ---------------- utilities ---------------- */

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const todayISO = () => new Date().toISOString().slice(0, 10);

const addDays = (isoDate, days) => {
  if (!isoDate) return "";
  const d = new Date(isoDate + "T00:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

const addMonths = (isoDate, months) => {
  if (!isoDate) return "";
  const d = new Date(isoDate + "T00:00:00");
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
};

const fmtDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-KE", { day: "2-digit", month: "short", year: "numeric" });
};

const fmtMoney = (n) => {
  const v = Number(n) || 0;
  return "KSH " + v.toLocaleString("en-KE", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
};

const daysUntil = (iso) => {
  if (!iso) return null;
  const now = new Date(todayISO() + "T00:00:00");
  const target = new Date(iso + "T00:00:00");
  return Math.round((target - now) / 86400000);
};

const fileToDataURL = (file, maxW = 900) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.onload = () => {
      const isImage = file.type.startsWith("image/");
      if (!isImage) {
        resolve({ dataURL: reader.result, name: file.name, type: file.type });
        return;
      }
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({ dataURL: canvas.toDataURL("image/jpeg", 0.82), name: file.name, type: "image/jpeg" });
      };
      img.onerror = () => resolve({ dataURL: reader.result, name: file.name, type: file.type });
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

/* ---------------- storage helpers ---------------- */

const ACCOUNTS_KEY = "leashlink:accounts";
const dataKey = (accountId) => `leashlink:data:${accountId}`;

const hasStorage = () => typeof window !== "undefined" && !!window.storage;

/* Never let a hung storage call block the UI forever. */
function withTimeout(promise, ms = 4000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("storage timeout")), ms)),
  ]);
}

async function loadAccounts() {
  if (!hasStorage()) return [];
  try {
    const res = await withTimeout(window.storage.get(ACCOUNTS_KEY, false));
    return res ? JSON.parse(res.value) : [];
  } catch {
    return [];
  }
}
async function saveAccounts(accounts) {
  if (!hasStorage()) return false;
  try {
    await withTimeout(window.storage.set(ACCOUNTS_KEY, JSON.stringify(accounts), false));
    return true;
  } catch (e) {
    console.error("LeashLink: could not save accounts", e);
    return false;
  }
}
async function loadAccountData(accountId) {
  if (!hasStorage()) return null;
  try {
    const res = await withTimeout(window.storage.get(dataKey(accountId), false));
    return res ? JSON.parse(res.value) : null;
  } catch {
    return null;
  }
}
async function saveAccountData(accountId, data) {
  if (!hasStorage()) return false;
  try {
    await withTimeout(window.storage.set(dataKey(accountId), JSON.stringify(data), false));
    return true;
  } catch (e) {
    console.error("LeashLink: could not save account data", e);
    return false;
  }
}

const emptyData = () => ({
  dogs: [],
  heats: [],
  matings: [],
  litters: [],
  finances: [],
});

/* simple non-cryptographic mock hash — NOT for production auth */
const mockHash = (s) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i);
    h |= 0;
  }
  return String(h);
};

/* ============================================================
   ICONS (inline SVG, stroke-based, consistent 1.75px weight)
   ============================================================ */
const Icon = ({ name, size = 18, style }) => {
  const p = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round", style };
  switch (name) {
    case "dashboard": return <svg {...p}><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>;
    case "paw": return <svg {...p}><circle cx="7" cy="8" r="1.6"/><circle cx="12" cy="5.5" r="1.6"/><circle cx="17" cy="8" r="1.6"/><path d="M12 12c-3.2 0-5.6 2-5.6 4.4 0 1.8 1.4 3.1 3.2 3.1.9 0 1.5-.3 2.4-.3s1.5.3 2.4.3c1.8 0 3.2-1.3 3.2-3.1C17.6 14 15.2 12 12 12z"/></svg>;
    case "heat": return <svg {...p}><path d="M12 21c4-2.4 6-5.3 6-8.4C18 8.7 15 5 12 3c-3 2-6 5.7-6 9.6 0 3.1 2 6 6 8.4z"/><path d="M12 17c1.5-.9 2.3-2 2.3-3.3 0-1.5-1-3-2.3-4.2-1.3 1.2-2.3 2.7-2.3 4.2 0 1.3.8 2.4 2.3 3.3z"/></svg>;
    case "litter": return <svg {...p}><path d="M8 12a4 4 0 118 0c0 2.5-2 3.6-4 5.5-2-1.9-4-3-4-5.5z"/><circle cx="4.5" cy="7" r="1.6"/><circle cx="19.5" cy="7" r="1.6"/></svg>;
    case "finance": return <svg {...p}><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><path d="M7 15h4"/></svg>;
    case "billing": return <svg {...p}><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>;
    case "logout": return <svg {...p}><path d="M15 17l5-5-5-5"/><path d="M20 12H9"/><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/></svg>;
    case "plus": return <svg {...p}><path d="M12 5v14M5 12h14"/></svg>;
    case "close": return <svg {...p}><path d="M18 6L6 18M6 6l18 18" transform="translate(-3 -3)"/></svg>;
    case "upload": return <svg {...p}><path d="M12 16V4"/><path d="M6 10l6-6 6 6"/><path d="M4 20h16"/></svg>;
    case "check": return <svg {...p}><path d="M20 6L9 17l-5-5"/></svg>;
    case "edit": return <svg {...p}><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>;
    case "trash": return <svg {...p}><path d="M3 6h18"/><path d="M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>;
    case "chevron": return <svg {...p}><path d="M9 6l6 6-6 6"/></svg>;
    case "menu": return <svg {...p}><path d="M4 7h16M4 12h16M4 17h16"/></svg>;
    case "doc": return <svg {...p}><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/></svg>;
    case "arrowUp": return <svg {...p}><path d="M12 19V5M6 11l6-6 6 6"/></svg>;
    case "arrowDown": return <svg {...p}><path d="M12 5v14M6 13l6 6 6-6"/></svg>;
    case "clock": return <svg {...p}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>;
    default: return null;
  }
};

/* ============================================================
   Small building blocks
   ============================================================ */

const Badge = ({ tone = "slate", children }) => (
  <span className={`badge badge-${tone}`}>{children}</span>
);

const StatCard = ({ icon, label, value, sub, tone }) => (
  <div className="stat-card">
    <div className={`stat-icon tone-${tone}`}><Icon name={icon} size={20} /></div>
    <div>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      {sub ? <div className="stat-sub">{sub}</div> : null}
    </div>
  </div>
);

const EmptyState = ({ icon, title, body, actionLabel, onAction }) => (
  <div className="empty-state">
    <div className="empty-icon"><Icon name={icon} size={26} /></div>
    <h3>{title}</h3>
    <p>{body}</p>
    {actionLabel ? <button className="btn btn-primary" onClick={onAction}><Icon name="plus" size={16} /> {actionLabel}</button> : null}
  </div>
);

const Field = ({ label, children, hint }) => (
  <label className="field">
    <span className="field-label">{label}</span>
    {children}
    {hint ? <span className="field-hint">{hint}</span> : null}
  </label>
);

const Modal = ({ title, onClose, children, wide }) => (
  <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className={`modal-panel ${wide ? "modal-wide" : ""}`}>
      <div className="modal-header">
        <h2>{title}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
      </div>
      <div className="modal-body">{children}</div>
    </div>
  </div>
);

const FileDrop = ({ label, accept, existing, onFile, multiple, onRemoveExisting }) => {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const handle = async (files) => {
    setBusy(true);
    for (const f of Array.from(files)) {
      try {
        const res = await fileToDataURL(f);
        onFile(res);
      } catch (e) { /* ignore unreadable file */ }
    }
    setBusy(false);
  };
  return (
    <div className="file-drop">
      <span className="field-label">{label}</span>
      <div className="file-drop-zone" onClick={() => ref.current?.click()}>
        <Icon name="upload" size={16} />
        <span>{busy ? "Reading file…" : "Click to upload"}</span>
        <input ref={ref} type="file" accept={accept} multiple={multiple} hidden
          onChange={(e) => { if (e.target.files?.length) handle(e.target.files); e.target.value = ""; }} />
      </div>
      {existing && existing.length > 0 && (
        <div className="file-chip-row">
          {existing.map((f) => (
            <span className="file-chip" key={f.id}>
              <Icon name={f.type?.startsWith("image") ? "doc" : "doc"} size={13} />
              {f.name?.length > 22 ? f.name.slice(0, 19) + "…" : f.name}
              {onRemoveExisting && (
                <button className="chip-x" onClick={() => onRemoveExisting(f.id)} aria-label="Remove file"><Icon name="close" size={11} /></button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

/* ============================================================
   AUTH SCREEN
   ============================================================ */

function AuthScreen({ onAuth, accounts, busy, forceEnter }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ kennelName: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [showStuckHelp, setShowStuckHelp] = useState(false);

  useEffect(() => {
    if (!busy) { setShowStuckHelp(false); return; }
    const t = setTimeout(() => setShowStuckHelp(true), 2500);
    return () => clearTimeout(t);
  }, [busy]);

  const submit = (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    const emailNorm = form.email.trim().toLowerCase();
    const passwordNorm = form.password.trim();
    if (mode === "register") {
      if (!form.kennelName.trim() || !emailNorm || passwordNorm.length < 4) {
        setError("Fill in your kennel name, email, and a password of at least 4 characters.");
        return;
      }
      if (accounts.some((a) => a.email.trim().toLowerCase() === emailNorm)) {
        setError("An account already exists with that email. Try logging in instead.");
        return;
      }
      const now = new Date();
      const account = {
        id: uid(),
        kennelName: form.kennelName.trim(),
        email: form.email.trim(),
        passwordHash: mockHash(passwordNorm),
        createdAt: now.toISOString(),
        trialEnd: new Date(now.getTime() + 7 * 86400000).toISOString(),
        subscribed: false,
        subscriptionRenewsAt: null,
      };
      onAuth(account, true);
    } else {
      const acc = accounts.find((a) => a.email.trim().toLowerCase() === emailNorm);
      if (!acc || acc.passwordHash !== mockHash(passwordNorm)) {
        setError("Those details don't match an account. Check your email and password.");
        return;
      }
      onAuth(acc, false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-visual">
        <div className="auth-brand">
          <LeashMark size={30} />
          <span>LeashLink</span>
        </div>
        <div className="auth-visual-copy">
          <h1>Run your kennel like it's already organized.</h1>
          <p>Track dogs, heat cycles, litters, and money in one calm, blue-lit place — built for breeders who'd rather be with the dogs than the spreadsheet.</p>
        </div>
        <svg className="leash-line" viewBox="0 0 420 120" width="100%" height="120">
          <path d="M10 90 C 100 10, 180 130, 260 60 S 400 20, 410 40" stroke="rgba(255,255,255,0.55)" strokeWidth="2" strokeDasharray="1 10" strokeLinecap="round" fill="none" />
          <circle cx="410" cy="40" r="5" fill="#EAF4FC" />
        </svg>
      </div>
      <div className="auth-form-side">
        <form className="auth-card" onSubmit={submit}>
          <div className="auth-tabs">
            <button type="button" className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(""); }}>Log in</button>
            <button type="button" className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(""); }}>Start free trial</button>
          </div>
          <h2>{mode === "login" ? "Welcome back" : "Set up your kennel"}</h2>
          <p className="auth-sub">{mode === "login" ? "Log in to your LeashLink account." : "7 days free, no card required. Then it's 300 KSH/month."}</p>

          {mode === "register" && (
            <Field label="Kennel name">
              <input value={form.kennelName} onChange={(e) => setForm({ ...form, kennelName: e.target.value })} placeholder="e.g. Rift Valley Retrievers" />
            </Field>
          )}
          <Field label="Email">
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@kennel.com" />
          </Field>
          <Field label="Password">
            <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" />
          </Field>

          {error && <div className="form-error">{error}</div>}

          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? "One moment…" : mode === "login" ? "Log in" : "Create account & start trial"}
          </button>
          {showStuckHelp && (
            <div className="form-error form-error-neutral">
              Taking longer than expected.{" "}
              <button type="button" className="linklike" onClick={forceEnter}>Continue anyway</button>
            </div>
          )}
          <p className="auth-foot">
            {mode === "login" ? "New to LeashLink? " : "Already have an account? "}
            <button type="button" className="linklike" onClick={() => setMode(mode === "login" ? "register" : "login")}>
              {mode === "login" ? "Start your free trial" : "Log in"}
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}

const LeashMark = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none">
    <circle cx="20" cy="20" r="19" stroke="currentColor" strokeWidth="1.6" opacity="0.35" />
    <path d="M9 26c0-7 4.5-13 11-13s9 5 9-1" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
    <circle cx="29" cy="12" r="2.6" fill="currentColor" />
  </svg>
);

/* ============================================================
   SIDEBAR / SHELL
   ============================================================ */

const NAV = [
  { key: "dashboard", label: "Dashboard", icon: "dashboard" },
  { key: "dogs", label: "My Dogs", icon: "paw" },
  { key: "heat", label: "Heat Tracker", icon: "heat" },
  { key: "litters", label: "Litters", icon: "litter" },
  { key: "finances", label: "Finances", icon: "finance" },
  { key: "billing", label: "Billing", icon: "billing" },
];

function Sidebar({ view, setView, kennelName, onLogout, mobileOpen, setMobileOpen, trialBadge }) {
  return (
    <>
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <LeashMark size={26} />
          <span>LeashLink</span>
        </div>
        <div className="sidebar-kennel">
          <div className="kennel-avatar">{kennelName.slice(0, 1).toUpperCase()}</div>
          <div>
            <div className="kennel-name">{kennelName}</div>
            {trialBadge}
          </div>
        </div>
        <nav className="sidebar-nav">
          {NAV.map((n) => (
            <button key={n.key} className={`nav-item ${view === n.key ? "nav-active" : ""}`}
              onClick={() => { setView(n.key); setMobileOpen(false); }}>
              <Icon name={n.icon} size={18} />
              <span>{n.label}</span>
            </button>
          ))}
        </nav>
        <button className="nav-item nav-logout" onClick={onLogout}>
          <Icon name="logout" size={18} /> <span>Log out</span>
        </button>
      </aside>
      {mobileOpen && <div className="sidebar-scrim" onClick={() => setMobileOpen(false)} />}
    </>
  );
}

/* ============================================================
   DASHBOARD
   ============================================================ */

function Dashboard({ data, setView }) {
  const activeDogs = data.dogs.filter((d) => d.status === "Active").length;

  const activeHeats = data.heats.filter((h) => {
    const dt = daysUntil(h.heatStart);
    return dt !== null && dt <= 0 && dt > -21;
  }).length;

  const upcomingLitters = data.matings.filter((m) => {
    const litterExists = data.litters.some((l) => l.matingId === m.id);
    const dt = daysUntil(m.expectedWhelpingDate);
    return !litterExists && dt !== null && dt >= -3;
  }).length;

  const now = new Date();
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthRecords = data.finances.filter((f) => f.date?.startsWith(monthKey));
  const income = monthRecords.filter((f) => f.type === "Income").reduce((s, f) => s + Number(f.amount || 0), 0);
  const expense = monthRecords.filter((f) => f.type === "Expense").reduce((s, f) => s + Number(f.amount || 0), 0);
  const net = income - expense;

  const upcomingEvents = useMemo(() => {
    const events = [];
    data.heats.forEach((h) => {
      const dog = data.dogs.find((d) => d.id === h.dogId);
      if (h.expectedHeatDate) {
        const dt = daysUntil(h.expectedHeatDate);
        if (dt !== null && dt >= 0 && dt <= 45) events.push({ type: "Expected heat", label: dog?.name || "Unknown dog", date: h.expectedHeatDate, dt });
      }
    });
    data.matings.forEach((m) => {
      const litterExists = data.litters.some((l) => l.matingId === m.id);
      if (!litterExists && m.expectedWhelpingDate) {
        const dt = daysUntil(m.expectedWhelpingDate);
        if (dt !== null && dt <= 45) events.push({ type: "Expected whelping", label: `${m.damName} × ${m.sireName}`, date: m.expectedWhelpingDate, dt });
      }
    });
    return events.sort((a, b) => a.dt - b.dt).slice(0, 6);
  }, [data]);

  return (
    <div className="view-pad">
      <div className="view-head">
        <div>
          <h1>Dashboard</h1>
          <p className="view-sub">A quick read on the kennel this month.</p>
        </div>
      </div>

      <div className="stat-grid">
        <StatCard icon="paw" tone="deep" label="Active dogs" value={activeDogs} />
        <StatCard icon="heat" tone="sky" label="Active heat cycles" value={activeHeats} />
        <StatCard icon="litter" tone="ice" label="Upcoming litters" value={upcomingLitters} />
        <StatCard icon="finance" tone={net >= 0 ? "green" : "red"} label="Net profit/loss (this month)" value={fmtMoney(net)}
          sub={`${fmtMoney(income)} in · ${fmtMoney(expense)} out`} />
      </div>

      <div className="dash-grid">
        <div className="panel">
          <div className="panel-head">
            <h3><Icon name="clock" size={16} /> What's coming up</h3>
          </div>
          {upcomingEvents.length === 0 ? (
            <div className="panel-empty">Nothing on the horizon in the next 45 days.</div>
          ) : (
            <ul className="event-list">
              {upcomingEvents.map((e, i) => (
                <li key={i}>
                  <div className={`event-dot ${e.type === "Expected heat" ? "dot-sky" : "dot-deep"}`} />
                  <div className="event-body">
                    <div className="event-title">{e.type} — {e.label}</div>
                    <div className="event-date">{fmtDate(e.date)} · {e.dt === 0 ? "today" : e.dt < 0 ? `${Math.abs(e.dt)}d overdue` : `in ${e.dt}d`}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel">
          <div className="panel-head"><h3>Quick actions</h3></div>
          <div className="quick-actions">
            <button className="quick-btn" onClick={() => setView("dogs")}><Icon name="plus" size={15} /> Add a dog</button>
            <button className="quick-btn" onClick={() => setView("heat")}><Icon name="plus" size={15} /> Log a heat cycle</button>
            <button className="quick-btn" onClick={() => setView("finances")}><Icon name="plus" size={15} /> Record a transaction</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   MY DOGS
   ============================================================ */

function DogsView({ data, mutate }) {
  const [modalDog, setModalDog] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [filter, setFilter] = useState("All");

  const dogs = data.dogs.filter((d) => filter === "All" || d.status === filter);

  const openNew = () => { setModalDog(null); setShowModal(true); };
  const openEdit = (dog) => { setModalDog(dog); setShowModal(true); };

  const saveDog = (dog) => {
    if (dog.id) {
      mutate((d) => ({ ...d, dogs: d.dogs.map((x) => (x.id === dog.id ? dog : x)) }));
    } else {
      mutate((d) => ({ ...d, dogs: [...d.dogs, { ...dog, id: uid() }] }));
    }
    setShowModal(false);
  };
  const removeDog = (id) => {
    mutate((d) => ({ ...d, dogs: d.dogs.filter((x) => x.id !== id) }));
    setShowModal(false);
  };

  return (
    <div className="view-pad">
      <div className="view-head">
        <div>
          <h1>My Dogs</h1>
          <p className="view-sub">{data.dogs.length} dog{data.dogs.length === 1 ? "" : "s"} on file.</p>
        </div>
        <button className="btn btn-primary" onClick={openNew}><Icon name="plus" size={16} /> Add dog</button>
      </div>

      <div className="chip-filter">
        {["All", "Active", "Retired", "Sold"].map((s) => (
          <button key={s} className={`chip-filter-btn ${filter === s ? "chip-active" : ""}`} onClick={() => setFilter(s)}>{s}</button>
        ))}
      </div>

      {dogs.length === 0 ? (
        <EmptyState icon="paw" title="No dogs here yet" body="Add your first dog to start tracking pedigree, health documents, and heat cycles." actionLabel="Add dog" onAction={openNew} />
      ) : (
        <div className="dog-grid">
          {dogs.map((dog) => (
            <div className="dog-card" key={dog.id} onClick={() => openEdit(dog)}>
              <div className="dog-photo">
                {dog.photo ? <img src={dog.photo} alt={dog.name} /> : <Icon name="paw" size={28} style={{ opacity: 0.35 }} />}
                <span className={`status-pill status-${dog.status?.toLowerCase()}`}>{dog.status}</span>
              </div>
              <div className="dog-info">
                <div className="dog-name">{dog.name}</div>
                <div className="dog-breed">{dog.breed || "Breed not set"}</div>
                <div className="dog-meta">
                  <span>{dog.sex}</span><span className="dot">·</span><span>{dog.dob ? fmtDate(dog.dob) : "DOB not set"}</span>
                </div>
                {dog.regNo && <div className="dog-reg">Reg/Microchip: {dog.regNo}</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <DogModal dog={modalDog} onClose={() => setShowModal(false)} onSave={saveDog} onDelete={modalDog ? () => removeDog(modalDog.id) : null} />
      )}
    </div>
  );
}

function DogModal({ dog, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(
    dog || { name: "", breed: "", dob: "", regNo: "", sex: "Female", status: "Active", photo: null, certificates: [] }
  );
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Modal title={dog ? "Edit dog" : "Add a dog"} onClose={onClose}>
      <div className="form-grid-2">
        <Field label="Name"><input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Amani" /></Field>
        <Field label="Breed"><input value={form.breed} onChange={(e) => set("breed", e.target.value)} placeholder="e.g. Labrador Retriever" /></Field>
        <Field label="Date of birth"><input type="date" value={form.dob} onChange={(e) => set("dob", e.target.value)} /></Field>
        <Field label="Microchip / Reg. no."><input value={form.regNo} onChange={(e) => set("regNo", e.target.value)} placeholder="e.g. KE-2024-0091" /></Field>
        <Field label="Sex">
          <select value={form.sex} onChange={(e) => set("sex", e.target.value)}>
            <option>Female</option><option>Male</option>
          </select>
        </Field>
        <Field label="Status">
          <select value={form.status} onChange={(e) => set("status", e.target.value)}>
            <option>Active</option><option>Retired</option><option>Sold</option>
          </select>
        </Field>
      </div>

      <FileDrop label="Profile photo" accept="image/*" existing={form.photo ? [{ id: "p", name: "Profile photo", type: "image" }] : []}
        onFile={(res) => set("photo", res.dataURL)}
        onRemoveExisting={() => set("photo", null)} />

      <FileDrop label="Certificates (pedigree, health clearances)" accept="image/*,application/pdf" multiple
        existing={form.certificates}
        onFile={(res) => set("certificates", [...form.certificates, { id: uid(), name: res.name, dataURL: res.dataURL, type: res.type }])}
        onRemoveExisting={(id) => set("certificates", form.certificates.filter((c) => c.id !== id))} />

      <div className="modal-actions">
        {onDelete && <button className="btn btn-danger-ghost" onClick={onDelete}><Icon name="trash" size={15} /> Remove dog</button>}
        <div className="spacer" />
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!form.name.trim()} onClick={() => onSave({ ...form, id: dog?.id })}>
          <Icon name="check" size={15} /> Save dog
        </button>
      </div>
    </Modal>
  );
}

/* ============================================================
   HEAT & BREEDING TRACKER
   ============================================================ */

function HeatTrackerView({ data, mutate }) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);

  const openNew = () => { setEditing(null); setShowModal(true); };

  const saveHeat = ({ heatRecord, createMating, sireInfo }) => {
    mutate((d) => {
      let heats = editing
        ? d.heats.map((h) => (h.id === heatRecord.id ? heatRecord : h))
        : [...d.heats, { ...heatRecord, id: uid() }];

      let matings = d.matings;
      const finalHeat = heats.find((h) => (editing ? h.id === heatRecord.id : true) && h.dogId === heatRecord.dogId && h.heatStart === heatRecord.heatStart) || heatRecord;

      if (createMating && heatRecord.status === "Mated") {
        const dam = d.dogs.find((dg) => dg.id === heatRecord.dogId);
        const matingId = uid();
        const newMating = {
          id: matingId,
          damId: dam?.id || "",
          damName: dam?.name || "Unknown",
          sireId: sireInfo.sireId || "",
          sireName: sireInfo.sireName || "Unassigned sire",
          matingDate: heatRecord.breedingDate,
          expectedWhelpingDate: addDays(heatRecord.breedingDate, 63),
          source: "heat-tracker",
          heatId: heatRecord.id || null,
        };
        matings = [...matings, newMating];
        heats = heats.map((h) => (h === finalHeat || h.id === finalHeat.id ? { ...h, matingId } : h));
      }
      return { ...d, heats, matings };
    });
    setShowModal(false);
  };

  const removeHeat = (id) => {
    mutate((d) => ({ ...d, heats: d.heats.filter((h) => h.id !== id) }));
    setShowModal(false);
  };

  const sorted = [...data.heats].sort((a, b) => (b.heatStart || "").localeCompare(a.heatStart || ""));

  return (
    <div className="view-pad">
      <div className="view-head">
        <div>
          <h1>Heat Tracker</h1>
          <p className="view-sub">Breeding date and next-expected-heat are calculated for you.</p>
        </div>
        <button className="btn btn-primary" onClick={openNew} disabled={data.dogs.length === 0}><Icon name="plus" size={16} /> Log heat cycle</button>
      </div>

      {data.dogs.length === 0 ? (
        <EmptyState icon="heat" title="Add a dog first" body="You'll need at least one dog on file before you can log a heat cycle." />
      ) : sorted.length === 0 ? (
        <EmptyState icon="heat" title="No heat cycles logged" body="Log a heat start date and LeashLink will calculate the breeding window and next expected heat automatically." actionLabel="Log heat cycle" onAction={openNew} />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Dog</th><th>Heat start</th><th>Status</th><th>Breeding date</th><th>Next expected heat</th><th></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((h) => {
                const dog = data.dogs.find((d) => d.id === h.dogId);
                return (
                  <tr key={h.id} onClick={() => { setEditing(h); setShowModal(true); }} className="row-clickable">
                    <td className="cell-strong">{dog?.name || "Unknown dog"}</td>
                    <td>{fmtDate(h.heatStart)}</td>
                    <td><Badge tone={h.status === "Mated" ? "green" : h.status === "Skipped" ? "slate" : "amber"}>{h.status || "Pending"}</Badge></td>
                    <td>{fmtDate(h.breedingDate)}</td>
                    <td>{fmtDate(h.expectedHeatDate)}</td>
                    <td>{h.matingId && <Badge tone="sky">Linked to mating</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <HeatModal heat={editing} dogs={data.dogs} onClose={() => setShowModal(false)} onSave={saveHeat}
          onDelete={editing ? () => removeHeat(editing.id) : null} />
      )}
    </div>
  );
}

function HeatModal({ heat, dogs, onClose, onSave, onDelete }) {
  const females = dogs.filter((d) => d.sex === "Female");
  const males = dogs.filter((d) => d.sex === "Male");
  const [dogId, setDogId] = useState(heat?.dogId || females[0]?.id || "");
  const [heatStart, setHeatStart] = useState(heat?.heatStart || todayISO());
  const [status, setStatus] = useState(heat?.status || "");
  const [sireId, setSireId] = useState("");
  const [sireCustom, setSireCustom] = useState("");
  const alreadyLinked = !!heat?.matingId;

  const breedingDate = addDays(heatStart, 9);
  const expectedHeatDate = addMonths(heatStart, 6);

  const submit = () => {
    const heatRecord = {
      id: heat?.id,
      dogId,
      heatStart,
      status,
      breedingDate,
      expectedHeatDate,
      matingId: heat?.matingId || null,
    };
    const sire = males.find((m) => m.id === sireId);
    onSave({
      heatRecord,
      createMating: status === "Mated" && !alreadyLinked,
      sireInfo: { sireId: sire?.id || "", sireName: sire ? sire.name : sireCustom.trim() },
    });
  };

  return (
    <Modal title={heat ? "Edit heat cycle" : "Log heat cycle"} onClose={onClose}>
      <div className="form-grid-2">
        <Field label="Dog">
          <select value={dogId} onChange={(e) => setDogId(e.target.value)} disabled={females.length === 0}>
            {females.length === 0 && <option value="">No female dogs on file</option>}
            {females.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Field>
        <Field label="Heat start date">
          <input type="date" value={heatStart} onChange={(e) => setHeatStart(e.target.value)} />
        </Field>
        <Field label="Status">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Pending</option>
            <option value="Mated">Mated</option>
            <option value="Skipped">Skipped</option>
          </select>
        </Field>
      </div>

      <div className="calc-row">
        <div className="calc-chip"><span>Breeding date</span><strong>{fmtDate(breedingDate)}</strong><em>heat start + 9 days</em></div>
        <div className="calc-chip"><span>Next expected heat</span><strong>{fmtDate(expectedHeatDate)}</strong><em>heat start + 6 months</em></div>
      </div>

      {status === "Mated" && !alreadyLinked && (
        <div className="automation-box">
          <div className="automation-title"><Icon name="check" size={15} /> Marking this "Mated" will automatically create a linked record in Matings &amp; Litters.</div>
          <div className="form-grid-2">
            <Field label="Sire (if on file)">
              <select value={sireId} onChange={(e) => setSireId(e.target.value)}>
                <option value="">— Not on file —</option>
                {males.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
            {!sireId && (
              <Field label="Sire name (external stud)">
                <input value={sireCustom} onChange={(e) => setSireCustom(e.target.value)} placeholder="e.g. Neighbour's stud, Rex" />
              </Field>
            )}
          </div>
        </div>
      )}
      {status === "Mated" && alreadyLinked && (
        <div className="automation-box automation-done"><Icon name="check" size={15} /> Already linked to a mating record.</div>
      )}

      <div className="modal-actions">
        {onDelete && <button className="btn btn-danger-ghost" onClick={onDelete}><Icon name="trash" size={15} /> Delete</button>}
        <div className="spacer" />
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!dogId || !heatStart} onClick={submit}><Icon name="check" size={15} /> Save</button>
      </div>
    </Modal>
  );
}

/* ============================================================
   MATINGS & LITTERS
   ============================================================ */

function LittersView({ data, mutate }) {
  const [matingModal, setMatingModal] = useState(false);
  const [litterModal, setLitterModal] = useState(null); // mating object or 'edit' target

  const saveMating = (mating) => {
    mutate((d) => ({ ...d, matings: [...d.matings, { ...mating, id: uid(), source: "manual" }] }));
    setMatingModal(false);
  };
  const removeMating = (id) => {
    mutate((d) => ({ ...d, matings: d.matings.filter((m) => m.id !== id), litters: d.litters.filter((l) => l.matingId !== id) }));
  };

  const saveLitter = (litter) => {
    mutate((d) => {
      const exists = d.litters.some((l) => l.id === litter.id);
      return { ...d, litters: exists ? d.litters.map((l) => (l.id === litter.id ? litter : l)) : [...d.litters, { ...litter, id: uid() }] };
    });
    setLitterModal(null);
  };
  const removeLitter = (id) => {
    mutate((d) => ({ ...d, litters: d.litters.filter((l) => l.id !== id) }));
    setLitterModal(null);
  };

  const sortedMatings = [...data.matings].sort((a, b) => (b.matingDate || "").localeCompare(a.matingDate || ""));

  return (
    <div className="view-pad">
      <div className="view-head">
        <div>
          <h1>Matings &amp; Litters</h1>
          <p className="view-sub">Expected whelping date is calculated as mating date + 63 days.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setMatingModal(true)}><Icon name="plus" size={16} /> Add mating</button>
      </div>

      {sortedMatings.length === 0 ? (
        <EmptyState icon="litter" title="No matings recorded yet" body="Add a mating manually, or mark a heat cycle as “Mated” in the Heat Tracker to create one automatically." actionLabel="Add mating" onAction={() => setMatingModal(true)} />
      ) : (
        <div className="mating-list">
          {sortedMatings.map((m) => {
            const litter = data.litters.find((l) => l.matingId === m.id);
            return (
              <div className="mating-card" key={m.id}>
                <div className="mating-top">
                  <div>
                    <div className="mating-pair">{m.damName} <span className="cross">×</span> {m.sireName}</div>
                    <div className="mating-dates">
                      Mated {fmtDate(m.matingDate)}
                      {m.source === "heat-tracker" && <Badge tone="sky">From heat tracker</Badge>}
                    </div>
                  </div>
                  <button className="icon-btn" onClick={() => removeMating(m.id)} aria-label="Remove mating"><Icon name="trash" size={16} /></button>
                </div>
                <div className="mating-mid">
                  <div className="calc-chip"><span>Expected whelping</span><strong>{fmtDate(m.expectedWhelpingDate)}</strong><em>mating date + 63 days</em></div>
                  {(() => { const dt = daysUntil(m.expectedWhelpingDate); return dt !== null && dt >= 0 && !litter ? <Badge tone="amber">{dt === 0 ? "Due today" : `Due in ${dt}d`}</Badge> : null; })()}
                </div>

                {litter ? (
                  <div className="litter-summary" onClick={() => setLitterModal({ mating: m, litter })}>
                    <div className="litter-summary-row">
                      <span><strong>{litter.totalSize}</strong> puppies</span>
                      <span>{litter.males}M / {litter.females}F</span>
                      <span>Labor: {litter.laborDuration || "—"}</span>
                      <Icon name="edit" size={14} />
                    </div>
                    {litter.puppies?.length > 0 && (
                      <div className="puppy-chip-row">
                        {litter.puppies.map((p) => (
                          <span key={p.id} className={`puppy-chip puppy-${p.status?.toLowerCase()}`}>{p.name || p.sex} · {p.status}</span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <button className="btn btn-ghost btn-sm" onClick={() => setLitterModal({ mating: m, litter: null })}>
                    <Icon name="plus" size={14} /> Record litter details
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {matingModal && <MatingModal dogs={data.dogs} onClose={() => setMatingModal(false)} onSave={saveMating} />}
      {litterModal && (
        <LitterModal mating={litterModal.mating} litter={litterModal.litter}
          onClose={() => setLitterModal(null)} onSave={saveLitter}
          onDelete={litterModal.litter ? () => removeLitter(litterModal.litter.id) : null} />
      )}
    </div>
  );
}

function MatingModal({ dogs, onClose, onSave }) {
  const females = dogs.filter((d) => d.sex === "Female");
  const males = dogs.filter((d) => d.sex === "Male");
  const [damId, setDamId] = useState(females[0]?.id || "");
  const [sireId, setSireId] = useState("");
  const [sireCustom, setSireCustom] = useState("");
  const [matingDate, setMatingDate] = useState(todayISO());

  const expected = addDays(matingDate, 63);

  const submit = () => {
    const dam = females.find((f) => f.id === damId);
    const sire = males.find((m) => m.id === sireId);
    onSave({
      damId: dam?.id || "", damName: dam?.name || "Unknown dam",
      sireId: sire?.id || "", sireName: sire ? sire.name : (sireCustom.trim() || "Unassigned sire"),
      matingDate, expectedWhelpingDate: expected,
    });
  };

  return (
    <Modal title="Add mating">
      <div className="form-grid-2">
        <Field label="Dam (female)">
          <select value={damId} onChange={(e) => setDamId(e.target.value)}>
            {females.length === 0 && <option value="">No female dogs on file</option>}
            {females.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Field>
        <Field label="Sire (if on file)">
          <select value={sireId} onChange={(e) => setSireId(e.target.value)}>
            <option value="">— External / not on file —</option>
            {males.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
        {!sireId && (
          <Field label="Sire name (external stud)">
            <input value={sireCustom} onChange={(e) => setSireCustom(e.target.value)} placeholder="e.g. Stud owner's dog" />
          </Field>
        )}
        <Field label="Mating date">
          <input type="date" value={matingDate} onChange={(e) => setMatingDate(e.target.value)} />
        </Field>
      </div>
      <div className="calc-row">
        <div className="calc-chip"><span>Expected whelping date</span><strong>{fmtDate(expected)}</strong><em>mating date + 63 days</em></div>
      </div>
      <div className="modal-actions">
        <div className="spacer" />
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!damId} onClick={submit}><Icon name="check" size={15} /> Save mating</button>
      </div>
    </Modal>
  );
}

function LitterModal({ mating, litter, onClose, onSave, onDelete }) {
  const [laborDuration, setLaborDuration] = useState(litter?.laborDuration || "");
  const [males, setMales] = useState(litter?.males ?? 0);
  const [females, setFemales] = useState(litter?.females ?? 0);
  const [puppies, setPuppies] = useState(litter?.puppies || []);
  const totalSize = Number(males || 0) + Number(females || 0);

  const addPuppy = () => setPuppies([...puppies, { id: uid(), name: "", sex: "Male", status: "Available", color: "" }]);
  const updatePuppy = (id, patch) => setPuppies(puppies.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const removePuppy = (id) => setPuppies(puppies.filter((p) => p.id !== id));

  const submit = () => {
    onSave({
      id: litter?.id,
      matingId: mating.id,
      laborDuration,
      males: Number(males || 0),
      females: Number(females || 0),
      totalSize,
      puppies,
    });
  };

  return (
    <Modal title={`Litter — ${mating.damName} × ${mating.sireName}`} wide>
      <div className="form-grid-2">
        <Field label="Labor duration" hint="e.g. 4h 20m"><input value={laborDuration} onChange={(e) => setLaborDuration(e.target.value)} placeholder="e.g. 3h 45m" /></Field>
        <Field label="Total litter size"><input value={totalSize} disabled /></Field>
        <Field label="Males"><input type="number" min="0" value={males} onChange={(e) => setMales(e.target.value)} /></Field>
        <Field label="Females"><input type="number" min="0" value={females} onChange={(e) => setFemales(e.target.value)} /></Field>
      </div>

      <div className="puppy-section">
        <div className="panel-head"><h3>Puppies</h3><button className="btn btn-ghost btn-sm" onClick={addPuppy}><Icon name="plus" size={13} /> Add puppy</button></div>
        {puppies.length === 0 ? <div className="panel-empty">No individual puppies logged yet.</div> : (
          <div className="puppy-rows">
            {puppies.map((p) => (
              <div className="puppy-row" key={p.id}>
                <input placeholder="Name / ID" value={p.name} onChange={(e) => updatePuppy(p.id, { name: e.target.value })} />
                <select value={p.sex} onChange={(e) => updatePuppy(p.id, { sex: e.target.value })}><option>Male</option><option>Female</option></select>
                <input placeholder="Color/markings" value={p.color} onChange={(e) => updatePuppy(p.id, { color: e.target.value })} />
                <select value={p.status} onChange={(e) => updatePuppy(p.id, { status: e.target.value })}>
                  <option>Available</option><option>Reserved</option><option>Sold</option><option>Kept</option>
                </select>
                <button className="icon-btn" onClick={() => removePuppy(p.id)}><Icon name="trash" size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="modal-actions">
        {onDelete && <button className="btn btn-danger-ghost" onClick={onDelete}><Icon name="trash" size={15} /> Delete litter</button>}
        <div className="spacer" />
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={submit}><Icon name="check" size={15} /> Save litter</button>
      </div>
    </Modal>
  );
}

/* ============================================================
   FINANCIAL LEDGER
   ============================================================ */

const CATEGORIES = ["Vet", "Food", "Sale", "Stud Fee", "Grooming", "Supplies", "Registration", "Other"];

function FinancesView({ data, mutate }) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [typeFilter, setTypeFilter] = useState("All");

  const openNew = () => { setEditing(null); setShowModal(true); };

  const save = (record) => {
    mutate((d) => {
      const exists = d.finances.some((f) => f.id === record.id);
      return { ...d, finances: exists ? d.finances.map((f) => (f.id === record.id ? record : f)) : [...d.finances, { ...record, id: uid() }] };
    });
    setShowModal(false);
  };
  const remove = (id) => {
    mutate((d) => ({ ...d, finances: d.finances.filter((f) => f.id !== id) }));
    setShowModal(false);
  };

  const filtered = data.finances.filter((f) => typeFilter === "All" || f.type === typeFilter)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  const income = data.finances.filter((f) => f.type === "Income").reduce((s, f) => s + Number(f.amount || 0), 0);
  const expense = data.finances.filter((f) => f.type === "Expense").reduce((s, f) => s + Number(f.amount || 0), 0);

  return (
    <div className="view-pad">
      <div className="view-head">
        <div>
          <h1>Finances</h1>
          <p className="view-sub">Every income and expense, with receipts attached.</p>
        </div>
        <button className="btn btn-primary" onClick={openNew}><Icon name="plus" size={16} /> Add transaction</button>
      </div>

      <div className="stat-grid stat-grid-3">
        <StatCard icon="arrowUp" tone="green" label="Total income" value={fmtMoney(income)} />
        <StatCard icon="arrowDown" tone="red" label="Total expenses" value={fmtMoney(expense)} />
        <StatCard icon="finance" tone={income - expense >= 0 ? "deep" : "red"} label="Net" value={fmtMoney(income - expense)} />
      </div>

      <div className="chip-filter">
        {["All", "Income", "Expense"].map((s) => (
          <button key={s} className={`chip-filter-btn ${typeFilter === s ? "chip-active" : ""}`} onClick={() => setTypeFilter(s)}>{s}</button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon="finance" title="No transactions yet" body="Log income and expenses to see your kennel's financial picture, receipts included." actionLabel="Add transaction" onAction={openNew} />
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Type</th><th>Category</th><th>Description</th><th>Amount</th><th></th></tr></thead>
            <tbody>
              {filtered.map((f) => (
                <tr key={f.id} className="row-clickable" onClick={() => { setEditing(f); setShowModal(true); }}>
                  <td>{fmtDate(f.date)}</td>
                  <td><Badge tone={f.type === "Income" ? "green" : "red"}>{f.type}</Badge></td>
                  <td>{f.category}</td>
                  <td className="cell-truncate">{f.description || "—"}</td>
                  <td className={f.type === "Income" ? "amount-pos" : "amount-neg"}>{f.type === "Income" ? "+" : "−"}{fmtMoney(f.amount)}</td>
                  <td>{f.receipt && <Icon name="doc" size={15} style={{ opacity: 0.5 }} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showModal && <FinanceModal record={editing} onClose={() => setShowModal(false)} onSave={save} onDelete={editing ? () => remove(editing.id) : null} />}
    </div>
  );
}

function FinanceModal({ record, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(record || {
    date: todayISO(), type: "Expense", category: "Vet", amount: "", description: "", receipt: null, commLog: [],
  });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Modal title={record ? "Edit transaction" : "Add transaction"}>
      <div className="form-grid-2">
        <Field label="Date"><input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} /></Field>
        <Field label="Type">
          <select value={form.type} onChange={(e) => set("type", e.target.value)}><option>Income</option><option>Expense</option></select>
        </Field>
        <Field label="Category">
          <select value={form.category} onChange={(e) => set("category", e.target.value)}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Amount (KSH)"><input type="number" min="0" value={form.amount} onChange={(e) => set("amount", e.target.value)} placeholder="0" /></Field>
      </div>
      <Field label="Description"><textarea rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="What's this for?" /></Field>

      <FileDrop label="Receipt (image or PDF)" accept="image/*,application/pdf"
        existing={form.receipt ? [{ id: "r", name: "Receipt", type: "image" }] : []}
        onFile={(res) => set("receipt", res.dataURL)}
        onRemoveExisting={() => set("receipt", null)} />

      <FileDrop label="Communication log (buyer / stud owner messages)" accept="image/*,application/pdf,text/plain" multiple
        existing={form.commLog}
        onFile={(res) => set("commLog", [...form.commLog, { id: uid(), name: res.name, dataURL: res.dataURL, type: res.type }])}
        onRemoveExisting={(id) => set("commLog", form.commLog.filter((c) => c.id !== id))} />

      <div className="modal-actions">
        {onDelete && <button className="btn btn-danger-ghost" onClick={onDelete}><Icon name="trash" size={15} /> Delete</button>}
        <div className="spacer" />
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!form.amount} onClick={() => onSave({ ...form, id: record?.id })}>
          <Icon name="check" size={15} /> Save transaction
        </button>
      </div>
    </Modal>
  );
}

/* ============================================================
   BILLING
   ============================================================ */

function BillingView({ account, onSubscribe }) {
  const [paying, setPaying] = useState(false);
  const [phone, setPhone] = useState("");
  const trialEnd = new Date(account.trialEnd);
  const trialDaysLeft = Math.max(0, Math.ceil((trialEnd - new Date()) / 86400000));
  const inTrial = !account.subscribed && trialDaysLeft > 0;
  const expired = !account.subscribed && trialDaysLeft <= 0;

  const pay = () => {
    setPaying(true);
    setTimeout(() => {
      setPaying(false);
      onSubscribe();
    }, 1800);
  };

  return (
    <div className="view-pad">
      <div className="view-head"><div><h1>Billing</h1><p className="view-sub">Your plan and payment details.</p></div></div>

      <div className="billing-grid">
        <div className="panel billing-status">
          <h3>Current status</h3>
          {account.subscribed ? (
            <>
              <Badge tone="green">Subscribed</Badge>
              <p className="billing-line">300 KSH/month · renews {fmtDate(account.subscriptionRenewsAt?.slice(0, 10))}</p>
            </>
          ) : inTrial ? (
            <>
              <Badge tone="amber">Free trial</Badge>
              <p className="billing-line">{trialDaysLeft} day{trialDaysLeft === 1 ? "" : "s"} left in your free trial.</p>
            </>
          ) : (
            <>
              <Badge tone="red">Trial ended</Badge>
              <p className="billing-line">Subscribe to keep using LeashLink.</p>
            </>
          )}
        </div>

        <div className="panel billing-pay">
          <h3>Subscribe — 300 KSH / month</h3>
          <p className="billing-line">Full access to Dogs, Heat Tracker, Litters and Finances, billed monthly.</p>
          <Field label="M-Pesa phone number">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07XX XXX XXX" />
          </Field>
          <button className="btn btn-primary btn-block" disabled={paying || account.subscribed} onClick={pay}>
            {paying ? "Waiting for M-Pesa confirmation…" : account.subscribed ? "Already subscribed" : "Pay 300 KSH via M-Pesa"}
          </button>
          <p className="billing-note">This demo simulates an STK push and confirms automatically after a few seconds.</p>
        </div>
      </div>

      <div className="panel billing-disclosure">
        <h3>What's real here, and what a production launch still needs</h3>
        <ul>
          <li><strong>Working now:</strong> account creation, 7-day trial timer, the 300 KSH paywall gate, and every calculation (breeding date, expected heat, expected whelping) — all enforced live in this prototype.</li>
          <li><strong>Simulated:</strong> the M-Pesa payment above is mocked — it doesn't move real money. A live version needs Safaricom's Daraja API (or Stripe) wired up through a real backend server, with your business's paybill/till credentials.</li>
          <li><strong>Simplified storage:</strong> photos, certificates and receipts are stored as part of your account data in this environment rather than a dedicated object store like Amazon S3 or Cloudflare R2, which a production deployment would use for larger files and stronger access control.</li>
        </ul>
      </div>
    </div>
  );
}

/* ============================================================
   PAYWALL
   ============================================================ */

function PaywallOverlay({ account, onSubscribe }) {
  const [paying, setPaying] = useState(false);
  const [phone, setPhone] = useState("");
  const pay = () => {
    setPaying(true);
    setTimeout(() => { setPaying(false); onSubscribe(); }, 1800);
  };
  return (
    <div className="paywall-backdrop">
      <div className="paywall-card">
        <LeashMark size={32} />
        <h2>Your free trial has ended</h2>
        <p>Subscribe for 300 KSH/month to keep managing {account.kennelName}'s dogs, heat cycles, litters and finances.</p>
        <Field label="M-Pesa phone number"><input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07XX XXX XXX" /></Field>
        <button className="btn btn-primary btn-block" disabled={paying} onClick={pay}>
          {paying ? "Waiting for M-Pesa confirmation…" : "Pay 300 KSH via M-Pesa"}
        </button>
        <p className="billing-note">Simulated payment for this prototype — confirms automatically.</p>
      </div>
    </div>
  );
}

/* ============================================================
   ERROR BOUNDARY — surfaces real render errors instead of a
   silent blank/stuck screen.
   ============================================================ */

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error("LeashLink render error:", error, info); }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 40, fontFamily: "monospace", background: "#FBEAE8", color: "#7A2015", minHeight: "100vh" }}>
          <h2 style={{ marginBottom: 10 }}>LeashLink hit an error</h2>
          <p style={{ marginBottom: 14 }}>Please share this message so it can be fixed:</p>
          <pre style={{ whiteSpace: "pre-wrap", background: "#fff", padding: 14, borderRadius: 8 }}>{String(this.state.error?.stack || this.state.error)}</pre>
          <button style={{ marginTop: 16, padding: "8px 16px", borderRadius: 8, border: "none", background: "#0B3D66", color: "#fff", cursor: "pointer" }}
            onClick={() => this.setState({ error: null })}>Try to continue</button>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ============================================================
   ROOT APP
   ============================================================ */

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}

function AppInner() {
  const [booting, setBooting] = useState(true);
  const [accounts, setAccounts] = useState([]);
  const [account, setAccount] = useState(null);
  const [data, setData] = useState(emptyData());
  const [view, setView] = useState("dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [storageWarning, setStorageWarning] = useState(false);
  const pendingAccountRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const accs = await loadAccounts();
        setAccounts(accs);
      } catch (e) {
        console.error("LeashLink: boot load failed", e);
      }
      setBooting(false);
    })();
  }, []);

  const enterApp = (acc) => {
    setAccount(acc);
    setView("dashboard");
    setAuthBusy(false);
    pendingAccountRef.current = null;
  };

  const handleAuth = async (acc, isNew) => {
    pendingAccountRef.current = acc;
    setAuthBusy(true);
    try {
      if (isNew) {
        const accs = [...accounts, acc];
        setAccounts(accs);
        const ok1 = await saveAccounts(accs);
        const ok2 = await saveAccountData(acc.id, emptyData());
        if (!ok1 || !ok2) setStorageWarning(true);
        setData(emptyData());
      } else {
        const existing = await loadAccountData(acc.id);
        setData(existing || emptyData());
      }
    } catch (e) {
      console.error("LeashLink: auth flow error", e);
      setStorageWarning(true);
    } finally {
      // Always let the person into the app — persistence is best-effort,
      // it should never trap someone on the registration or login screen.
      enterApp(acc);
    }
  };

  const forceEnter = () => {
    if (pendingAccountRef.current) {
      setStorageWarning(true);
      enterApp(pendingAccountRef.current);
    }
  };

  const logout = () => { setAccount(null); setData(emptyData()); setView("dashboard"); };

  const mutate = (updater) => {
    setData((prev) => {
      const next = updater(prev);
      saveAccountData(account.id, next);
      return next;
    });
  };

  const subscribe = async () => {
    const now = new Date();
    const updated = { ...account, subscribed: true, subscriptionRenewsAt: new Date(now.getTime() + 30 * 86400000).toISOString() };
    const next = accounts.map((a) => (a.id === account.id ? updated : a));
    setAccounts(next);
    setAccount(updated);
    await saveAccounts(next);
  };

  if (booting) {
    return <div className="boot-screen"><LeashMark size={34} /></div>;
  }

  if (!account) {
    return (
      <>
        <GlobalStyle />
        <AuthScreen onAuth={handleAuth} accounts={accounts} busy={authBusy} forceEnter={forceEnter} />
      </>
    );
  }

  const trialDaysLeft = Math.max(0, Math.ceil((new Date(account.trialEnd) - new Date()) / 86400000));
  const locked = !account.subscribed && trialDaysLeft <= 0;

  const trialBadge = account.subscribed
    ? <span className="trial-pill trial-ok">Subscribed</span>
    : trialDaysLeft > 0
      ? <span className="trial-pill trial-warn">{trialDaysLeft}d trial left</span>
      : <span className="trial-pill trial-bad">Trial ended</span>;

  return (
    <div className="app-shell">
      <GlobalStyle />
      <Sidebar view={view} setView={setView} kennelName={account.kennelName} onLogout={logout}
        mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} trialBadge={trialBadge} />
      <div className="app-main">
        <div className="topbar">
          <button className="icon-btn mobile-only" onClick={() => setMobileOpen(true)}><Icon name="menu" size={20} /></button>
          <div className="topbar-title">{NAV.find((n) => n.key === view)?.label}</div>
          {trialBadge}
        </div>
        {storageWarning && (
          <div className="storage-warning">
            <span>Changes may not be saving between sessions right now — the app still works, but treat this session as temporary until it's resolved.</span>
            <button className="icon-btn" onClick={() => setStorageWarning(false)} aria-label="Dismiss"><Icon name="close" size={14} /></button>
          </div>
        )}
        <div className="app-content">
          {locked && view !== "billing" ? (
            <BillingView account={account} onSubscribe={subscribe} />
          ) : view === "dashboard" ? <Dashboard data={data} setView={setView} />
          : view === "dogs" ? <DogsView data={data} mutate={mutate} />
          : view === "heat" ? <HeatTrackerView data={data} mutate={mutate} />
          : view === "litters" ? <LittersView data={data} mutate={mutate} />
          : view === "finances" ? <FinancesView data={data} mutate={mutate} />
          : view === "billing" ? <BillingView account={account} onSubscribe={subscribe} />
          : null}
        </div>
      </div>
      {locked && view !== "billing" && <PaywallOverlay account={account} onSubscribe={subscribe} />}
    </div>
  );
}

/* ============================================================
   STYLE
   ============================================================ */

function GlobalStyle() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Sora:wght@500;600;700;800&family=Inter:wght@400;500;600;700&display=swap');

      :root{
        --deep-blue:#0B3D66;
        --deep-blue-dark:#072849;
        --sky-blue:#2C86C7;
        --sky-blue-light:#5AA6DA;
        --ice-blue:#E9F3FB;
        --ice-blue-mid:#CFE7F7;
        --slate-900:#152233;
        --slate-700:#3A4A5E;
        --slate-500:#6B7A8D;
        --slate-300:#D4DEE7;
        --slate-100:#F4F8FB;
        --white:#FFFFFF;
        --green:#1C8A5D;
        --green-bg:#E5F5EC;
        --red:#C0392B;
        --red-bg:#FBEAE8;
        --amber:#A9701C;
        --amber-bg:#FBF1E1;
      }

      *{ box-sizing:border-box; }
      .ll-root, .app-shell, .auth-shell, .boot-screen { font-family:'Inter',system-ui,sans-serif; color:var(--slate-900); }
      h1,h2,h3{ font-family:'Sora',system-ui,sans-serif; margin:0; letter-spacing:-0.01em; }
      p{ margin:0; }
      button{ font-family:inherit; cursor:pointer; }
      input,select,textarea{ font-family:inherit; }

      .boot-screen{ height:100vh; display:flex; align-items:center; justify-content:center; background:var(--deep-blue); color:var(--ice-blue); }

      /* ---------- Auth ---------- */
      .auth-shell{ display:grid; grid-template-columns: 1.1fr 1fr; min-height:640px; background:var(--white); border-radius:18px; overflow:hidden; box-shadow:0 20px 60px rgba(11,61,102,0.18); }
      .auth-visual{ background:linear-gradient(160deg,var(--deep-blue),var(--deep-blue-dark)); color:var(--white); padding:44px 40px; display:flex; flex-direction:column; justify-content:space-between; position:relative; overflow:hidden; }
      .auth-brand{ display:flex; align-items:center; gap:10px; font-family:'Sora'; font-weight:700; font-size:19px; }
      .auth-visual-copy h1{ font-size:34px; line-height:1.15; font-weight:700; margin-bottom:14px; max-width:380px; }
      .auth-visual-copy p{ color:rgba(255,255,255,0.78); font-size:15px; line-height:1.6; max-width:360px; }
      .leash-line{ margin-top:10px; }
      .auth-form-side{ display:flex; align-items:center; justify-content:center; padding:40px; }
      .auth-card{ width:100%; max-width:360px; }
      .auth-tabs{ display:flex; background:var(--slate-100); border-radius:10px; padding:4px; margin-bottom:22px; }
      .auth-tabs button{ flex:1; border:none; background:transparent; padding:9px 10px; border-radius:8px; font-weight:600; font-size:13.5px; color:var(--slate-500); }
      .auth-tabs button.active{ background:var(--white); color:var(--deep-blue); box-shadow:0 1px 4px rgba(11,61,102,0.15); }
      .auth-card h2{ font-size:22px; margin-bottom:4px; }
      .auth-sub{ color:var(--slate-500); font-size:13.5px; margin-bottom:20px; display:block; }
      .auth-foot{ text-align:center; margin-top:16px; font-size:13.5px; color:var(--slate-500); }
      .linklike{ background:none; border:none; color:var(--sky-blue); font-weight:600; padding:0; }
      .form-error{ background:var(--red-bg); color:var(--red); font-size:13px; padding:9px 12px; border-radius:8px; margin-bottom:14px; }
      .form-error-neutral{ background:var(--slate-100); color:var(--slate-700); margin-top:10px; margin-bottom:0; text-align:center; }

      /* ---------- Fields / inputs ---------- */
      .field{ display:flex; flex-direction:column; gap:6px; margin-bottom:14px; }
      .field-label{ font-size:12.5px; font-weight:600; color:var(--slate-700); }
      .field-hint{ font-size:11.5px; color:var(--slate-500); }
      input, select, textarea{
        border:1.5px solid var(--slate-300); border-radius:9px; padding:9px 11px; font-size:14px; color:var(--slate-900); background:var(--white); outline:none; transition:border-color .15s;
      }
      input:disabled{ background:var(--slate-100); color:var(--slate-500); }
      input:focus, select:focus, textarea:focus{ border-color:var(--sky-blue); box-shadow:0 0 0 3px rgba(44,134,199,0.15); }
      textarea{ resize:vertical; font-family:inherit; }

      /* ---------- Buttons ---------- */
      .btn{ display:inline-flex; align-items:center; gap:7px; border-radius:9px; border:1.5px solid transparent; padding:10px 16px; font-weight:600; font-size:13.5px; transition:transform .1s, opacity .15s; }
      .btn:active{ transform:scale(0.98); }
      .btn:disabled{ opacity:0.5; cursor:not-allowed; }
      .btn-primary{ background:var(--deep-blue); color:var(--white); }
      .btn-primary:hover:not(:disabled){ background:var(--deep-blue-dark); }
      .btn-ghost{ background:var(--white); border-color:var(--slate-300); color:var(--slate-700); }
      .btn-ghost:hover{ border-color:var(--sky-blue); color:var(--sky-blue); }
      .btn-danger-ghost{ background:var(--white); border-color:var(--red-bg); color:var(--red); }
      .btn-danger-ghost:hover{ background:var(--red-bg); }
      .btn-block{ width:100%; justify-content:center; }
      .btn-sm{ padding:6px 11px; font-size:12.5px; }
      .icon-btn{ background:none; border:none; color:var(--slate-500); padding:6px; border-radius:7px; display:inline-flex; }
      .icon-btn:hover{ background:var(--slate-100); color:var(--slate-900); }

      /* ---------- App shell ---------- */
      .app-shell{ display:flex; min-height:100vh; background:var(--slate-100); }
      .sidebar{ width:236px; flex-shrink:0; background:var(--deep-blue); color:var(--white); display:flex; flex-direction:column; padding:20px 14px; }
      .sidebar-brand{ display:flex; align-items:center; gap:9px; font-family:'Sora'; font-weight:700; font-size:17px; padding:6px 8px 18px; }
      .sidebar-kennel{ display:flex; align-items:center; gap:10px; background:rgba(255,255,255,0.07); border-radius:12px; padding:10px; margin-bottom:14px; }
      .kennel-avatar{ width:34px; height:34px; border-radius:9px; background:var(--sky-blue); display:flex; align-items:center; justify-content:center; font-weight:700; font-family:'Sora'; flex-shrink:0; }
      .kennel-name{ font-weight:600; font-size:13.5px; line-height:1.3; }
      .trial-pill{ display:inline-block; font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:20px; margin-top:3px; }
      .trial-ok{ background:rgba(28,138,93,0.25); color:#BEEBD3; }
      .trial-warn{ background:rgba(233,180,60,0.25); color:#F4D99A; }
      .trial-bad{ background:rgba(192,57,43,0.3); color:#F5B5AD; }
      .sidebar-nav{ display:flex; flex-direction:column; gap:2px; flex:1; margin-top:6px; }
      .nav-item{ display:flex; align-items:center; gap:11px; background:none; border:none; color:rgba(255,255,255,0.72); padding:10px 12px; border-radius:9px; font-size:14px; font-weight:500; text-align:left; }
      .nav-item:hover{ background:rgba(255,255,255,0.06); color:var(--white); }
      .nav-active{ background:var(--sky-blue); color:var(--white) !important; }
      .nav-logout{ margin-top:8px; color:rgba(255,255,255,0.55); }
      .sidebar-scrim{ display:none; }

      .app-main{ flex:1; min-width:0; display:flex; flex-direction:column; }
      .topbar{ display:none; }
      .storage-warning{ display:flex; align-items:center; justify-content:space-between; gap:10px; background:var(--amber-bg); color:var(--amber); font-size:12.5px; font-weight:600; padding:9px 18px; }
      .app-content{ flex:1; overflow-y:auto; }

      .view-pad{ padding:34px 40px 60px; max-width:1180px; }
      .view-head{ display:flex; align-items:flex-end; justify-content:space-between; margin-bottom:22px; gap:12px; flex-wrap:wrap; }
      .view-head h1{ font-size:25px; }
      .view-sub{ color:var(--slate-500); font-size:13.5px; margin-top:3px; }

      /* ---------- Stat cards ---------- */
      .stat-grid{ display:grid; grid-template-columns:repeat(4,1fr); gap:14px; margin-bottom:26px; }
      .stat-grid-3{ grid-template-columns:repeat(3,1fr); }
      .stat-card{ background:var(--white); border-radius:14px; padding:16px; display:flex; gap:12px; align-items:center; box-shadow:0 1px 2px rgba(11,61,102,0.06); border:1px solid var(--slate-300); }
      .stat-icon{ width:40px; height:40px; border-radius:10px; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
      .tone-deep{ background:var(--ice-blue-mid); color:var(--deep-blue); }
      .tone-sky{ background:var(--ice-blue); color:var(--sky-blue); }
      .tone-ice{ background:var(--ice-blue); color:var(--deep-blue); }
      .tone-green{ background:var(--green-bg); color:var(--green); }
      .tone-red{ background:var(--red-bg); color:var(--red); }
      .stat-value{ font-family:'Sora'; font-weight:700; font-size:19px; }
      .stat-label{ font-size:12px; color:var(--slate-500); margin-top:1px; }
      .stat-sub{ font-size:11px; color:var(--slate-500); margin-top:2px; }

      /* ---------- Dashboard panels ---------- */
      .dash-grid{ display:grid; grid-template-columns:1.4fr 1fr; gap:16px; }
      .panel{ background:var(--white); border-radius:14px; padding:18px; border:1px solid var(--slate-300); }
      .panel-head{ display:flex; align-items:center; justify-content:space-between; margin-bottom:12px; }
      .panel-head h3{ font-size:14.5px; display:flex; align-items:center; gap:7px; color:var(--slate-700); }
      .panel-empty{ color:var(--slate-500); font-size:13px; padding:14px 0; }
      .event-list{ list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:12px; }
      .event-list li{ display:flex; gap:10px; align-items:flex-start; }
      .event-dot{ width:9px; height:9px; border-radius:50%; margin-top:5px; flex-shrink:0; }
      .dot-sky{ background:var(--sky-blue); } .dot-deep{ background:var(--deep-blue); }
      .event-title{ font-size:13.5px; font-weight:600; }
      .event-date{ font-size:12px; color:var(--slate-500); margin-top:1px; }
      .quick-actions{ display:flex; flex-direction:column; gap:8px; }
      .quick-btn{ display:flex; align-items:center; gap:8px; background:var(--ice-blue); border:none; border-radius:10px; padding:11px 13px; font-size:13.5px; font-weight:600; color:var(--deep-blue); }
      .quick-btn:hover{ background:var(--ice-blue-mid); }

      /* ---------- Chips / filters ---------- */
      .chip-filter{ display:flex; gap:8px; margin-bottom:18px; }
      .chip-filter-btn{ background:var(--white); border:1.5px solid var(--slate-300); border-radius:20px; padding:6px 14px; font-size:12.5px; font-weight:600; color:var(--slate-500); }
      .chip-active{ background:var(--deep-blue); border-color:var(--deep-blue); color:var(--white); }

      /* ---------- Dog grid ---------- */
      .dog-grid{ display:grid; grid-template-columns:repeat(auto-fill,minmax(220px,1fr)); gap:16px; }
      .dog-card{ background:var(--white); border-radius:14px; overflow:hidden; border:1px solid var(--slate-300); cursor:pointer; transition:box-shadow .15s, transform .15s; }
      .dog-card:hover{ box-shadow:0 8px 20px rgba(11,61,102,0.12); transform:translateY(-2px); }
      .dog-photo{ height:140px; background:var(--ice-blue); display:flex; align-items:center; justify-content:center; position:relative; }
      .dog-photo img{ width:100%; height:100%; object-fit:cover; }
      .status-pill{ position:absolute; top:8px; right:8px; font-size:10px; font-weight:700; padding:3px 8px; border-radius:20px; text-transform:uppercase; letter-spacing:.02em; }
      .status-active{ background:var(--green-bg); color:var(--green); }
      .status-retired{ background:var(--amber-bg); color:var(--amber); }
      .status-sold{ background:var(--slate-300); color:var(--slate-700); }
      .dog-info{ padding:13px 14px; }
      .dog-name{ font-family:'Sora'; font-weight:700; font-size:15px; }
      .dog-breed{ font-size:12.5px; color:var(--slate-500); margin-top:1px; }
      .dog-meta{ font-size:12px; color:var(--slate-700); margin-top:8px; display:flex; gap:5px; }
      .dot{ color:var(--slate-300); }
      .dog-reg{ font-size:11px; color:var(--slate-500); margin-top:5px; }

      /* ---------- Tables ---------- */
      .table-wrap{ background:var(--white); border-radius:14px; border:1px solid var(--slate-300); overflow:hidden; }
      table{ width:100%; border-collapse:collapse; font-size:13.5px; }
      thead th{ text-align:left; background:var(--slate-100); color:var(--slate-500); font-weight:600; font-size:11.5px; text-transform:uppercase; letter-spacing:.03em; padding:11px 16px; }
      tbody td{ padding:12px 16px; border-top:1px solid var(--slate-100); }
      .row-clickable{ cursor:pointer; }
      .row-clickable:hover{ background:var(--ice-blue); }
      .cell-strong{ font-weight:600; }
      .cell-truncate{ max-width:220px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .amount-pos{ color:var(--green); font-weight:600; }
      .amount-neg{ color:var(--red); font-weight:600; }

      /* ---------- Badges ---------- */
      .badge{ display:inline-block; font-size:11px; font-weight:700; padding:3px 9px; border-radius:20px; }
      .badge-green{ background:var(--green-bg); color:var(--green); }
      .badge-red{ background:var(--red-bg); color:var(--red); }
      .badge-amber{ background:var(--amber-bg); color:var(--amber); }
      .badge-slate{ background:var(--slate-100); color:var(--slate-500); }
      .badge-sky{ background:var(--ice-blue); color:var(--sky-blue); }

      /* ---------- Empty state ---------- */
      .empty-state{ background:var(--white); border:1.5px dashed var(--slate-300); border-radius:16px; padding:50px 24px; text-align:center; display:flex; flex-direction:column; align-items:center; gap:8px; }
      .empty-icon{ width:52px; height:52px; border-radius:14px; background:var(--ice-blue); color:var(--deep-blue); display:flex; align-items:center; justify-content:center; margin-bottom:6px; }
      .empty-state h3{ font-size:16px; }
      .empty-state p{ color:var(--slate-500); font-size:13.5px; max-width:320px; margin-bottom:6px; }

      /* ---------- Modal ---------- */
      .modal-backdrop{ position:fixed; inset:0; background:rgba(7,40,73,0.5); display:flex; align-items:center; justify-content:center; z-index:100; padding:20px; backdrop-filter:blur(2px); }
      .modal-panel{ background:var(--white); border-radius:16px; width:100%; max-width:480px; max-height:88vh; overflow-y:auto; box-shadow:0 24px 60px rgba(7,40,73,0.35); }
      .modal-wide{ max-width:640px; }
      .modal-header{ display:flex; align-items:center; justify-content:space-between; padding:18px 22px; border-bottom:1px solid var(--slate-100); position:sticky; top:0; background:var(--white); z-index:2; }
      .modal-header h2{ font-size:17px; }
      .modal-body{ padding:20px 22px 22px; }
      .modal-actions{ display:flex; align-items:center; gap:10px; margin-top:6px; }
      .spacer{ flex:1; }
      .form-grid-2{ display:grid; grid-template-columns:1fr 1fr; gap:0 14px; }

      /* ---------- Calc chips / automation ---------- */
      .calc-row{ display:flex; gap:12px; margin:6px 0 16px; flex-wrap:wrap; }
      .calc-chip{ background:var(--ice-blue); border-radius:10px; padding:10px 13px; flex:1; min-width:150px; display:flex; flex-direction:column; gap:2px; }
      .calc-chip span{ font-size:11px; color:var(--slate-500); font-weight:600; }
      .calc-chip strong{ font-family:'Sora'; font-size:14.5px; color:var(--deep-blue); }
      .calc-chip em{ font-style:normal; font-size:10.5px; color:var(--slate-500); }
      .automation-box{ background:var(--green-bg); border-radius:12px; padding:14px 15px; margin-bottom:16px; }
      .automation-done{ display:flex; align-items:center; gap:8px; color:var(--green); font-weight:600; font-size:13px; }
      .automation-title{ display:flex; align-items:center; gap:8px; font-size:13px; font-weight:600; color:var(--green); margin-bottom:10px; }

      /* ---------- File drop ---------- */
      .file-drop{ margin-bottom:16px; display:flex; flex-direction:column; gap:6px; }
      .file-drop-zone{ border:1.5px dashed var(--slate-300); border-radius:10px; padding:12px; display:flex; align-items:center; gap:8px; font-size:13px; color:var(--slate-500); cursor:pointer; }
      .file-drop-zone:hover{ border-color:var(--sky-blue); color:var(--sky-blue); }
      .file-chip-row{ display:flex; flex-wrap:wrap; gap:6px; margin-top:4px; }
      .file-chip{ display:flex; align-items:center; gap:5px; background:var(--slate-100); border-radius:20px; padding:4px 9px; font-size:11.5px; color:var(--slate-700); }
      .chip-x{ background:none; border:none; color:var(--slate-500); display:flex; padding:1px; }

      /* ---------- Mating / litter ---------- */
      .mating-list{ display:flex; flex-direction:column; gap:14px; }
      .mating-card{ background:var(--white); border-radius:14px; padding:16px 18px; border:1px solid var(--slate-300); }
      .mating-top{ display:flex; align-items:flex-start; justify-content:space-between; }
      .mating-pair{ font-family:'Sora'; font-weight:700; font-size:15px; }
      .cross{ color:var(--slate-500); font-weight:400; }
      .mating-dates{ font-size:12px; color:var(--slate-500); margin-top:3px; display:flex; gap:8px; align-items:center; }
      .mating-mid{ display:flex; align-items:center; gap:12px; margin:12px 0; }
      .litter-summary{ background:var(--ice-blue); border-radius:10px; padding:11px 13px; cursor:pointer; }
      .litter-summary-row{ display:flex; gap:16px; align-items:center; font-size:13px; color:var(--deep-blue); font-weight:600; }
      .puppy-chip-row{ display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
      .puppy-chip{ font-size:11px; font-weight:600; padding:3px 9px; border-radius:20px; background:var(--white); color:var(--slate-700); }
      .puppy-available{ color:var(--green); } .puppy-reserved{ color:var(--amber); } .puppy-sold{ color:var(--slate-500); }
      .puppy-section{ margin-top:8px; }
      .puppy-rows{ display:flex; flex-direction:column; gap:8px; }
      .puppy-row{ display:grid; grid-template-columns:1.3fr 0.9fr 1.1fr 1fr auto; gap:8px; align-items:center; }

      /* ---------- Billing ---------- */
      .billing-grid{ display:grid; grid-template-columns:1fr 1.2fr; gap:16px; margin-bottom:16px; }
      .billing-status h3, .billing-pay h3, .billing-disclosure h3{ margin-bottom:10px; font-size:14.5px; }
      .billing-line{ font-size:13.5px; color:var(--slate-700); margin-top:8px; }
      .billing-note{ font-size:11.5px; color:var(--slate-500); margin-top:8px; text-align:center; }
      .billing-disclosure ul{ margin:0; padding-left:18px; display:flex; flex-direction:column; gap:8px; }
      .billing-disclosure li{ font-size:13px; color:var(--slate-700); line-height:1.5; }

      /* ---------- Paywall ---------- */
      .paywall-backdrop{ position:fixed; inset:0; background:rgba(7,40,73,0.72); display:flex; align-items:center; justify-content:center; z-index:200; padding:20px; }
      .paywall-card{ background:var(--white); border-radius:18px; padding:32px; max-width:380px; width:100%; text-align:center; display:flex; flex-direction:column; align-items:center; gap:6px; }
      .paywall-card h2{ font-size:19px; margin-top:10px; }
      .paywall-card p{ color:var(--slate-500); font-size:13.5px; margin-bottom:14px; }
      .paywall-card .field{ width:100%; text-align:left; }

      /* ---------- Responsive ---------- */
      .mobile-only{ display:none; }
      @media (max-width: 980px){
        .auth-shell{ grid-template-columns:1fr; }
        .auth-visual{ display:none; }
        .dash-grid{ grid-template-columns:1fr; }
        .billing-grid{ grid-template-columns:1fr; }
        .stat-grid{ grid-template-columns:repeat(2,1fr); }
      }
      @media (max-width: 760px){
        .app-shell{ display:block; }
        .sidebar{ position:fixed; left:-260px; top:0; bottom:0; z-index:150; transition:left .2s; box-shadow:0 0 0 rgba(0,0,0,0); }
        .sidebar-open{ left:0; box-shadow:10px 0 30px rgba(0,0,0,0.25); }
        .sidebar-scrim{ display:block; position:fixed; inset:0; background:rgba(0,0,0,0.35); z-index:140; }
        .topbar{ display:flex; align-items:center; gap:12px; padding:14px 16px; background:var(--white); border-bottom:1px solid var(--slate-300); position:sticky; top:0; z-index:10; }
        .topbar-title{ font-family:'Sora'; font-weight:700; font-size:15px; flex:1; }
        .mobile-only{ display:inline-flex; }
        .view-pad{ padding:20px 16px 50px; }
        .stat-grid, .stat-grid-3{ grid-template-columns:1fr 1fr; }
        .form-grid-2{ grid-template-columns:1fr; }
        .puppy-row{ grid-template-columns:1fr 1fr; }
      }
    `}</style>
  );
}
