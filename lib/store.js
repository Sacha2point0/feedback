// Stockage : MySQL si DB_HOST est défini (Hostinger), sinon en mémoire (développement local).
import crypto from "node:crypto";

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(crypto.randomBytes(5), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
const newToken = () => crypto.randomBytes(24).toString("hex");

function memoryStore() {
  const sessions = new Map();
  const players = [];
  const attempts = [];
  const done = new Set();
  let pid = 0;
  return {
    kind: "mémoire",
    async init() {},
    async createSession(name) {
      const s = { code: newCode(), name, openCases: [], createdAt: new Date().toISOString() };
      sessions.set(s.code, s);
      return s;
    },
    async listSessions() {
      return [...sessions.values()].reverse();
    },
    async getSession(code) {
      return sessions.get(code) || null;
    },
    async setOpenCases(code, ids) {
      const s = sessions.get(code);
      if (s) s.openCases = ids;
    },
    async deleteSession(code) {
      const ids = players.filter((p) => p.sessionCode === code).map((p) => p.id);
      for (let i = attempts.length - 1; i >= 0; i--) if (ids.includes(attempts[i].playerId)) attempts.splice(i, 1);
      for (let i = players.length - 1; i >= 0; i--) if (players[i].sessionCode === code) players.splice(i, 1);
      for (const k of [...done]) if (ids.includes(Number(k.split(":")[0]))) done.delete(k);
      sessions.delete(code);
    },
    async createPlayer(sessionCode, name, seed) {
      const p = { id: ++pid, token: newToken(), sessionCode, name, seed };
      players.push(p);
      return p;
    },
    async updatePlayerSeed(id, seed) {
      const p = players.find((x) => x.id === id);
      if (p) p.seed = seed;
    },
    async getPlayerByToken(token) {
      return players.find((p) => p.token === token) || null;
    },
    async listPlayers(sessionCode) {
      return players.filter((p) => p.sessionCode === sessionCode);
    },
    async addAttempt(playerId, caseId, n, text, result) {
      attempts.push({ playerId, caseId, n, text, result, score: result.score, createdAt: new Date().toISOString() });
    },
    async listAttempts(playerIds) {
      return attempts.filter((a) => playerIds.includes(a.playerId));
    },
    async setDone(playerId, caseId) {
      done.add(`${playerId}:${caseId}`);
    },
    async listDone(playerIds) {
      return [...done].map((k) => k.split(":").map(Number)).filter(([p]) => playerIds.includes(p)).map(([playerId, caseId]) => ({ playerId, caseId }));
    },
  };
}

async function mysqlStore() {
  const mysql = (await import("mysql2/promise")).default;
  const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    connectionLimit: 5,
    charset: "utf8mb4",
  });
  const q = async (sql, params = []) => (await pool.query(sql, params))[0];
  const inList = (ids) => (ids.length ? ids : [0]);
  const session = (r) => r && { code: r.code, name: r.name, openCases: JSON.parse(r.open_cases || "[]"), createdAt: r.created_at };
  const player = (r) => r && { id: r.id, token: r.token, sessionCode: r.session_code, name: r.name, seed: r.seed };
  return {
    kind: "MySQL",
    async init() {
      await q(`CREATE TABLE IF NOT EXISTS fq_sessions (code VARCHAR(8) PRIMARY KEY, name VARCHAR(120) NOT NULL, open_cases TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) CHARACTER SET utf8mb4`);
      await q(`CREATE TABLE IF NOT EXISTS fq_players (id INT AUTO_INCREMENT PRIMARY KEY, token VARCHAR(64) NOT NULL UNIQUE, session_code VARCHAR(8) NOT NULL, name VARCHAR(40) NOT NULL, seed VARCHAR(40), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX (session_code)) CHARACTER SET utf8mb4`);
      await q(`CREATE TABLE IF NOT EXISTS fq_attempts (id INT AUTO_INCREMENT PRIMARY KEY, player_id INT NOT NULL, case_id INT NOT NULL, n INT NOT NULL, text TEXT NOT NULL, result MEDIUMTEXT NOT NULL, score INT NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX (player_id)) CHARACTER SET utf8mb4`);
      await q(`CREATE TABLE IF NOT EXISTS fq_done (player_id INT NOT NULL, case_id INT NOT NULL, PRIMARY KEY (player_id, case_id)) CHARACTER SET utf8mb4`);
    },
    async createSession(name) {
      const code = newCode();
      await q("INSERT INTO fq_sessions (code, name, open_cases) VALUES (?, ?, '[]')", [code, name]);
      return this.getSession(code);
    },
    async listSessions() {
      return (await q("SELECT * FROM fq_sessions ORDER BY created_at DESC")).map(session);
    },
    async getSession(code) {
      return session((await q("SELECT * FROM fq_sessions WHERE code = ?", [code]))[0]) || null;
    },
    async setOpenCases(code, ids) {
      await q("UPDATE fq_sessions SET open_cases = ? WHERE code = ?", [JSON.stringify(ids), code]);
    },
    async deleteSession(code) {
      const ids = inList((await q("SELECT id FROM fq_players WHERE session_code = ?", [code])).map((r) => r.id));
      await q("DELETE FROM fq_attempts WHERE player_id IN (?)", [ids]);
      await q("DELETE FROM fq_done WHERE player_id IN (?)", [ids]);
      await q("DELETE FROM fq_players WHERE session_code = ?", [code]);
      await q("DELETE FROM fq_sessions WHERE code = ?", [code]);
    },
    async createPlayer(sessionCode, name, seed) {
      const token = newToken();
      await q("INSERT INTO fq_players (token, session_code, name, seed) VALUES (?, ?, ?, ?)", [token, sessionCode, name, seed]);
      return this.getPlayerByToken(token);
    },
    async updatePlayerSeed(id, seed) {
      await q("UPDATE fq_players SET seed = ? WHERE id = ?", [seed, id]);
    },
    async getPlayerByToken(token) {
      return player((await q("SELECT * FROM fq_players WHERE token = ?", [token]))[0]) || null;
    },
    async listPlayers(sessionCode) {
      return (await q("SELECT * FROM fq_players WHERE session_code = ? ORDER BY id", [sessionCode])).map(player);
    },
    async addAttempt(playerId, caseId, n, text, result) {
      await q("INSERT INTO fq_attempts (player_id, case_id, n, text, result, score) VALUES (?, ?, ?, ?, ?, ?)", [playerId, caseId, n, text, JSON.stringify(result), result.score]);
    },
    async listAttempts(playerIds) {
      const rows = await q("SELECT * FROM fq_attempts WHERE player_id IN (?) ORDER BY id", [inList(playerIds)]);
      return rows.map((r) => ({ playerId: r.player_id, caseId: r.case_id, n: r.n, text: r.text, result: JSON.parse(r.result), score: r.score, createdAt: r.created_at }));
    },
    async setDone(playerId, caseId) {
      await q("INSERT IGNORE INTO fq_done (player_id, case_id) VALUES (?, ?)", [playerId, caseId]);
    },
    async listDone(playerIds) {
      return (await q("SELECT * FROM fq_done WHERE player_id IN (?)", [inList(playerIds)])).map((r) => ({ playerId: r.player_id, caseId: r.case_id }));
    },
  };
}

export async function createStore() {
  const store = process.env.DB_HOST ? await mysqlStore() : memoryStore();
  await store.init();
  return store;
}
