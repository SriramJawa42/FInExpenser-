// Two "phones" and a fake Google Drive: checks that what one person changes reaches the other, and that nothing is lost.
const store = new Map(); globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const drive = { files: {}, writes: 0, n: 0 };
const who = (email) => store.set("spendsense:google:split", JSON.stringify({ access: "tok:" + email, exp: Date.now() + 3600e3, refresh: "r", email }));
globalThis.fetch = async (url, o = {}) => {
  await new Promise((r) => setTimeout(r, Math.random() * 4));
  const user = String(o.headers?.Authorization || "").replace("Bearer tok:", "");
  const u = new URL(url), json = (x, status = 200) => new Response(JSON.stringify(x), { status });
  const m = u.pathname.match(/files\/([^/]+)/), f = m && drive.files[m[1]];
  const can = (x) => x && (x.owner === user || x.perms.includes(user));
  if (u.pathname === "/upload/drive/v3/files" && o.method === "POST") {
    const parts = o.body.split("\r\n\r\n"); const meta = JSON.parse(parts[1].split("\r\n--")[0]), doc = parts[2].split("\r\n--")[0];
    const id = "f" + ++drive.n; drive.files[id] = { id, name: meta.name, content: doc, version: 1, owner: user, perms: [] }; return json({ id });
  }
  if (u.pathname.endsWith("/permissions")) { if (!can(f)) return json({}, 404); f.perms.push(JSON.parse(o.body).emailAddress); return json({ id: "p" }); }
  if (u.pathname === "/drive/v3/files") { const out = Object.values(drive.files).filter((x) => x.owner !== user && x.perms.includes(user)).map((x) => ({ id: x.id, name: x.name, owners: [{ displayName: x.owner }] })); return json({ files: out }); }
  if (!can(f)) return json({ error: { message: "nf" } }, 404);
  if (u.pathname.startsWith("/upload") && o.method === "PATCH") { f.content = o.body; f.version++; drive.writes++; return json({ id: f.id }); }
  if (u.searchParams.get("alt") === "media") return new Response(f.content, { status: 200 });
  return json({ version: String(f.version), trashed: false });
};
const { createGroupFile, shareFile, listSharedWithMe, readGroup, changeGroup, fileVersion } = await import("../src/sync/driveShare.js");
const { spec, applySpec } = await import("../src/splitOps.js");
const { mergeRemote, matchMe, newFromOthers } = await import("../src/sync/merge.js");
const { balances, totalSpend } = await import("../src/splitMath.js");
let fail = 0; const t = (n, ok) => { if (!ok) { fail++; console.log("FAIL:", n); } };
const A = "asha@x.com", B = "ravi@x.com", C = "meera@x.com", dt = "2026-12-18";
const exp = (id, desc, amount, paidBy, split) => ({ id, kind: "expense", desc, amount, paidBy, split, date: dt });
const send = (email, sp) => (who(email), changeGroup(id, applySpec(sp), sp.sid));
let id;

who(A);
id = await createGroupFile({ name: "Goa", members: ["Asha", "Ravi", "Meera"], items: [], log: [], upi: {}, emails: { Asha: A, Ravi: B, Meera: C } });
await shareFile(id, B); await shareFile(id, C);
who(B); const seen = await listSharedWithMe();
t("friend sees the shared group", seen.length === 1 && seen[0].id === id && seen[0].name === "Goa");
who("zoe@x.com"); t("stranger sees nothing", (await listSharedWithMe()).length === 0);
let denied = false; try { await readGroup(id); } catch { denied = true; } t("stranger cannot read", denied);
who(B); t("friend reads emails", (await readGroup(id)).emails.Ravi === B);
t("auto I-am from Google email", matchMe((await readGroup(id)).emails, B) === "Ravi" && matchMe({}, B) === null);

await send(B, spec.add(exp("e1", "Hotel", 9000, "Ravi", ["Asha", "Ravi", "Meera"]), "Ravi", "added Hotel 9000"));
who(A); let d = await readGroup(id);
t("Ravi's expense reaches Asha", d.items.length === 1 && d.items[0].desc === "Hotel" && d.items[0].by === "Ravi");
await send(A, spec.add(exp("e2", "Taxi", 600, "Asha", ["Asha", "Ravi"]), "Asha", "added Taxi 600"));
who(C); d = await readGroup(id);
t("Meera sees both", d.items.length === 2 && totalSpend(d) === 9600);
t("balances agree for everyone", balances(d).Ravi === 5700 && balances(d).Asha === -2700 && balances(d).Meera === -3000);

// three phones save at the same moment: the real sync engine must converge with nothing lost
const { syncGroup } = await import("../src/sync/engine.js");
const { applySpec: ap } = await import("../src/splitOps.js");
const makePhone = (email, name, g0) => {
  const p = { g: { ...g0, shared: id, outbox: [], me: name }, dropped: null };
  p.ctx = { get: () => p.g, patch: (fn) => { p.g = fn(p.g); }, get myEmail() { return email; }, myName: name, seen: new Map(), docs: new Map(), primed: new Set(), onDropped: (m) => { p.dropped = m; } };
  p.add = (sp) => { p.g = { ...p.g, ...ap(sp)(p.g), outbox: [...(p.g.outbox || []), { id: sp.sid, spec: sp }] }; };
  p.sync = (o) => syncGroup(id, p.ctx, o);
  return p;
};
let T = 1e12;
const base = await readGroup(id);
const phones = ["Asha", "Ravi", "Meera"].map((n, k) => makePhone(A, n, base));
phones.forEach((p, k) => p.add(spec.add(exp("c" + (k + 1), "Item" + k, 100 * (k + 1), p.g.me, [p.g.me]), p.g.me, "added")));
t("change shows on own phone at once", phones.every((p, k) => p.g.items.some((i) => i.id === "c" + (k + 1))));
let rounds = 0;
for (; rounds < 8; rounds++) { await Promise.all(phones.map((p) => p.sync({ now: T + rounds * 3000 }))); if (phones.every((p) => !(p.g.outbox || []).length)) break; }
d = await readGroup(id);
t("simultaneous saves all survive", ["c1", "c2", "c3"].every((x) => d.items.some((i) => i.id === x)));
t("every phone shows the same items as Drive", phones.every((p) => JSON.stringify(p.g.items.map((i) => i.id).sort()) === JSON.stringify(d.items.map((i) => i.id).sort())));
t("queues empty after confirmation", phones.every((p) => !p.g.outbox.length) && rounds < 8);

// another phone overwrites ours at the very same moment: ours is noticed missing and sent again
{
  const p = makePhone(A, "Asha", await readGroup(id)); who(A);
  const old = drive.files[id].content;
  p.add(spec.add(exp("z1", "Zoo", 50, "Asha", ["Asha"]), "Asha", "added Zoo"));
  await p.sync({ now: T + 100000 });
  t("sent change is on Drive", (await readGroup(id)).items.some((i) => i.id === "z1"));
  const stale = JSON.parse(old); stale.items.push(exp("q1", "Stale", 5, "Ravi", ["Ravi"])); drive.files[id].content = JSON.stringify(stale); drive.files[id].version++;
  await p.sync({ now: T + 104000 }); await p.sync({ now: T + 108000 });
  const dd = await readGroup(id);
  t("overwritten change is repaired", dd.items.some((i) => i.id === "z1") && dd.items.some((i) => i.id === "q1"));
  await p.sync({ now: T + 120000 }); await p.sync({ now: T + 130000 });
  t("then the queue clears", p.g.outbox.length === 0 && p.g.items.some((i) => i.id === "z1"));
}

// offline: change shows at once, waits, and goes out when the connection is back
{
  const p = makePhone(A, "Asha", await readGroup(id)); who(A);
  const realFetch = globalThis.fetch;
  p.add(spec.add(exp("off1", "Offline cab", 80, "Asha", ["Asha"]), "Asha", "added Offline cab"));
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  let off = false; try { await p.sync({ now: T + 200000 }); } catch (e) { off = /internet/i.test(e.message); }
  globalThis.fetch = realFetch;
  t("offline: error is a network error, change kept", off && p.g.outbox.length === 1 && p.g.items.some((i) => i.id === "off1"));
  t("offline: not on Drive yet", !(await readGroup(id)).items.some((i) => i.id === "off1"));
  await p.sync({ now: T + 210000 });
  t("back online: change goes out", (await readGroup(id)).items.some((i) => i.id === "off1"));
}

// group got locked by someone else while this phone had a change waiting: it is dropped and removed from the screen
{
  who(A); await send(A, spec.lock(true, "Asha"));
  const p = makePhone(A, "Asha", { ...(await readGroup(id)), locked: false });
  p.add(spec.add(exp("lk1", "Late", 9, "Asha", ["Asha"]), "Asha", "added Late"));
  await p.sync({ now: T + 300000 });
  t("locked group: queued change dropped with a reason", /locked/i.test(p.dropped || "") && !p.g.outbox.length && !p.g.items.some((i) => i.id === "lk1") && p.g.locked === true);
  await send(A, spec.lock(false, "Asha"));
}

// edit + delete + restore travel too
await send(B, spec.edit({ id: "e1", amount: 9300 }, "Ravi", "edited Hotel"));
await send(A, spec.del("e2", "Asha", "deleted Taxi"));
d = await readGroup(id);
t("edit and delete reach others", d.items.find((i) => i.id === "e1").amount === 9300 && d.items.find((i) => i.id === "e2").deleted === true && d.items.find((i) => i.id === "e1").ver === 2);
await send(C, spec.restore("e2", "Meera", "restored Taxi"));
t("restore reaches others", !(await readGroup(id)).items.find((i) => i.id === "e2").deleted);

// no-op change does not write
const w = drive.writes; await send(A, spec.restore("e2", "Asha", "again")); t("no-op does not write", drive.writes === w);

// lock stops others, settle still allowed
await send(A, spec.lock(true, "Asha", ));
let locked = false; try { await send(B, spec.add(exp("x1", "Nope", 1, "Ravi", ["Ravi"]), "Ravi", "x")); } catch (e) { locked = /locked/.test(e.message); }
t("lock blocks other phones", locked);
await send(B, spec.settle({ id: "s1", kind: "settle", from: "Ravi", to: "Asha", amount: 10, date: dt }, "Ravi", "paid"));
t("settle works while locked", (await readGroup(id)).items.some((i) => i.id === "s1"));
await send(A, spec.lock(false, "Asha"));

// member with email
await send(A, spec.member("Kiran", "Asha", "kiran@x.com"));
d = await readGroup(id); t("new member and email shared", d.members.includes("Kiran") && d.emails.Kiran === "kiran@x.com");

// offline: Ravi's phone queued a change while the others kept going; merge keeps it on screen, then it is sent
const server = await readGroup(id);
const phone = { id: "g1", name: "Goa", shared: id, me: null, outbox: [{ id: "o1", spec: spec.add(exp("o1", "Cab", 400, "Ravi", ["Ravi", "Asha"]), "Ravi", "added Cab 400") }], ...server };
const shown = mergeRemote(phone, server, B);
t("queued change stays visible on top of Drive copy", shown.items.some((i) => i.id === "o1") && shown.me === "Ravi");
t("queued change not yet on Drive", !server.items.some((i) => i.id === "o1"));
await send(B, phone.outbox[0].spec);
who(A); t("queued change arrives after reconnect", (await readGroup(id)).items.some((i) => i.id === "o1"));
t("others' activity detected", newFromOthers({ log: [] }, await readGroup(id), "Asha").every((l) => l.by !== "Asha") && newFromOthers({ log: [] }, await readGroup(id), "Asha").length > 0);
const lockedDoc = { ...server, locked: true };
t("queued change skipped if group got locked", !mergeRemote(phone, lockedDoc, B).items.some((i) => i.id === "o1"));
t("version changes on every save", Number((await fileVersion(id)).version) > 5);
console.log(fail ? `${fail} sync test(s) FAILED` : "All sync tests passed"); process.exit(fail ? 1 : 0);
