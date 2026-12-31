/* eslint-disable @typescript-eslint/no-unused-vars -- the three pages beside this file use these names */
// A made-up year of work. Every number on the pages is added up from these rows.
let s = 7;
const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const C = {
  harbor: ["Harbor Dental", "sun"],
  north: ["Northline Freight", "coral"],
  call: ["Calloway Architects", "sky"],
  marsh: ["Marsh Bakery", "mint"],
  fern: ["Fernwood School", "lilac"],
  own: ["Our own work", "sand"],
};
const P = {
  web: {
    c: "harbor",
    n: "New website",
    code: "HAR-1",
    r: 110,
    from: "2026-01-12",
    to: "2026-06-26",
    wk: 7.5,
    t: {
      "Page designs": [
        "Home page, two versions",
        "Treatments page",
        "Fixed the menu on phones",
      ],
      Build: [
        "Treatments pages",
        "Contact form goes to the front desk",
        "Team photos and bios",
      ],
      Launch: ["Moved the domain over", "Sent old links to the new pages"],
    },
  },
  care: {
    c: "harbor",
    n: "Care plan",
    code: "HAR-C",
    r: 90,
    from: "2026-02-02",
    to: "2026-12-04",
    wk: 1.9,
    t: {
      Updates: ["Monthly updates and backups", "Changed the holiday hours"],
      "Front desk help": [
        "Reset two logins",
        "Showed Priya how to edit prices",
      ],
    },
  },
  book: {
    c: "harbor",
    n: "Online booking",
    code: "HAR-2",
    r: 120,
    from: "2026-11-09",
    to: "2026-12-09",
    wk: 9,
    t: {
      "Calendar that shows open times": [
        "Open times come from the office calendar",
        "Booking page shows open times only",
        "Holidays close the whole day",
      ],
      "Stop double bookings": [
        "Stopped two people booking the same slot",
        "Held a slot for ten minutes",
      ],
      "Accounts for the front desk": [
        "Front desk can move a visit",
        "Logins for three people",
      ],
      "Confirmation emails": [
        "Email says where to park",
        "Wrote the confirmation email",
      ],
    },
  },
  disp: {
    c: "north",
    n: "Dispatch board",
    code: "NOR-4",
    r: 95,
    from: "2026-08-10",
    to: "2026-12-09",
    wk: 8.6,
    t: {
      "Driver calls": [
        "Planned the driver calls feature",
        "Call list sorts by route",
      ],
      "Load board": [
        "Board shows late loads first",
        "Drag a load to another driver",
        "Faster board on old laptops",
      ],
      "Bug fixes": [
        "Loads no longer vanish at midnight",
        "Fixed the Spokane time zone",
      ],
    },
  },
  arch: {
    c: "call",
    n: "New website",
    code: "CAL-1",
    r: 110,
    from: "2026-10-05",
    to: "2026-12-09",
    wk: 7.5,
    t: {
      "Home page": ["Home page", "Large photos load quicker"],
      "Drawings gallery": [
        "Gallery opens full screen",
        "Sorted projects by year",
      ],
      Meetings: ["Review call with Theo"],
    },
  },
  order: {
    c: "marsh",
    n: "Order form",
    code: "MAR-2",
    r: 94,
    from: "2026-09-07",
    to: "2026-10-28",
    wk: 5,
    t: {
      "Order form": [
        "Order form with pickup times",
        "Emails the kitchen every new order",
      ],
      Testing: ["Tried thirty orders in a row"],
    },
  },
  port: {
    c: "fern",
    n: "Parent portal",
    code: "FER-1",
    r: 105,
    from: "2026-03-02",
    to: "2026-10-02",
    wk: 7,
    t: {
      "Sign-up": ["Parents sign up with a code"],
      Messages: ["Teachers can message a class"],
    },
  },
  own: {
    c: "own",
    n: "Running the studio",
    code: "",
    r: 0,
    from: "2026-01-05",
    to: "2026-12-09",
    wk: 2.5,
    t: { Admin: ["Invoices and email", "Planned the week"] },
  },
};
const D = (d) => new Date(d + "T12:00:00Z"),
  iso = (d) => d.toISOString().slice(0, 10),
  add = (d, n) => {
    const x = D(d);
    x.setUTCDate(x.getUTCDate() + n);
    return iso(x);
  };
const dow = (d) => (D(d).getUTCDay() + 6) % 7,
  monday = (d) => add(d, -dow(d));
const E = [];
const TODAY = "2026-12-09";
for (let d = "2026-01-05"; d <= TODAY; d = add(d, 1)) {
  if (dow(d) > 4) continue;
  if (
    d == "2026-11-26" ||
    d == "2026-11-27" ||
    (d >= "2026-07-06" && d <= "2026-07-10")
  )
    continue;
  const at = { Jordan: 9 * 60 - Math.floor(rnd() * 3) * 15, Sam: 9 * 60 + 30 };
  for (const k of [...Object.keys(P), "disp", "arch", "book"]) {
    const p = P[k];
    if (at[k] && rnd() < (k == "book" ? 0.8 : 0.45)) continue;
    at[k] = 1;
    if (d < p.from || d > p.to) continue;
    if (rnd() > p.wk / 9) continue;
    const who = k == "own" || rnd() < 0.7 ? "Jordan" : "Sam";
    if (k == "own" && rnd() < 0.4) continue;
    let m = [45, 60, 75, 90, 105, 120, 150][Math.floor(rnd() * 7)];
    if (k == "book") m = pick([60, 75, 90, 90, 105]);
    if (k == "care") m = pick([45, 60, 75]);
    if (k == "own") m = pick([30, 45]);
    const start = at[who];
    if (start + m > 17 * 60) continue;
    at[who] = start + m + pick([0, 0, 15, 30]);
    const task =
        k != "book"
          ? pick(Object.keys(p.t))
          : d < "2026-11-17"
            ? "Calendar that shows open times"
            : d < "2026-11-30"
              ? pick(["Calendar that shows open times", "Stop double bookings"])
              : d < "2026-12-04"
                ? pick(["Stop double bookings", "Accounts for the front desk"])
                : pick(["Accounts for the front desk", "Confirmation emails"]),
      rate = p.r && who == "Sam" ? p.r - 25 : p.r;
    const cut = {
      harbor: "2026-11-30",
      north: "2026-12-04",
      call: "2026-11-30",
      marsh: "2026-12-31",
      fern: "2026-12-31",
    }[p.c];
    const mon = d.slice(0, 7);
    let state = !p.r
      ? "own"
      : d > cut
        ? who == "Sam" && d >= "2026-12-07"
          ? "waiting"
          : "open"
        : (p.c == "harbor" && mon == "2026-11") ||
            (p.c == "marsh" && mon == "2026-10") ||
            (p.c == "north" && d >= "2026-11-16")
          ? "sent"
          : "paid";
    E.push({
      d,
      start,
      m,
      k,
      c: p.c,
      task,
      note: pick(p.t[task]),
      who,
      rate,
      cents: Math.round((m * rate * 100) / 60),
      state,
      src:
        p.c == "own"
          ? "Typed"
          : task == "Meetings" || task == "Driver calls"
            ? "Calendar"
            : pick(["Commits", "Commits", "Claude Code", "Timer", "Typed"]),
    });
  }
}
const sum = (a, f) => a.reduce((x, e) => x + f(e), 0),
  mins = (a) => sum(a, (e) => e.m),
  cents = (a) => sum(a, (e) => e.cents);
const hm = (m) => Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
const usd = (c) => {
  c = Math.round(c);
  const neg = c < 0;
  c = Math.abs(c);
  const t =
    "$" +
    Math.floor(c / 100).toLocaleString("en-US") +
    (c % 100 ? "." + String(c % 100).padStart(2, "0") : "");
  return neg ? "-" + t : t;
};
const day = (d, o = { month: "short", day: "numeric" }) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(D(d));
const clock = (m) => {
  const h = Math.floor(m / 60),
    x = h % 12 || 12;
  return x + (m % 60 ? ":" + String(m % 60).padStart(2, "0") : "");
};
const span = (e) =>
  clock(e.start) +
  " to " +
  clock(e.start + e.m) +
  (e.start + e.m >= 720 ? " pm" : " am");
const by = (a, f) => {
  const o = {};
  for (const e of a) (o[f(e)] ??= []).push(e);
  return o;
};
const top_ = (here) =>
  `<div class="bar"><b class="brand">Trackitari</b><nav>${["Today", "Time", "Clients", "Money", "Reports"].map((x) => `<a ${x == here ? "aria-current=page" : ""}>${x}</a>`).join("")}</nav><div class="find"><svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.6"/><path d="m10.6 10.6 3.4 3.4"/></svg><span>Find anything, or add time</span><kbd>Ctrl K</kbd></div><button class="b new">New</button></div>`;
const foot = `<footer><b>Pike Software</b><a>Settings</a><a>Connections</a><a>Team</a><a>Import</a><a>Automations</a></footer>`;
const STATE = {
  open: "Not billed",
  waiting: "Needs approval",
  sent: "On an invoice",
  paid: "Paid",
  own: "Not billable",
};
const stateOf = (e) => `<span class="st ${e.state}">${STATE[e.state]}</span>`;
