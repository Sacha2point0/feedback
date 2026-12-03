// Construit data/cases.json à partir de content/cas.md et content/exemples.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const md = fs.readFileSync(path.join(root, "content/cas.md"), "utf8");
const exemples = JSON.parse(fs.readFileSync(path.join(root, "content/exemples.json"), "utf8"));

const ROLES = {
  RS: "responsable de secteur",
  RGP: "responsable de gestion de proximité",
  RP: "responsable de pôle",
  RSV: "responsable de service",
};
const DRIVERS = ["Sois parfait", "Fais plaisir", "Sois fort", "Dépêche-toi", "Fais des efforts"];

const section = (block, label) => {
  const m = block.match(new RegExp(`\\*\\*${label}\\.?\\*\\*\\s*([^\\n]+)`));
  return m ? m[1].trim() : null;
};

const cases = [];
const parts = md.split(/^### /m).slice(1);
for (const part of parts) {
  const head = part.match(/^(\d+)\. ([^\n]+)\n/);
  if (!head) continue;
  const id = Number(head[1]);
  const bits = head[2].split(" · ").map((s) => s.trim());
  const title = bits[0];
  const driver = bits.find((b) => DRIVERS.includes(b)) || null;
  let type = bits.find((b) => b === "positif" || b === "correctif");
  if (!type) type = id <= 10 ? "positif" : "correctif";

  const who = part.match(/\*\*Qui donne :\*\*\s*(.+?)\s*·\s*\*\*Qui reçoit :\*\*\s*([^·\n]+)(?:·\s*\*\*Sens :\*\*\s*([^\n]+))?/);
  const giverRaw = who[1].trim();
  const sigle = giverRaw.match(/^(RSV|RGP|RS|RP)/)[1];
  const giverDetail = (giverRaw.match(/\((.+)\)/) || [])[1] || null;
  const receiverRaw = who[2].trim();
  const sensRaw = (who[3] || "descendant").trim();
  const sens = sensRaw.startsWith("entre") ? "pairs" : sensRaw.startsWith("asc") ? "ascendant" : "descendant";

  let name, role;
  if (receiverRaw.includes(",")) {
    [name, role] = receiverRaw.split(/,\s*/);
  } else {
    name = null;
    role = receiverRaw;
  }

  const world = id <= 10 ? 1 : id <= 20 ? 2 : id <= 30 ? 3 : 4;
  const ex = exemples[String(id)];
  if (!ex) throw new Error(`Exemple manquant pour le cas ${id}`);

  cases.push({
    id,
    world,
    title,
    type,
    sens,
    structure: sens === "descendant" ? "OSCAR" : "OSBD",
    driver,
    giver: { sigle, role: ROLES[sigle], detail: giverDetail },
    receiver: { name, role },
    situation: section(part, "Situation"),
    faits: section(part, "Faits observables"),
    enjeu: section(part, "Enjeu"),
    replique: section(part, "Ce qu'on entend"),
    indices: section(part, "Indices du driver"),
    adapter: section(part, "Pour adapter"),
    exemple: ex,
  });
}

if (cases.length !== 40) throw new Error(`40 cas attendus, ${cases.length} trouvés`);
fs.mkdirSync(path.join(root, "data"), { recursive: true });
fs.writeFileSync(path.join(root, "data/cases.json"), JSON.stringify(cases, null, 1));
console.log(`data/cases.json : ${cases.length} cas`);
