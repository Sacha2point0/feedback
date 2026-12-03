(function () {
  const app = document.getElementById("app");
  const { portrait, icon } = window.Sprites;
  const Sfx = window.Sfx;
  const MAX_TEXT = 1500;
  const WORLDS = {
    1: ["MONDE 1 · RECONNAÎTRE", "Feedback positif : nommer une force pour qu'elle se reproduise."],
    2: ["MONDE 2 · AJUSTER", "Feedback correctif : comprendre un écart et convenir de la suite."],
    3: ["MONDE 3 · LES DRIVERS", "Même fond, autre forme : adapte ton feedback à la personne."],
    4: ["MONDE 4 · PAIRS ET CHEFS", "Sans autorité : tu exprimes, tu demandes."],
  };
  const SENS = { descendant: "Vers ton collaborateur", pairs: "Entre pairs", ascendant: "Vers ton supérieur" };
  const STEP_NAMES = { M: "Micro oui" };

  let token = null;
  let state = null;
  let pollTimer = null;
  let cleanup = null;
  try {
    token = localStorage.getItem("fq-token");
  } catch {}

  // ---------- Outils ----------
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
  const save = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
  const load = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

  async function api(path, body) {
    const res = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(token ? { "x-player-token": token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok) {
      const err = new Error(data.error || "Erreur de connexion. Vérifie ton réseau et réessaie.");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function toast(msg) {
    document.querySelector(".toast")?.remove();
    const t = h("div", { class: "toast", role: "alert", text: msg });
    document.body.append(t);
    setTimeout(() => t.remove(), 5000);
  }

  function show(...nodes) {
    clearInterval(pollTimer);
    if (cleanup) { cleanup(); cleanup = null; }
    app.replaceChildren(...nodes.flat(Infinity).filter((n) => n != null && n !== false)); window.depix(app);
    window.scrollTo(0, 0);
  }

  function typewriter(el, text, done) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = text; done && done(); return () => {}; }
    let i = 0;
    const timer = setInterval(() => {
      i += 2;
      el.textContent = text.slice(0, i);
      if (i % 6 === 0) Sfx.tick();
      if (i >= text.length) finish();
    }, 22);
    function finish() { clearInterval(timer); el.textContent = text; done && done(); done = null; }
    return finish;
  }

  const starsFor = (score) => (score >= 16 ? 3 : score >= 12 ? 2 : score >= 8 ? 1 : 0);
  const rankFor = (score) => (score >= 18 ? "LÉGENDAIRE" : score >= 15 ? "EXPERT" : score >= 12 ? "SOLIDE" : score >= 8 ? "EN PROGRÈS" : "À RETRAVAILLER");
  function stars(n, size) {
    return h("span", { class: "stars", "aria-label": `${n} étoile${n > 1 ? "s" : ""} sur 3` }, [0, 1, 2].map((i) => { const s = icon("star", size || 14); if (i >= n) s.classList.add("off"); return s; }));
  }
  function hearts(left) {
    return h("span", { class: "hearts", "aria-label": `${left} essai${left > 1 ? "s" : ""} restant${left > 1 ? "s" : ""}` }, [0, 1, 2].map((i) => { const s = icon("heart", 16); if (i >= left) s.classList.add("lost"); return s; }));
  }
  const npcSeed = (c) => (c.receiver.name ? c.receiver.name + c.id : "chef" + c.id);
  const npcName = (c) => c.receiver.name || { 20: "Ton responsable", 36: "Ton RGP", 37: "Ton responsable", 38: "Ton RGP", 39: "Ton directeur d'agence", 40: "Ton directeur" }[c.id] || "Ton responsable";
  const progressOf = (c) => state.progress[c.id] || { attempts: [], best: 0, done: false };
  const muteBtn = () => {
    const b = h("button", { class: "iconbtn", "aria-label": "Couper ou remettre le son", onclick: () => { Sfx.toggle(); b.replaceChildren(icon(Sfx.muted ? "mute" : "sound", 16)); } }, icon(Sfx.muted ? "mute" : "sound", 16));
    return b;
  };

  // ---------- Écran titre ----------
  function viewTitle(prefill, sessionName) {
    let reroll = 0;
    const code = h("input", { type: "text", class: "code", maxlength: 5, autocomplete: "off", autocapitalize: "characters", spellcheck: "false", value: prefill || "", "aria-label": "Code de la session" });
    const name = h("input", { type: "text", maxlength: 20, autocomplete: "given-name", placeholder: "Ton prénom", "aria-label": "Ton prénom" });
    const err = h("p", { class: "error small", role: "alert" });
    const avatarBox = h("div", {});
    const seed = () => (name.value.trim() || "joueur") + (reroll ? "#" + reroll : "");
    const drawAvatar = () => avatarBox.replaceChildren(portrait(seed(), "happy"));
    name.addEventListener("input", drawAvatar);
    drawAvatar();

    const go = h("button", { class: "btn", type: "submit" }, icon("play", 12), "COMMENCER");
    const form = h("form", { class: "panel stack", onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = "";
      go.disabled = true;
      try {
        const data = await api("/api/join", { code: code.value, name: name.value, seed: seed() });
        token = data.token;
        state = data.state;
        save("fq-token", token);
        Sfx.start();
        viewMap();
      } catch (ex) {
        err.textContent = ex.message;
        Sfx.bad();
        go.disabled = false;
      }
    } },
      sessionName ? h("p", { class: "center small muted", text: `Session : ${sessionName}` }) : null,
      h("label", { class: "field" }, h("span", { text: "Code de la session" }), code),
      h("div", { class: "row" },
        avatarBox,
        h("label", { class: "field grow" }, h("span", { text: "Ton prénom" }), name),
      ),
      h("button", { class: "btn ghost small", type: "button", onclick: () => { reroll++; drawAvatar(); Sfx.select(); } }, "CHANGER D'AVATAR"),
      err,
      go,
    );

    show(
      h("div", { class: "title" },
        h("div", { class: "logo" },
          h("span", { class: "l1", text: "FEEDBACK" }),
          h("span", { class: "l2", text: "QUEST" }),
          h("span", { class: "sub blink", text: "DONNE LE BON FEEDBACK" }),
        ),
        h("div", { class: "cast" }, ["Karim1", "Nadia3", "Bruno11", "Aurélie25"].map((s, i) => portrait(s, i % 2 ? "happy" : "neutral", "bob"))),
        form,
        h("p", { class: "brand", text: "WORKLAB · CULTURE DU FEEDBACK" }),
      ),
    );
    (prefill ? name : code).focus({ preventScroll: true });
  }

  // ---------- Carte des niveaux ----------
  function viewMap() {
    const open = state.cases.filter((c) => c.open);
    const doneList = open.filter((c) => progressOf(c).done);
    const total = Object.values(state.progress).reduce((a, p) => a + p.best, 0);
    const openKey = () => state.cases.filter((c) => c.open).map((c) => c.id).join(",");
    const before = openKey();

    const hud = h("div", { class: "hud" },
      portrait(state.player.seed, "happy", "tiny"),
      h("div", { class: "grow" },
        h("div", { class: "name", text: state.player.name }),
        h("div", { class: "xp", text: `${total} PTS · ${doneList.length}/${open.length} CAS` }),
      ),
      muteBtn(),
    );

    const worlds = [1, 2, 3, 4].map((w) => {
      const all = state.cases.filter((c) => c.world === w);
      const opened = all.filter((c) => c.open);
      if (!opened.length) return null;
      const locked = all.length - opened.length;
      return h("section", { class: "world" },
        h("h2", { text: WORLDS[w][0] }),
        h("p", { class: "wsub", text: WORLDS[w][1] }),
        opened.map((c) => {
          const p = progressOf(c);
          const left = 3 - p.attempts.length;
          return h("button", { class: "card" + (p.done ? " done" : p.attempts.length ? "" : " new"), onclick: () => { Sfx.select(); p.done ? viewFinal(c) : p.attempts.length ? viewResult(c, p.attempts[p.attempts.length - 1], left, true) : viewIntro(c); } },
            h("span", { class: "num", text: String(c.id).padStart(2, "0") }),
            h("span", { class: "grow" },
              h("span", { class: "ttl", text: c.title }), h("br"),
              h("span", { class: "who", text: `${npcName(c)} · ${c.type}${c.driver ? " · " + c.driver : ""}` }),
            ),
            p.done ? h("span", { class: "center" }, stars(starsFor(p.best)), h("div", { class: "pix", style: "font-size:9px;margin-top:4px", text: `${p.best}/20` })) : p.attempts.length ? hearts(left) : h("span", { class: "tag yellow", text: "NEW" }),
          );
        }),
        locked ? h("p", { class: "locked" }, icon("lock", 12), `${locked} cas verrouillé${locked > 1 ? "s" : ""}`) : null,
      );
    });

    show(
      hud,
      h("p", { class: "small muted", text: `Session : ${state.session.name}` }),
      state.graderMode === "demo" ? h("p", { class: "small", style: "color:var(--yellow)", text: "Mode démo : la notation par IA n'est pas activée, les notes sont approximatives." }) : null,
      open.length ? worlds : h("div", { class: "panel waiting stack" },
        h("h2", { text: "EN ATTENTE" }),
        h("div", { class: "dots" }, h("span"), h("span"), h("span")),
        h("p", { text: "Le formateur n'a pas encore ouvert de cas. Garde cette page ouverte : les niveaux apparaîtront ici." }),
      ),
      h("button", { class: "btn ghost small", onclick: () => { if (confirm("Quitter la session ? Ta progression reste enregistrée, mais tu devras te reconnecter avec un nouveau prénom.")) { save("fq-token", null); token = null; state = null; viewTitle(); } } }, "QUITTER LA SESSION"),
    );

    pollTimer = setInterval(async () => {
      try {
        state = await api("/api/state");
        if (openKey() !== before) { Sfx.coin(); viewMap(); }
      } catch (ex) {
        if (ex.status === 401) { save("fq-token", null); token = null; viewTitle(); toast(ex.message); }
      }
    }, 6000);
  }

  // ---------- Dialogue d'introduction ----------
  function viewIntro(c) {
    const who = npcName(c);
    const role = `${c.giver.role}${c.giver.detail ? ` (${c.giver.detail})` : ""}`;
    const pages = [
      { speaker: "MISSION", expr: "neutral", text: `Tu es ${role}.\nTu vas donner un feedback ${c.type} à ${c.receiver.name ? `${c.receiver.name}, ${c.receiver.role}` : c.receiver.role}.` },
      { speaker: "SITUATION", expr: "neutral", text: c.situation },
      { speaker: "CE QUE TU AS OBSERVÉ", expr: "neutral", text: c.faits },
    ];
    if (c.replique) pages.push({ speaker: who.toUpperCase(), expr: "talk", text: c.replique });
    if (c.driver) pages.push({ speaker: `DRIVER · ${c.driver.toUpperCase()}`, expr: "neutral", text: `Indices : ${c.indices}\nLe fond de ton feedback ne change pas. Adapte la forme.` });
    pages.push({ speaker: "STRUCTURE", expr: "neutral", text: `${SENS[c.sens]} : utilise ${c.structure}.\n${state.structures[c.structure].map((s) => `${s.lettre} · ${s.nom}`).join("\n")}\nTu as 3 essais.` });

    let i = 0;
    let skip = null;
    let typing = false;
    const spriteBox = h("div", {});
    const speaker = h("span", { class: "speaker" });
    const text = h("p", { class: "text" });
    const next = h("span", { class: "next blink", text: "▼" });

    function render() {
      const p = pages[i];
      spriteBox.replaceChildren(portrait(npcSeed(c), p.expr, "big bob"));
      speaker.textContent = p.speaker;
      next.style.visibility = "hidden";
      typing = true;
      skip = typewriter(text, p.text, () => { typing = false; next.style.visibility = "visible"; });
    }
    function advance() {
      if (typing) return skip();
      Sfx.select();
      if (++i >= pages.length) return viewWrite(c);
      render();
    }

    show(
      h("div", { class: "hud" },
        h("button", { class: "iconbtn", "aria-label": "Retour à la carte", onclick: (e) => { e.stopPropagation(); viewMap(); } }, icon("back", 14)),
        h("div", { class: "grow name", text: `CAS ${String(c.id).padStart(2, "0")}` }),
        h("button", { class: "btn ghost small", style: "width:auto", onclick: (e) => { e.stopPropagation(); skip && skip(); viewWrite(c); } }, "PASSER"),
      ),
      h("div", { class: "scene", role: "button", tabindex: "0", "aria-label": "Continuer le dialogue", onclick: advance, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); advance(); } } },
        h("div", { class: "stage" },
          h("h2", { class: "center", style: "color:var(--yellow)", text: c.title.toUpperCase() }),
          spriteBox,
          h("span", { class: "nameplate", text: `${who.toUpperCase()}${c.receiver.name ? " · " + c.receiver.role.toUpperCase() : ""}` }),
        ),
        h("div", { class: "panel blue dialog", "aria-live": "polite" }, speaker, text, next),
      ),
    );
    render();
  }

  // ---------- Saisie du feedback ----------
  function viewWrite(c) {
    const p = progressOf(c);
    const last = p.attempts[p.attempts.length - 1];
    const left = 3 - p.attempts.length;
    const who = npcName(c);
    const draftKey = `fq-draft-${state.session.code}-${c.id}`;
    const steps = state.structures[c.structure];

    const area = h("textarea", { maxlength: MAX_TEXT + 200, placeholder: `Écris ce que tu dirais à ${who === c.receiver.name ? who : who.toLowerCase()}, comme si tu lui parlais.`, "aria-label": "Ton feedback" });
    area.value = load(draftKey) ?? (last ? last.text : "");
    const counter = h("p", { class: "counter" });
    const send = h("button", { class: "btn" }, icon("play", 12), "ENVOYER");
    const err = h("p", { class: "error small", role: "alert" });
    const refresh = () => {
      const n = area.value.trim().length;
      counter.textContent = `${n} / ${MAX_TEXT}`;
      counter.classList.toggle("over", n > MAX_TEXT);
      send.disabled = n < 20 || n > MAX_TEXT;
      save(draftKey, area.value);
    };
    area.addEventListener("input", refresh);

    const help = h("p", { class: "stephelp", text: "Touche une lettre pour un rappel de l'étape." });
    const stepBtns = steps.map((s) => h("button", { class: "step", type: "button", onclick: () => { stepBtns.forEach((b) => b.classList.remove("sel")); stepBtns[steps.indexOf(s)].classList.add("sel"); help.textContent = `${s.nom} : ${s.aide}`; Sfx.tick(); } }, h("span", { class: "l", text: s.lettre }), h("span", { class: "n", text: s.nom })));

    // Dictée vocale, si le navigateur la propose
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let rec = null;
    const mic = SR ? h("button", { class: "btn ghost small", type: "button", onclick: () => {
      if (rec) { rec.stop(); return; }
      rec = new SR();
      rec.lang = "fr-FR";
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) area.value = (area.value + " " + e.results[i][0].transcript).trim(); refresh(); };
      rec.onend = () => { rec = null; mic.replaceChildren(icon("mic", 14), "DICTER"); };
      rec.onerror = () => toast("La dictée n'a pas pu démarrer. Autorise le micro ou écris ton texte.");
      rec.start();
      mic.replaceChildren(icon("mic", 14), "ARRÊTER LA DICTÉE");
    } }, icon("mic", 14), "DICTER") : null;
    cleanup = () => rec && rec.stop();

    send.addEventListener("click", async () => {
      err.textContent = "";
      const text = area.value.trim();
      Sfx.send();
      viewLoading(c);
      try {
        const data = await api("/api/attempt", { caseId: c.id, text });
        (state.progress[c.id] ||= { attempts: [], best: 0, done: false }).attempts.push(data.attempt);
        state.progress[c.id].best = Math.max(state.progress[c.id].best, data.attempt.score);
        save(draftKey, null);
        viewResult(c, data.attempt, data.remaining, false);
      } catch (ex) {
        Sfx.bad();
        viewWrite(c);
        toast(ex.message);
      }
    });

    show(
      h("div", { class: "hud" },
        h("button", { class: "iconbtn", "aria-label": "Retour à la carte", onclick: () => viewMap() }, icon("back", 14)),
        h("div", { class: "grow name", text: `CAS ${String(c.id).padStart(2, "0")} · ESSAI ${p.attempts.length + 1}/3` }),
        hearts(left),
      ),
      h("div", { class: "row", style: "align-items:flex-start" },
        portrait(npcSeed(c), c.replique ? "talk" : "neutral"),
        h("div", { class: "grow stack", style: "gap:8px" },
          h("div", {}, h("b", { text: who }), c.receiver.name ? h("span", { class: "muted small", text: ` · ${c.receiver.role}` }) : null),
          c.replique ? h("div", { class: "bubble", text: c.replique }) : null,
          h("div", { class: "tags" },
            h("span", { class: "tag" + (c.type === "correctif" ? " coral" : ""), text: c.type.toUpperCase() }),
            h("span", { class: "tag line", text: c.structure }),
            c.driver ? h("span", { class: "tag yellow", text: c.driver.toUpperCase() }) : null,
          ),
        ),
      ),
      h("details", { open: !last },
        h("summary", { text: "LE DOSSIER" }),
        h("div", { class: "inner" },
          h("p", {}, h("b", { text: "Ton rôle" }), `${c.giver.role}${c.giver.detail ? ` (${c.giver.detail})` : ""} · ${SENS[c.sens].toLowerCase()}`),
          h("p", {}, h("b", { text: "Situation" }), c.situation),
          h("p", {}, h("b", { text: "Faits observables" }), c.faits),
          c.enjeu ? h("p", {}, h("b", { text: "Enjeu" }), c.enjeu) : null,
          c.driver ? h("p", {}, h("b", { text: `Driver : ${c.driver}` }), c.indices) : null,
        ),
      ),
      last ? h("div", { class: "panel yellow thin" }, h("span", { class: "label yellow" }, icon("chest", 11), " INDICE DE L'ESSAI " + last.n), h("p", { text: last.indice })) : null,
      h("div", { class: "steps" }, stepBtns),
      help,
      h("div", { style: "margin:0 4px" }, area),
      counter,
      err,
      mic,
      send,
    );
    refresh();
  }

  // ---------- Attente de la note ----------
  function viewLoading(c) {
    const tips = ["Des faits, pas des jugements.", "Exigeant sur le résultat, bienveillant sur la personne.", "« Et » plutôt que « mais ».", "Ni « toujours », ni « jamais ».", "Un bon feedback commence par un micro oui."];
    const tip = h("p", { class: "muted", text: tips[Math.floor(Math.random() * tips.length)] });
    show(
      h("div", { class: "loading" },
        portrait(npcSeed(c), "neutral", "big bob"),
        h("h2", { text: `${npcName(c).toUpperCase()} T'ÉCOUTE` }),
        h("div", { class: "dots" }, h("span"), h("span"), h("span")),
        h("p", { text: "L'arbitre analyse ton feedback." }),
        tip,
      ),
    );
    const timer = setInterval(() => { tip.textContent = tips[Math.floor(Math.random() * tips.length)]; }, 3500);
    cleanup = () => clearInterval(timer);
  }

  // ---------- Résultat d'un essai ----------
  function viewResult(c, a, remaining, replay) {
    const expr = a.score >= 14 ? "happy" : a.score >= 8 ? "neutral" : "grumpy";
    const scoreEl = h("span", { text: replay ? String(a.score) : "0" });
    const rank = h("div", { class: "rank", text: replay ? rankFor(a.score) : " " });
    const starBox = h("div", { style: "margin-top:8px;min-height:20px" }, replay ? stars(starsFor(a.score), 20) : null);
    const reaction = h("div", { class: "bubble up", "aria-live": "polite" });

    const crits = a.steps.map((s) => h("div", { class: `crit n${s.note}` + (replay ? " on" : "") },
      h("span", { class: "l", text: s.lettre }),
      h("div", { class: "grow" },
        h("div", { class: "nm" }, h("span", { text: s.nom }), h("span", { class: "pips", "aria-label": `${s.note} sur 3` }, [0, 1, 2].map((i) => h("i", { class: i < s.note ? "f" : "" })))),
        h("div", { class: "cm", text: s.commentaire }),
      ),
    ));
    const formBar = h("i");
    const form = h("div", { class: "crit" + (replay ? " on" : "") },
      h("span", { class: "l", style: "font-size:9px", text: "FORM" }),
      h("div", { class: "grow" },
        h("div", { class: "nm" }, h("span", { text: "Formulation" }), h("span", { class: "pix", style: "font-size:9px", text: `${a.formulation.note}/6` })),
        h("div", { class: "bar" }, formBar),
        h("div", { class: "cm", style: "margin-top:6px", text: a.formulation.commentaire }),
      ),
    );
    const bonusTotal = a.bonus.micro_oui + a.bonus.adaptation;
    const bonus = h("div", { class: "crit" + (replay ? " on" : "") },
      h("span", { class: "l", style: "font-size:9px", text: "BONUS" }),
      h("div", { class: "grow" },
        h("div", { class: "nm" }, h("span", { text: "Micro oui et adaptation" }), h("span", { class: "pix", style: "font-size:9px", text: `${bonusTotal}/2` })),
        h("div", { class: "cm" }, icon(a.bonus.micro_oui ? "check" : "cross", 10), ` Micro oui   `, icon(a.bonus.adaptation ? "check" : "cross", 10), ` Adaptation`),
        a.bonus.commentaire ? h("div", { class: "cm", text: a.bonus.commentaire }) : null,
      ),
    );
    if (replay) formBar.style.width = (a.formulation.note / 6) * 100 + "%";

    const finish = async (btn) => {
      btn.disabled = true;
      try {
        const data = await api("/api/finish", { caseId: c.id });
        Object.assign(state.progress[c.id], { done: true, exemple: data.exemple, adapter: data.adapter, best: data.best });
        Sfx.win();
        viewFinal(c);
      } catch (ex) { btn.disabled = false; toast(ex.message); }
    };
    const validate = h("button", { class: "btn" + (remaining ? " ghost" : ""), onclick: () => finish(validate) }, remaining ? "VALIDER ET VOIR LE CORRIGÉ" : "VOIR LE CORRIGÉ");
    const retry = remaining ? h("button", { class: "btn coral", onclick: () => { Sfx.select(); viewWrite(c); } }, "RÉESSAYER", hearts(remaining)) : null;

    const sprite = portrait(npcSeed(c), replay ? expr : "neutral", "mid");
    show(
      h("div", { class: "hud" },
        h("button", { class: "iconbtn", "aria-label": "Retour à la carte", onclick: () => viewMap() }, icon("back", 14)),
        h("div", { class: "grow name", text: `CAS ${String(c.id).padStart(2, "0")} · ESSAI ${a.n}/3` }),
        hearts(remaining),
      ),
      h("div", { class: "row", style: "align-items:flex-start" }, sprite, h("div", { class: "grow" }, h("b", { text: npcName(c) }), h("div", { style: "height:8px" }), reaction)),
      h("div", { class: "panel blue scorebox" },
        h("div", { class: "score" }, scoreEl, h("small", { text: "/20" })),
        rank,
        starBox,
      ),
      h("div", { class: "panel" }, h("span", { class: "label", text: `STRUCTURE ${c.structure}` }), crits, form, bonus),
      h("div", { class: "panel mint thin" }, h("span", { class: "label", text: "CE QUI EST RÉUSSI" }), h("p", { text: a.points_forts })),
      h("div", { class: "panel yellow thin" }, h("span", { class: "label yellow" }, icon("chest", 11), remaining ? " INDICE POUR LE PROCHAIN ESSAI" : " À RETENIR"), h("p", { text: a.indice })),
      retry,
      validate,
      remaining ? h("p", { class: "small muted center", text: "Ta meilleure note sur ce cas est conservée." }) : null,
    );

    if (replay) { reaction.textContent = a.reaction; return; }

    // Animation : les critères s'allument un par un, puis la note monte.
    const timers = [];
    cleanup = () => timers.forEach(clearTimeout);
    const all = [...crits, form, bonus];
    all.forEach((el, i) => timers.push(setTimeout(() => {
      el.classList.add("on");
      Sfx.pip(i);
      if (el === form) formBar.style.width = (a.formulation.note / 6) * 100 + "%";
    }, 500 + i * 380)));
    timers.push(setTimeout(() => {
      let n = 0;
      const up = setInterval(() => {
        n = Math.min(a.score, n + 1);
        scoreEl.textContent = n;
        Sfx.tick();
        if (n >= a.score) {
          clearInterval(up);
          rank.textContent = rankFor(a.score);
          starBox.replaceChildren(stars(starsFor(a.score), 20));
          sprite.replaceWith(portrait(npcSeed(c), expr, "mid" + (expr === "grumpy" ? " shake" : "")));
          a.score >= 14 ? Sfx.good() : a.score >= 8 ? Sfx.ok() : Sfx.bad();
          typewriter(reaction, a.reaction);
        }
      }, 60);
      timers.push(up);
    }, 500 + all.length * 380 + 200));
  }

  // ---------- Corrigé ----------
  function viewFinal(c) {
    const p = progressOf(c);
    const bestAttempt = p.attempts.reduce((a, b) => (b.score > a.score ? b : a), p.attempts[0]);
    const names = Object.fromEntries(state.structures[c.structure].map((s) => [s.lettre, s.nom]));
    show(
      h("div", { class: "hud" },
        h("button", { class: "iconbtn", "aria-label": "Retour à la carte", onclick: () => viewMap() }, icon("back", 14)),
        h("div", { class: "grow name", text: `CAS ${String(c.id).padStart(2, "0")} · TERMINÉ` }),
        muteBtn(),
      ),
      h("div", { class: "panel blue scorebox" },
        h("h2", { style: "color:var(--mint)", text: "NIVEAU TERMINÉ" }),
        h("div", { class: "score", style: "margin-top:10px" }, String(p.best), h("small", { text: "/20" })),
        h("div", { class: "rank", text: rankFor(p.best) }),
        h("div", { style: "margin-top:8px" }, stars(starsFor(p.best), 20)),
        h("p", { class: "small muted", style: "margin-top:8px", text: `Meilleure note en ${p.attempts.length} essai${p.attempts.length > 1 ? "s" : ""}.` }),
      ),
      h("div", { class: "panel mint" },
        h("span", { class: "label", text: `UN EXEMPLE DE BON FEEDBACK · ${c.structure}` }),
        h("p", { class: "small muted", style: "margin-bottom:6px", text: `Ce que tu pourrais dire à ${npcName(c) === c.receiver.name ? c.receiver.name : npcName(c).toLowerCase()}. Ce n'est pas la seule bonne réponse.` }),
        p.exemple.map(([k, t]) => h("div", { class: "seg" + (k === "M" ? " m" : "") },
          h("span", { class: "l", text: k === "M" ? "OUI" : k }),
          h("div", { class: "grow" }, h("span", { class: "k", text: STEP_NAMES[k] || names[k] }), h("span", { class: "t", text: t })),
        )),
      ),
      c.driver && p.adapter ? h("div", { class: "panel yellow thin" }, h("span", { class: "label yellow", text: `ADAPTER AU DRIVER · ${c.driver.toUpperCase()}` }), h("p", { text: p.adapter })) : null,
      h("details", {},
        h("summary", { text: `TON MEILLEUR ESSAI · ${bestAttempt.score}/20` }),
        h("div", { class: "inner" }, h("p", { class: "mine", text: bestAttempt.text })),
      ),
      h("button", { class: "btn", onclick: () => { Sfx.select(); viewMap(); } }, "RETOUR À LA CARTE"),
    );
  }

  // ---------- Démarrage ----------
  async function boot() {
    const urlCode = (new URLSearchParams(location.search).get("s") || "").toUpperCase().slice(0, 5);
    if (token) {
      try {
        state = await api("/api/state");
        if (!urlCode || urlCode === state.session.code) return viewMap();
      } catch (ex) {
        // Coupure réseau : on garde la progression et on réessaie, au lieu de déconnecter le joueur.
        if (ex.status !== 401) { toast("Connexion perdue, nouvel essai…"); return setTimeout(boot, 3000); }
      }
      // Nouveau code de session dans le lien, ou session fermée : on repart de l'écran titre.
      token = null;
      save("fq-token", null);
    }
    let sessionName = null;
    if (urlCode) {
      try { sessionName = (await api("/api/session/" + urlCode)).name; } catch {}
    }
    viewTitle(urlCode, sessionName);
  }
  boot();
})();
