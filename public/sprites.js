// Portraits et icônes en pixel art, générés dans le navigateur.
(function () {
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function rng(seed) {
    let a = hash(String(seed)) || 1;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (r, list) => list[Math.floor(r() * list.length)];

  const SKINS = [["#FFD9B8", "#E8B48C"], ["#F2C09A", "#D69C72"], ["#D99A6C", "#B87A4E"], ["#A86B43", "#8A532F"], ["#7A4A2B", "#5E361C"]];
  const HAIRS = ["#2B1B12", "#4A2C17", "#7A4A21", "#C98A2B", "#E8C45A", "#B8B8C4", "#D2553A", "#1B1B2E"];
  const SHIRTS = ["#3BD4AE", "#FF8672", "#ECD925", "#D2EA8E", "#FFBE9F", "#FFFFFF", "#8B9AF5"];
  const OUTLINE = "#0A1250";

  // Coiffures : liste de rectangles [x, y, largeur, hauteur] sur une grille 16 × 16.
  const STYLES = {
    court: [[4, 2, 8, 2], [3, 3, 1, 3], [12, 3, 1, 3], [4, 4, 2, 1], [10, 4, 2, 1]],
    raie: [[4, 2, 8, 2], [3, 3, 1, 2], [12, 3, 1, 4], [4, 4, 5, 1]],
    long: [[4, 2, 8, 2], [3, 3, 1, 9], [12, 3, 1, 9], [2, 5, 1, 6], [13, 5, 1, 6], [4, 4, 2, 1], [10, 4, 2, 1]],
    carre: [[4, 2, 8, 2], [3, 3, 1, 6], [12, 3, 1, 6], [4, 4, 8, 1]],
    boucles: [[3, 1, 10, 2], [2, 2, 1, 4], [13, 2, 1, 4], [3, 3, 2, 2], [11, 3, 2, 2], [5, 1, 1, 1], [9, 0, 2, 1]],
    chignon: [[6, 0, 4, 2], [4, 2, 8, 2], [3, 3, 1, 3], [12, 3, 1, 3]],
    degarni: [[3, 4, 1, 3], [12, 4, 1, 3], [4, 3, 1, 1], [11, 3, 1, 1]],
    brosse: [[4, 1, 8, 3], [3, 3, 1, 2], [12, 3, 1, 2]],
  };
  const STYLE_NAMES = Object.keys(STYLES);

  function draw(canvas, seed, expr) {
    const r = rng(seed);
    const [skin, shade] = pick(r, SKINS);
    const hair = pick(r, HAIRS);
    const shirt = pick(r, SHIRTS);
    const style = STYLES[pick(r, STYLE_NAMES)];
    const glasses = r() < 0.28;
    const beard = r() < 0.22;
    const collar = r() < 0.5;

    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, 16, 16);
    const px = (c, x, y, w = 1, h = 1) => {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, w, h);
    };

    // Buste
    px(shirt, 2, 13, 12, 3);
    px(shirt, 3, 12, 10, 1);
    px(OUTLINE, 1, 13, 1, 3);
    px(OUTLINE, 14, 13, 1, 3);
    px(skin, 6, 12, 4, 1);
    px(shade, 6, 12, 4, 1);
    if (collar) {
      px("#FFFFFF", 5, 13, 2, 1);
      px("#FFFFFF", 9, 13, 2, 1);
    }
    px(skin, 7, 13, 2, 1);

    // Visage
    px(skin, 4, 3, 8, 9);
    px(skin, 3, 6, 1, 3);
    px(skin, 12, 6, 1, 3);
    px(shade, 4, 11, 8, 1);
    px(shade, 11, 4, 1, 7);

    // Cheveux
    for (const [x, y, w, h] of style) px(hair, x, y, w, h);

    // Yeux
    if (expr === "happy") {
      px(OUTLINE, 5, 7, 2, 1);
      px(OUTLINE, 9, 7, 2, 1);
    } else {
      px("#FFFFFF", 5, 7, 2, 1);
      px("#FFFFFF", 9, 7, 2, 1);
      px(OUTLINE, expr === "grumpy" ? 6 : 6, 7, 1, 1);
      px(OUTLINE, expr === "grumpy" ? 9 : 10, 7, 1, 1);
    }
    if (expr === "grumpy") {
      px(OUTLINE, 5, 5, 2, 1);
      px(OUTLINE, 6, 6, 1, 1);
      px(OUTLINE, 9, 5, 2, 1);
      px(OUTLINE, 9, 6, 1, 1);
    }
    if (glasses) {
      px(OUTLINE, 4, 6, 4, 1);
      px(OUTLINE, 8, 6, 4, 1);
      px(OUTLINE, 4, 8, 4, 1);
      px(OUTLINE, 8, 8, 4, 1);
      px(OUTLINE, 4, 7, 1, 1);
      px(OUTLINE, 7, 7, 2, 1);
      px(OUTLINE, 11, 7, 1, 1);
    }

    // Barbe
    if (beard) {
      px(hair, 4, 9, 1, 3);
      px(hair, 11, 9, 1, 3);
      px(hair, 5, 11, 6, 1);
      px(hair, 5, 10, 1, 1);
      px(hair, 10, 10, 1, 1);
    }

    // Bouche
    const mouth = "#8A2B2B";
    if (expr === "happy") {
      px(mouth, 6, 9, 1, 1);
      px(mouth, 9, 9, 1, 1);
      px(mouth, 7, 10, 2, 1);
    } else if (expr === "grumpy") {
      px(mouth, 7, 9, 2, 1);
      px(mouth, 6, 10, 1, 1);
      px(mouth, 9, 10, 1, 1);
    } else if (expr === "talk") {
      px(mouth, 7, 9, 2, 2);
    } else {
      px(mouth, 7, 10, 2, 1);
    }
  }

  function portrait(seed, expr, className) {
    const c = document.createElement("canvas");
    c.className = "sprite " + (className || "");
    c.setAttribute("aria-hidden", "true");
    draw(c, seed, expr || "neutral");
    return c;
  }

  // Icônes : chaque ligne est une rangée de pixels, « # » = pixel plein.
  const ICONS = {
    heart: [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."],
    star: ["...#...", "...#...", "#######", ".#####.", ".##.##.", "##...##"],
    lock: [".###.", "#...#", "#####", "##.##", "##.##", "#####"],
    chest: ["#######", "#.....#", "###.###", "#..#..#", "#.....#", "#######"],
    check: ["......#", ".....##", "#...##.", "##.##..", ".###...", "..#...."],
    cross: ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
    play: ["#....", "###..", "#####", "###..", "#...."],
    sound: ["..#..#.", ".##...#", "###.#.#", "###.#.#", ".##...#", "..#..#."],
    mute: ["..#....", ".##.#.#", "###..#.", "###..#.", ".##.#.#", "..#...."],
    mic: [".###.", ".###.", ".###.", "#.#.#", ".###.", "..#.."],
    back: ["..#..", ".##..", "#####", ".##..", "..#.."],
  };

  function icon(name, size, color) {
    const rows = ICONS[name];
    const w = rows[0].length;
    const hgt = rows.length;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${w} ${hgt}`);
    svg.setAttribute("width", (size || 14) * (w / hgt));
    svg.setAttribute("height", size || 14);
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("icon", "icon-" + name);
    rows.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        if (ch !== "#") return;
        const rect = document.createElementNS(ns, "rect");
        rect.setAttribute("x", x);
        rect.setAttribute("y", y);
        rect.setAttribute("width", 1);
        rect.setAttribute("height", 1);
        rect.setAttribute("fill", color || "currentColor");
        svg.appendChild(rect);
      });
    });
    return svg;
  }

  window.Sprites = { draw, portrait, icon };
})();

// La police pixel n'a pas de capitales accentuées : on retire les accents des textes affichés avec elle.
window.depix = function (root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    if (!/[À-ſ]/.test(n.nodeValue) || !n.parentElement) continue;
    if (!getComputedStyle(n.parentElement).fontFamily.includes("Press Start")) continue;
    n.nodeValue = n.nodeValue.normalize("NFD").replace(/[̀-ͯ]/g, "");
  }
};
new MutationObserver((list) => {
  for (const m of list) {
    const t = m.type === "characterData" ? m.target.parentElement : m.target;
    if (t && t.isConnected) window.depix(t);
  }
}).observe(document.documentElement, { childList: true, characterData: true, subtree: true });
