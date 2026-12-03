(function () {
  const app = document.getElementById("app");
  const { portrait, icon } = window.Sprites;
  const WORLDS = { 1: "MONDE 1 · RECONNAÎTRE (POSITIF)", 2: "MONDE 2 · AJUSTER (CORRECTIF)", 3: "MONDE 3 · LES DRIVERS", 4: "MONDE 4 · PAIRS ET CHEFS (OSBD)" };
  let code = null;
  let cases = [];
  let info = {};
  let timer = null;
  try { code = sessionStorage.getItem("fq-admin"); } catch {}

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat(Infinity)) if (c != null && c !== false) el.append(c);
    return el;
  }
  async function api(path, method, body) {
    const res = await fetch(path, { method: method || "GET", headers: { "Content-Type": "application/json", "x-admin-code": code || "" }, body: body ? JSON.stringify(body) : undefined });
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok) { const e = new Error(data.error || "Erreur de connexion."); e.status = res.status; throw e; }
    return data;
  }
  function show(...nodes) { clearInterval(timer); app.replaceChildren(...nodes.flat(Infinity).filter((n) => n != null && n !== false)); window.depix(app); }
  const header = (...right) => h("div", { class: "hud" }, h("h2", { class: "grow", style: "color:var(--mint)", text: "FEEDBACK QUEST · FORMATEUR" }), right);

  // ---------- Connexion ----------
  function viewLogin(message) {
    const input = h("input", { type: "password", autocomplete: "current-password", "aria-label": "Code formateur", style: "width:100%;font-size:17px;padding:12px;border:0" });
    const err = h("p", { class: "error small", role: "alert", text: message || "" });
    show(
      h("div", { class: "title", style: "max-width:420px;margin:0 auto;width:100%" },
        h("div", { class: "logo" }, h("span", { class: "l1", text: "FEEDBACK" }), h("span", { class: "l2", text: "QUEST" }), h("span", { class: "sub", text: "ESPACE FORMATEUR" })),
        h("form", { class: "panel stack", onsubmit: async (e) => {
          e.preventDefault();
          code = input.value.trim();
          try { info = await api("/api/admin/login", "POST"); sessionStorage.setItem("fq-admin", code); await start(); }
          catch (ex) { err.textContent = ex.message; }
        } },
          h("label", { class: "field" }, h("span", { text: "Code formateur" }), input),
          err,
          h("button", { class: "btn", type: "submit" }, "ENTRER"),
        ),
      ),
    );
    input.focus();
  }

  async function start() {
    cases = await api("/api/admin/cases");
    const wanted = new URLSearchParams(location.search).get("s");
    wanted ? viewSession(wanted) : viewSessions();
  }

  // ---------- Liste des sessions ----------
  async function viewSessions() {
    history.replaceState(null, "", "/formateur");
    const sessions = await api("/api/admin/sessions");
    const name = h("input", { type: "text", placeholder: "Nom de la session, par exemple : Groupe 1", maxlength: 80, "aria-label": "Nom de la nouvelle session" });
    show(
      header(h("button", { class: "btn ghost small", style: "width:auto", onclick: () => { sessionStorage.removeItem("fq-admin"); code = null; viewLogin(); } }, "DÉCONNEXION")),
      info.graderMode === "demo" ? h("div", { class: "panel coral thin" }, h("span", { class: "label coral", text: "NOTATION PAR IA NON ACTIVÉE" }), h("p", { text: "La variable ANTHROPIC_API_KEY n'est pas définie sur le serveur. Les notes sont des estimations par mots-clés." })) : null,
      info.storage === "mémoire" ? h("div", { class: "panel yellow thin" }, h("span", { class: "label yellow", text: "STOCKAGE EN MÉMOIRE" }), h("p", { text: "Aucune base de données n'est reliée : les sessions seront perdues au redémarrage du serveur." })) : null,
      h("form", { class: "panel stack", onsubmit: async (e) => { e.preventDefault(); const s = await api("/api/admin/sessions", "POST", { name: name.value }); viewSession(s.code); } },
        h("span", { class: "label", text: "NOUVELLE SESSION" }),
        name,
        h("button", { class: "btn", type: "submit" }, "CRÉER LA SESSION"),
      ),
      h("div", { class: "sessions" },
        h("h3", { style: "margin:10px 4px", text: sessions.length ? "SESSIONS EXISTANTES" : "AUCUNE SESSION POUR L'INSTANT" }),
        sessions.map((s) => h("button", { class: "card", onclick: () => viewSession(s.code) },
          h("span", { class: "num", style: "width:auto;font-size:12px", text: s.code }),
          h("span", { class: "grow" }, h("span", { class: "ttl", text: s.name }), h("br"), h("span", { class: "who", text: `${s.players} participant${s.players > 1 ? "s" : ""} · ${s.openCases.length} cas ouvert${s.openCases.length > 1 ? "s" : ""}` })),
        )),
      ),
    );
  }

  // ---------- Pilotage d'une session ----------
  async function viewSession(sessionCode) {
    let data;
    try { data = await api("/api/admin/sessions/" + sessionCode); } catch (ex) { return viewSessions(); }
    history.replaceState(null, "", "/formateur?s=" + sessionCode);
    const joinUrl = `${location.origin}/?s=${sessionCode}`;
    let open = new Set(data.session.openCases);
    const playersBox = h("div", {});
    const countEl = h("span", {});
    const boxes = new Map();

    async function saveOpen() {
      const res = await api(`/api/admin/sessions/${sessionCode}/cases`, "POST", { open: [...open] });
      open = new Set(res.openCases);
      renderPlayers();
    }
    function setMany(ids, on) {
      ids.forEach((id) => { on ? open.add(id) : open.delete(id); boxes.get(id).checked = on; });
      saveOpen();
    }

    const caseList = [1, 2, 3, 4].map((w) => {
      const list = cases.filter((c) => c.world === w);
      return h("div", {},
        h("div", { class: "whead" },
          h("h3", { text: WORLDS[w] }),
          h("button", { class: "btn small", onclick: () => setMany(list.map((c) => c.id), true) }, "TOUT OUVRIR"),
          h("button", { class: "btn ghost small", onclick: () => setMany(list.map((c) => c.id), false) }, "TOUT FERMER"),
        ),
        h("div", { class: "caselist" }, list.map((c) => {
          const box = h("input", { type: "checkbox", checked: open.has(c.id), onchange: () => { box.checked ? open.add(c.id) : open.delete(c.id); saveOpen(); } });
          boxes.set(c.id, box);
          return h("label", { class: "caseitem" }, box, h("span", { class: "n", text: String(c.id).padStart(2, "0") }), h("span", {}, c.title, h("span", { class: "muted", text: ` · ${c.type}${c.sens !== "descendant" ? " · " + c.sens : ""}${c.driver ? " · " + c.driver : ""}` })));
        })),
      );
    });

    function total(p) { return Object.values(p.cases).reduce((a, x) => a + x.best, 0); }
    function renderPlayers() {
      const cols = cases.filter((c) => open.has(c.id) || data.players.some((p) => p.cases[c.id]));
      countEl.textContent = `${data.players.length} PARTICIPANT${data.players.length > 1 ? "S" : ""}`;
      if (!data.players.length) return playersBox.replaceChildren(h("p", { class: "muted", text: "Personne n'a encore rejoint la session. Affiche le QR code : les participants le scannent avec leur téléphone." }));
      playersBox.replaceChildren(h("div", { class: "tablewrap" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", { style: "text-align:left", text: "PARTICIPANT" }), cols.map((c) => h("th", { title: c.title, text: String(c.id).padStart(2, "0") })), h("th", { text: "TOTAL" }))),
        h("tbody", {}, [...data.players].sort((a, b) => total(b) - total(a)).map((p) => h("tr", {},
          h("td", { class: "pl" }, portrait(p.seed, "happy"), p.name),
          cols.map((c) => {
            const x = p.cases[c.id];
            if (!x) return h("td", { class: "muted", text: "·" });
            const cls = x.best >= 16 ? "s3" : x.best >= 12 ? "s2" : "s1";
            return h("td", {}, h("button", { class: `chip ${cls}${x.done ? "" : " wip"}`, title: x.done ? "Cas terminé" : "Cas en cours", onclick: () => viewAttempts(p, c, x) }, `${x.best}`));
          }),
          h("td", { class: "pix", style: "font-size:10px;color:var(--yellow)", text: String(total(p)) }),
        ))),
      )));
    }

    show(
      header(
        h("button", { class: "btn small", style: "width:auto", onclick: () => viewBoard(data) }, "CLASSEMENT"),
        h("button", { class: "btn ghost small", style: "width:auto", onclick: viewSessions }, "SESSIONS"),
      ),
      h("div", { class: "cols" },
        h("div", { class: "stack" },
          h("div", { class: "panel blue stack" },
            h("span", { class: "label", text: data.session.name }),
            h("img", { class: "qr", alt: "QR code pour rejoindre la session", src: "/api/qr?text=" + encodeURIComponent(joinUrl) }),
            h("div", { class: "bigcode", text: sessionCode }),
            h("p", { class: "url", text: joinUrl }),
          ),
          h("button", { class: "btn ghost small", onclick: () => viewQr(joinUrl, sessionCode) }, "QR CODE EN GRAND"),
          h("button", { class: "btn coral small", onclick: async () => { if (confirm("Supprimer cette session, ses participants et tous leurs feedbacks ? Cette action est définitive.")) { await api("/api/admin/sessions/" + sessionCode, "DELETE"); viewSessions(); } } }, "SUPPRIMER LA SESSION"),
          h("p", { class: "small muted", text: "Les feedbacks écrits par les participants sont enregistrés et visibles ici. Préviens-les en début de partie, et supprime la session après la formation." }),
        ),
        h("div", { class: "stack" },
          h("div", { class: "panel" }, h("div", { class: "row" }, h("span", { class: "label grow", style: "margin:0" }, countEl), h("span", { class: "small muted", text: "Clique sur une note pour lire le feedback." })), h("div", { style: "height:10px" }), playersBox),
          h("div", { class: "panel" }, h("span", { class: "label", text: "CAS OUVERTS AUX PARTICIPANTS" }), caseList),
        ),
      ),
    );
    renderPlayers();
    timer = setInterval(async () => {
      if (document.querySelector(".overlay")) return;
      try { data = await api("/api/admin/sessions/" + sessionCode); renderPlayers(); } catch {}
    }, 4000);
  }

  function overlay(...content) {
    const o = h("div", { class: "overlay", role: "dialog", "aria-modal": "true" }, h("div", { class: "box" }, h("button", { class: "btn ghost small", style: "width:auto;align-self:flex-end", onclick: () => o.remove() }, "FERMER"), content));
    document.addEventListener("keydown", function esc(e) { if (e.key === "Escape") { o.remove(); document.removeEventListener("keydown", esc); } });
    document.body.append(o); window.depix(o);
    return o;
  }

  function viewQr(url, sessionCode) {
    overlay(h("div", { style: "max-width:520px;margin:0 auto;width:100%" , class: "stack" }, h("img", { class: "qr", alt: "QR code", src: "/api/qr?text=" + encodeURIComponent(url) }), h("div", { class: "bigcode", style: "font-size:56px", text: sessionCode }), h("p", { class: "url", style: "font-size:18px", text: url })));
  }

  function viewAttempts(p, c, x) {
    let anonymous = false;
    const title = h("h2", { style: "color:var(--yellow)" });
    const setTitle = () => { title.textContent = `CAS ${String(c.id).padStart(2, "0")} · ${c.title.toUpperCase()} · ${anonymous ? "ANONYME" : p.name.toUpperCase()}`; };
    setTitle();
    overlay(
      title,
      h("button", { class: "btn small", style: "width:auto;align-self:flex-start", onclick: (e) => { anonymous = !anonymous; setTitle(); e.target.textContent = anonymous ? "AFFICHER LE PRÉNOM" : "MASQUER LE PRÉNOM (PROJECTION)"; } }, "MASQUER LE PRÉNOM (PROJECTION)"),
      x.attempts.map((a) => h("div", { class: "panel" },
        h("span", { class: "label", text: `ESSAI ${a.n} · ${a.score}/20 · ${a.steps.map((s) => `${s.lettre}${s.note}`).join(" ")} · FORME ${a.formulation.note}/6 · BONUS ${a.bonus.micro_oui + a.bonus.adaptation}/2` }),
        h("p", { class: "attempt", text: a.text }),
        h("p", { class: "small muted", style: "margin-top:10px", text: `Indice donné : ${a.indice}` }),
      )),
      h("details", {}, h("summary", { text: `EXEMPLE DE BON FEEDBACK · ${c.structure}` }), h("div", { class: "inner" }, c.exemple.map(([k, t]) => h("div", { class: "seg" + (k === "M" ? " m" : "") }, h("span", { class: "l", text: k === "M" ? "OUI" : k }), h("span", { class: "t grow", text: t }))))),
    );
  }

  function viewBoard(data) {
    const rows = data.players.map((p) => ({ p, pts: Object.values(p.cases).reduce((a, x) => a + x.best, 0), n: Object.values(p.cases).filter((x) => x.done).length })).sort((a, b) => b.pts - a.pts).slice(0, 15);
    window.Sfx.win();
    overlay(h("div", { class: "board stack" },
      h("div", { class: "logo" }, h("span", { class: "l1", text: "HIGH" }), h("span", { class: "l2", text: "SCORES" })),
      rows.length ? rows.map((r, i) => h("div", { class: "line" }, h("span", { text: String(i + 1).padStart(2, "0") }), portrait(r.p.seed, i < 3 ? "happy" : "neutral", "tiny"), h("span", { text: r.p.name.toUpperCase() }), h("span", { class: "pts", text: `${r.pts} PTS` }))) : h("p", { class: "center muted", text: "Aucun score pour l'instant." }),
    ));
  }

  (async () => {
    if (!code) return viewLogin();
    try { info = await api("/api/admin/login", "POST"); await start(); } catch { viewLogin(); }
  })();
})();
