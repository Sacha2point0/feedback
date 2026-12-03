import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { createStore } from "./lib/store.js";
import { grade, graderMode, GraderError, STRUCTURES } from "./lib/grader.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const CASES = JSON.parse(fs.readFileSync(path.join(here, "data/cases.json"), "utf8"));
const CASE_BY_ID = new Map(CASES.map((c) => [c.id, c]));
const MAX_ATTEMPTS = 3;
const MAX_TEXT = 1500;
const MAX_PLAYERS = 80;

let ADMIN_CODE = process.env.ADMIN_CODE;
if (!ADMIN_CODE) {
  ADMIN_CODE = crypto.randomBytes(4).toString("hex");
  console.log(`[formateur] ADMIN_CODE non défini. Code temporaire pour ce démarrage : ${ADMIN_CODE}`);
}

// Pas de « top-level await » : l'hébergeur charge ce fichier avec require().
let store = null;
const ready = createStore().then((s) => { store = s; console.log(`[stockage] ${s.kind}`); });
ready.catch((err) => console.error("[stockage] initialisation impossible :", err.message));

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "20kb" }));
app.use("/api", (req, res, next) => {
  ready.then(() => next(), () => res.status(503).json({ error: "Le serveur démarre ou la base est indisponible. Réessaie dans un instant." }));
});

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const fail = (res, status, message) => res.status(status).json({ error: message });

// Limite simple par adresse IP, en mémoire.
const hits = new Map();
function limit(max, windowMs) {
  return (req, res, next) => {
    const key = `${req.path}:${req.ip}`;
    const now = Date.now();
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) return fail(res, 429, "Trop de tentatives. Patiente une minute.");
    list.push(now);
    hits.set(key, list);
    next();
  };
}
setInterval(() => hits.clear(), 10 * 60_000).unref();

// ---------- Joueur ----------

function publicCase(c, open) {
  const base = { id: c.id, world: c.world, title: c.title, type: c.type, sens: c.sens, structure: c.structure, driver: c.driver, open };
  if (!open) return base;
  return { ...base, giver: c.giver, receiver: c.receiver, situation: c.situation, faits: c.faits, enjeu: c.enjeu, replique: c.replique, indices: c.indices };
}

const publicAttempt = (a) => ({ n: a.n, text: a.text, ...a.result });

async function playerState(player) {
  const session = await store.getSession(player.sessionCode);
  if (!session) return null;
  const attempts = await store.listAttempts([player.id]);
  const done = new Set((await store.listDone([player.id])).map((d) => d.caseId));
  const progress = {};
  for (const a of attempts) {
    (progress[a.caseId] ||= { attempts: [], best: 0, done: false }).attempts.push(publicAttempt(a));
    progress[a.caseId].best = Math.max(progress[a.caseId].best, a.score);
  }
  for (const id of done) {
    if (!progress[id]) continue;
    progress[id].done = true;
    progress[id].exemple = CASE_BY_ID.get(id).exemple;
    progress[id].adapter = CASE_BY_ID.get(id).adapter;
  }
  return {
    player: { name: player.name, seed: player.seed },
    session: { code: session.code, name: session.name },
    cases: CASES.map((c) => publicCase(c, session.openCases.includes(c.id))),
    structures: STRUCTURES,
    progress,
    graderMode,
  };
}

const auth = wrap(async (req, res, next) => {
  const token = req.get("x-player-token");
  const player = token && (await store.getPlayerByToken(token));
  if (!player) return fail(res, 401, "Session expirée. Reconnecte-toi avec le code de la session.");
  req.player = player;
  next();
});

app.get("/api/session/:code", limit(30, 60_000), wrap(async (req, res) => {
  const session = await store.getSession(String(req.params.code).toUpperCase());
  if (!session) return fail(res, 404, "Code de session inconnu.");
  res.json({ code: session.code, name: session.name });
}));

app.post("/api/join", limit(10, 60_000), wrap(async (req, res) => {
  const code = String(req.body.code || "").trim().toUpperCase();
  const name = String(req.body.name || "").trim().replace(/\s+/g, " ").slice(0, 20);
  const seed = String(req.body.seed || name).slice(0, 40);
  if (!name) return fail(res, 400, "Indique ton prénom.");
  const session = await store.getSession(code);
  if (!session) return fail(res, 404, "Code de session inconnu. Vérifie le code affiché par le formateur.");
  const players = await store.listPlayers(code);
  if (players.length >= MAX_PLAYERS) return fail(res, 403, "Cette session est complète.");
  const player = await store.createPlayer(code, name, seed);
  res.json({ token: player.token, state: await playerState(player) });
}));

app.get("/api/state", auth, wrap(async (req, res) => {
  const state = await playerState(req.player);
  if (!state) return fail(res, 401, "Cette session a été fermée par le formateur.");
  res.json(state);
}));

app.post("/api/attempt", auth, limit(12, 60_000), wrap(async (req, res) => {
  const caseId = Number(req.body.caseId);
  const text = String(req.body.text || "").trim();
  const c = CASE_BY_ID.get(caseId);
  const session = await store.getSession(req.player.sessionCode);
  if (!c || !session) return fail(res, 404, "Cas introuvable.");
  if (!session.openCases.includes(caseId)) return fail(res, 403, "Ce cas n'est pas ouvert par le formateur.");
  if (text.length < 20) return fail(res, 400, "Ton feedback est trop court pour être évalué.");
  if (text.length > MAX_TEXT) return fail(res, 400, `Ton feedback dépasse ${MAX_TEXT} caractères.`);

  const mine = (await store.listAttempts([req.player.id])).filter((a) => a.caseId === caseId);
  const done = (await store.listDone([req.player.id])).some((d) => d.caseId === caseId);
  if (done || mine.length >= MAX_ATTEMPTS) return fail(res, 403, "Tu as utilisé tous tes essais sur ce cas.");

  const n = mine.length + 1;
  const result = await grade(c, text, n, mine.map((a) => ({ n: a.n, score: a.score, indice: a.result.indice })));
  await store.addAttempt(req.player.id, caseId, n, text, result);
  res.json({ attempt: { n, text, ...result }, remaining: MAX_ATTEMPTS - n });
}));

app.post("/api/finish", auth, wrap(async (req, res) => {
  const caseId = Number(req.body.caseId);
  const c = CASE_BY_ID.get(caseId);
  const mine = (await store.listAttempts([req.player.id])).filter((a) => a.caseId === caseId);
  if (!c || !mine.length) return fail(res, 400, "Fais au moins un essai avant de valider.");
  await store.setDone(req.player.id, caseId);
  res.json({ exemple: c.exemple, adapter: c.adapter, best: Math.max(...mine.map((a) => a.score)) });
}));

// ---------- Formateur ----------

function admin(req, res, next) {
  const given = Buffer.from(String(req.get("x-admin-code") || ""));
  const expected = Buffer.from(ADMIN_CODE);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return fail(res, 401, "Code formateur incorrect.");
  next();
}
const adminLimit = limit(20, 60_000);

app.post("/api/admin/login", adminLimit, admin, (req, res) => res.json({ ok: true, graderMode, storage: store.kind }));

app.get("/api/admin/cases", admin, (req, res) => {
  res.json(CASES.map((c) => ({ id: c.id, world: c.world, title: c.title, type: c.type, sens: c.sens, structure: c.structure, driver: c.driver, receiver: c.receiver, exemple: c.exemple })));
});

app.get("/api/admin/sessions", admin, wrap(async (req, res) => {
  const sessions = await store.listSessions();
  res.json(await Promise.all(sessions.map(async (s) => ({ ...s, players: (await store.listPlayers(s.code)).length }))));
}));

app.post("/api/admin/sessions", admin, wrap(async (req, res) => {
  const name = String(req.body.name || "").trim().slice(0, 80) || "Session feedback";
  res.json(await store.createSession(name));
}));

app.get("/api/admin/sessions/:code", admin, wrap(async (req, res) => {
  const session = await store.getSession(req.params.code);
  if (!session) return fail(res, 404, "Session introuvable.");
  const players = await store.listPlayers(session.code);
  const ids = players.map((p) => p.id);
  const attempts = await store.listAttempts(ids);
  const done = await store.listDone(ids);
  res.json({
    session,
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      seed: p.seed,
      cases: Object.fromEntries(
        [...new Set(attempts.filter((a) => a.playerId === p.id).map((a) => a.caseId))].map((caseId) => {
          const list = attempts.filter((a) => a.playerId === p.id && a.caseId === caseId);
          return [caseId, { best: Math.max(...list.map((a) => a.score)), done: done.some((d) => d.playerId === p.id && d.caseId === caseId), attempts: list.map(publicAttempt) }];
        })
      ),
    })),
  });
}));

app.post("/api/admin/sessions/:code/cases", admin, wrap(async (req, res) => {
  const session = await store.getSession(req.params.code);
  if (!session) return fail(res, 404, "Session introuvable.");
  const ids = [...new Set((req.body.open || []).map(Number))].filter((id) => CASE_BY_ID.has(id)).sort((a, b) => a - b);
  await store.setOpenCases(session.code, ids);
  res.json({ openCases: ids });
}));

app.delete("/api/admin/sessions/:code", admin, wrap(async (req, res) => {
  await store.deleteSession(req.params.code);
  res.json({ ok: true });
}));

app.get("/api/qr", wrap(async (req, res) => {
  const text = String(req.query.text || "").slice(0, 300);
  const svg = await QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1226AA", light: "#FFFFFF" } });
  res.type("image/svg+xml").send(svg);
}));

// ---------- Fichiers statiques ----------

app.use(express.static(path.join(here, "public"), { extensions: ["html"], maxAge: 0 }));
app.get("/formateur", (req, res) => res.sendFile(path.join(here, "public/formateur.html")));

app.use((err, req, res, next) => {
  if (err instanceof GraderError) return fail(res, err.status, err.message);
  if (err?.type === "entity.too.large") return fail(res, 413, "Texte trop long.");
  console.error(err);
  fail(res, 500, "Erreur du serveur. Réessaie dans un instant.");
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Feedback Quest sur le port ${port} — notation ${graderMode}`));
