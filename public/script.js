// =====================================================
//  ilkim@cv — terminal tarzı CV + Gemini asistanı
// =====================================================
const $ = (s) => document.querySelector(s);
const screen = $("#screen");
const out = $("#output");
const form = $("#prompt-form");
const input = $("#cmd");
const PS1 = $(".ps1").outerHTML.replace('for="cmd" ', "").replace("<label", "<span").replace("</label>", "</span>");
// Arka plandaki parıltılar
(() => {
  const sky = document.getElementById("sky");
  const glyphs = ["✦", "⋆", "˖", "✮", "❀", "⊹", "✧", "★", "✩", "｡", "°", "☀︎", "𖦹", "⋆"];
  for (let i = 0; i < 48; i++) {
    const s = document.createElement("span");
    s.textContent = glyphs[i % glyphs.length];
    s.style.left = Math.random() * 100 + "vw";
    s.style.top = Math.random() * 100 + "vh";
    s.style.fontSize = 8 + Math.random() * 14 + "px";
    s.style.animationDelay = -Math.random() * 5 + "s";
    s.style.animationDuration = 3 + Math.random() * 4 + "s";
    sky.appendChild(s);
  }
})();
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isTouch = window.matchMedia("(pointer: coarse)").matches;

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const link = (cmd, label = cmd) => `<button class="cmd-link" data-cmd="${esc(cmd)}">${esc(label)}</button>`;

let CV = null;
let busy = false;
let skip = false; // açılış animasyonunu hızlandırmak için
const cmdHistory = [];
let histIdx = 0;
const chat = []; // yapay zekâ sohbet geçmişi

// ---------- Ekrana yazma ----------
function scrollDown() {
  screen.scrollTop = screen.scrollHeight;
}
function print(html, cls = "") {
  const div = document.createElement("div");
  div.className = "row " + cls;
  div.innerHTML = html;
  out.appendChild(div);
  scrollDown();
  return div;
}
async function typeInto(el, text, speed = 38) {
  if (skip || reduceMotion) {
    el.textContent = text;
    return;
  }
  for (const ch of text) {
    if (skip) { el.textContent = text; return; }
    el.textContent += ch;
    scrollDown();
    await sleep(speed + Math.random() * 30);
  }
}
async function echoCommand(text, animate) {
  const row = print(`${PS1} <span class="typed"></span>`, "cmdline");
  const span = row.querySelector(".typed");
  if (animate) await typeInto(span, text);
  else span.textContent = text;
}

// ---------- Komut çıktıları ----------
const BANNER = String.raw`
██╗██╗     ██╗  ██╗██╗███╗   ███╗
██║██║     ██║ ██╔╝██║████╗ ████║
██║██║     █████╔╝ ██║██╔████╔██║
██║██║     ██╔═██╗ ██║██║╚██╔╝██║
██║███████╗██║  ██╗██║██║ ╚═╝ ██║
╚═╝╚══════╝╚═╝  ╚═╝╚═╝╚═╝     ╚═╝`.slice(1);

const C = {
  whoami: () =>
    `<span class="b">${esc(CV.name)}</span> <span class="dim">—</span> <span class="g">${esc(CV.title)}</span>\n` +
    `<span class="dim">☀︎ ${esc(CV.location)} · open to internships / junior roles ⋆⁺₊⋆</span>`,

  about: () => `<div class="box">${esc(CV.about)}</div>`,

  projects: () =>
    `<span class="dim">✮ total ${CV.projects.length} projects ✮</span>\n` +
    CV.projects
      .map(
        (p, i) =>
          `<div class="box"><span class="head"><span class="a">✦ ${i + 1}.</span> ${esc(p.name)}</span>\n` +
          `${esc(p.description)}\n` +
          p.tags.map((t) => `<span class="tag">${esc(t.replace(/\s+/g, "-"))}</span>`).join("  ") +
          (p.link ? `\n<a href="${esc(p.link)}" target="_blank" rel="noopener">→ ${esc(p.link)}</a>` : "") +
          `</div>`
      )
      .join(""),

  skills: () =>
    `<div class="kv">` +
    CV.skills
      .map((g) => `<span class="k">${esc(g.group)}</span><span>${g.items.map(esc).join(' <span class="dim">·</span> ')}</span>`)
      .join("") +
    `</div>`,

  education: () =>
    CV.education
      .map(
        (e) =>
          `<div class="box"><span class="head">${esc(e.school)}</span>\n${esc(e.degree)}\n<span class="g">${esc(e.detail)}</span></div>`
      )
      .join(""),

  languages: () =>
    `<div class="kv">` +
    CV.languages.map((l) => `<span class="k">${esc(l.name)}</span><span>${esc(l.level)}</span>`).join("") +
    `</div>`,

  experience: () => `<span class="dim">#</span> ${esc(CV.experience)}`,

  interests: () =>
    CV.interests
      .map((t) =>
        typeof t === "string"
          ? `<span class="a">✦</span> ${esc(t)}`
          : `<span class="a">✦</span> <span class="b">${esc(t.name)}</span>\n  <span class="dim">${esc(t.note)}</span>`
      )
      .join("\n"),

  contact: () =>
    `<div class="kv">` +
    `<span class="k">email</span><a href="mailto:${esc(CV.email)}">${esc(CV.email)}</a>` +
    (CV.github ? `<span class="k">github</span><a href="${esc(CV.github)}" target="_blank" rel="noopener">${esc(CV.github.replace("https://", ""))}</a>` : "") +
    (CV.linkedin ? `<span class="k">linkedin</span><a href="${esc(CV.linkedin)}" target="_blank" rel="noopener">${esc(CV.linkedin.replace("https://", ""))}</a>` : "") +
    `</div>`,

  help: () =>
    `<span class="b">Available commands</span>\n` +
    [
      ["whoami", "who am I"],
      ["about", "short intro"],
      ["projects", "things I've built"],
      ["skills", "technical skills"],
      ["education", "university & GPA"],
      ["languages", "spoken languages"],
      ["experience", "work experience"],
      ["interests", "what I'm curious about"],
      ["contact", "get in touch"],
      ["ls", "list files"],
      ["clear", "clear the screen"],
    ]
      .map(([c, d]) => `  <span class="a">❀</span> ${link(c)}${" ".repeat(12 - c.length)}<span class="dim">${d}</span>`)
      .join("\n") +
    `\n\n<span class="pk">✦</span> Anything that isn't a command goes to my AI assistant <span class="pk">( ꩜ ᯅ ꩜;)</span>\n` +
    `  <span class="dim">e.g.</span> ${link("Is İlkim a good fit for an internship?")}  ${link("What has İlkim built with Python?")}\n` +
    `<span class="dim">tip: ↑/↓ history, Tab to autocomplete</span>`,

  ls: () =>
    [
      ["about.txt", "about", "c"],
      ["projects/", "projects", "a"],
      ["skills.md", "skills", "c"],
      ["education.md", "education", "c"],
      ["languages.md", "languages", "c"],
      ["interests.txt", "interests", "c"],
      ["contact.vcf", "contact", "c"],
    ]
      .map(([f, c, col]) => `<button class="cmd-link ${col}" data-cmd="${c}">${f}</button>`)
      .join("   "),

  neofetch: () =>
    `<div class="kv">` +
    [
      ["user", "ilkim@cv"],
      ["os", "Boğaziçi MIS · 2029"],
      ["shell", "HTML / CSS / JS / TS"],
      ["kernel", "Python + NumPy/SciPy"],
      ["gpu", "Blender · Procreate"],
      ["locale", "tr (native) · en (C1) · ru (A2)"],
      ["uptime", "still learning"],
    ]
      .map(([k, v]) => `<span class="k">${k}</span><span>${esc(v)}</span>`)
      .join("") +
    `</div>`,

  pwd: () => "/home/ilkim",
  date: () => new Date().toLocaleString("en-GB"),
  sudo: () => `<span class="r">ilkim is not in the sudoers file.</span> <span class="dim">This incident will be reported. 😉</span>`,
  exit: () => `<span class="dim">There's no exiting this terminal. But you can reach me via </span>${link("contact")}<span class="dim">.</span>`,
  history: () => cmdHistory.map((c, i) => `<span class="dim">${String(i + 1).padStart(4)}</span>  ${esc(c)}`).join("\n") || "<span class='dim'>(empty)</span>",
};

// Her bölümün üstünde duran süs satırı
const DECO = {
  whoami: "✮ ⋆ ˚｡𖦹 ⋆｡°✩",
  about: "°❀⋆.ೃ࿔*:･",
  projects: "•𓂃˖˳·˖ ִֶָ ⋆★⋆ ִֶָ˖·˳˖𓂃•",
  skills: "⋆⁺₊⋆ ☀︎ ⋆⁺₊⋆",
  education: "✮ ⋆ ˚｡𖦹 ⋆｡°✩",
  languages: "°❀⋆.ೃ࿔*:･",
  experience: "⋆⁺₊⋆ ☀︎ ⋆⁺₊⋆",
  interests: ".𖥔 ݁ ˖.⋆𝜗𝜚.✦ ݁˖˙⋆✮₊˚⊹⋆",
  contact: "•𓂃˖˳·˖ ִֶָ ⋆★⋆ ִֶָ˖·˳˖𓂃•",
  help: "°❀⋆.ೃ࿔*:･",
  neofetch: "✮ ⋆ ˚｡𖦹 ⋆｡°✩",
};
const deco = (key) => (DECO[key] ? `<span class="sparkle-line small-deco">${DECO[key]}</span>\n` : "");

// Aliases (English / Turkish / unix-style)
const ALIASES = {
  "?": "help", man: "help", commands: "help", yardim: "help", komutlar: "help",
  "cat about.txt": "about", hakkimda: "about",
  "ls projects": "projects", "ls projects/": "projects", "cd projects": "projects", projeler: "projects",
  "cat skills.md": "skills", beceriler: "skills",
  "cat education.md": "education", egitim: "education",
  "cat languages.md": "languages", diller: "languages",
  deneyim: "experience",
  "cat interests.txt": "interests", ilgi: "interests", hobbies: "interests",
  "cat contact.vcf": "contact", iletisim: "contact", email: "contact",
  "ls -la": "ls", "ls -l": "ls", ll: "ls", dir: "ls",
  cls: "clear", temizle: "clear",
  logout: "exit", quit: "exit",
};

function normalize(s) {
  return s
    .trim()
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i").replace(/ğ/g, "g").replace(/ş/g, "s")
    .replace(/ç/g, "c").replace(/ö/g, "o").replace(/ü/g, "u")
    .replace(/^\.\//, "")
    .replace(/\s+/g, " ");
}
function resolve(raw) {
  const n = normalize(raw);
  if (n.startsWith("sudo")) return "sudo";
  if (n.startsWith("rm -rf")) return "rmrf";
  if (n.startsWith("echo ")) return "echo";
  const key = ALIASES[n] || n;
  return C[key] || key === "clear" ? key : null;
}

// ---------- Yapay zekâ ----------
function formatAI(text) {
  const lines = esc(text).replace(/\*\*(.+?)\*\*/g, '<span class="b">$1</span>').split("\n");
  let html = "", inList = false;
  for (const line of lines) {
    const m = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
    if (m) {
      if (!inList) { html += "<ul>"; inList = true; }
      html += `<li>${m[1]}</li>`;
    } else {
      if (inList) { html += "</ul>"; inList = false; }
      html += line + "\n";
    }
  }
  if (inList) html += "</ul>";
  return html.replace(/\n+$/, "");
}

async function askAI(question) {
  chat.push({ role: "user", content: question });
  const row = print(`<span class="spinner">✦</span> <span class="who">( ꩜ ᯅ ꩜;)</span> <span class="dim">is thinking…</span>`);
  const frames = ["✦", "✧", "❀", "★", "✩", "⋆", "˖", "✮"];
  let f = 0;
  const spin = setInterval(() => (row.firstChild.textContent = frames[++f % frames.length]), 150);

  try {
    const r = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: chat }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "Something went wrong.");
    clearInterval(spin);
    chat.push({ role: "assistant", content: data.reply });

    row.className = "row ai";
    row.innerHTML = `<span class="who">( ꩜ ᯅ ꩜;) ›</span> <span class="body"></span>`;
    const body = row.querySelector(".body");
    // daktilo efekti, sonra biçimlendirilmiş hali
    if (!reduceMotion) {
      for (let i = 0; i < data.reply.length; i += 3) {
        body.textContent = data.reply.slice(0, i);
        scrollDown();
        await sleep(8);
      }
    }
    body.innerHTML = formatAI(data.reply) + ` <span class="sparkle-line small-deco">⋆｡°✩</span>`;
  } catch (e) {
    clearInterval(spin);
    chat.pop();
    row.innerHTML = `<span class="r">error:</span> ${esc(e.message || "Connection error, please try again.")}`;
  }
  scrollDown();
}

// ---------- Komut çalıştırma ----------
async function run(raw, { animate = false } = {}) {
  raw = raw.trim();
  if (busy) return;
  busy = true;
  form.classList.add("busy");
  input.disabled = true;

  if (raw) {
    cmdHistory.push(raw);
    histIdx = cmdHistory.length;
  }
  await echoCommand(raw, animate);

  if (raw) {
    const key = resolve(raw);
    if (key === "clear") {
      out.innerHTML = "";
    } else if (key === "echo") {
      print(esc(raw.replace(/^\s*echo\s+/i, "")));
    } else if (key === "rmrf") {
      print(`<span class="r">rm: permission denied</span> <span class="dim">— nice try 🙂</span>`);
    } else if (key) {
      print(deco(key) + C[key]());
    } else {
      await askAI(raw);
    }
  }

  busy = false;
  form.classList.remove("busy");
  input.disabled = false;
  if (!isTouch) input.focus();
  scrollDown();
}

// ---------- Olaylar ----------
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const v = input.value;
  input.value = "";
  run(v);
});

input.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp") {
    e.preventDefault();
    if (histIdx > 0) input.value = cmdHistory[--histIdx];
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    histIdx = Math.min(histIdx + 1, cmdHistory.length);
    input.value = cmdHistory[histIdx] || "";
  } else if (e.key === "Tab") {
    e.preventDefault();
    const v = normalize(input.value);
    if (!v) return;
    const names = [...Object.keys(C), "clear"];
    const matches = names.filter((n) => n.startsWith(v));
    if (matches.length === 1) input.value = matches[0];
    else if (matches.length > 1) print(matches.map((m) => link(m)).join("   "), "dim");
  } else if (e.key === "l" && e.ctrlKey) {
    e.preventDefault();
    out.innerHTML = "";
  }
});

// Tıklanabilir komutlar (help, ls çıktısı ve üst menü)
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-cmd]");
  if (btn) {
    e.preventDefault();
    if (booting) { skip = true; return; } // açılışta tıklama: animasyonu hızlandır
    run(btn.dataset.cmd, { animate: true });
    return;
  }
  // Ekrana tıklayınca girişe odaklan (metin seçmiyorsa)
  if (e.target.closest(".screen") && !window.getSelection().toString() && !e.target.closest("a")) {
    input.focus({ preventScroll: true });
  }
});

// Açılış sırasında bir tuşa basmak animasyonu hızlandırır
window.addEventListener("keydown", () => { if (booting) skip = true; });
screen.addEventListener("pointerdown", () => { if (booting) skip = true; });

// Saat
setInterval(() => ($("#clock").textContent = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })), 1000);
$("#clock").textContent = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

// ---------- Açılış ----------
let booting = true;
async function boot() {
  busy = true;
  input.disabled = true;
  CV = await fetch("/api/cv").then((r) => r.json());

  {
    // macOS tarzı tarih: "Thu Nov 26 16:16:00"
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${d.toLocaleDateString("en-US", { weekday: "short" })} ${d.toLocaleDateString("en-US", { month: "short" })} ${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    print(`<span class="faint">Last login: ${stamp} on ttys000</span>`);
  }
  print(`<span class="sparkle-line">•𓂃˖˳·˖ ִֶָ ⋆<span class="n">★</span>⋆ ִֶָ˖·˳˖𓂃•</span>`);
  print(`<span class="sparkle-line">⋆⁺₊⋆ <span class="n">☀︎</span> ⋆⁺₊⋆   <span class="n">°❀</span>⋆.ೃ࿔*:･   ✮ ⋆ ˚｡<span class="n">𖦹</span> ⋆｡°✩</span>`);
  print(`<div class="banner" aria-label="ILKIM">${BANNER}</div>`);
  print(`<span class="sparkle-line">.𖥔 ݁ ˖.⋆<span class="n">𝜗𝜚</span>.✦ ݁˖˙⋆<span class="n">✮</span>₊˚⊹⋆</span>`);
  print(
    `<span class="dim">Welcome to İlkim Dinç's CV terminal.</span> ` +
      `<span class="dim">Press any key to skip the intro.</span>`
  );
  busy = false;

  for (const cmd of ["whoami", "cat about.txt", "ls projects/", "skills", "education", "languages", "interests", "contact"]) {
    await run(cmd, { animate: true });
    if (!skip) await sleep(350);
  }

  print(
    `\n<span class="sparkle-line"><span class="n">°❀</span>⋆.ೃ࿔*:･.  ✮ ⋆ ˚｡<span class="n">𖦹</span> ⋆｡°✩  •𓂃˖˳·˖ ִֶָ ⋆★⋆ ִֶָ˖·˳˖𓂃•</span>\n<span class="pk">❀</span> <span class="b">Ask a question</span> — type anything you'd like to know about İlkim and <span class="pk">( ꩜ ᯅ ꩜;)</span> will answer.\n` +
      `  Type ${link("help")} for a list of commands.`
  );
  booting = false;
  skip = false;
  input.disabled = false;
  form.classList.remove("busy");
  if (!isTouch) input.focus();
  scrollDown();
}

boot().catch(() => print(`<span class="r">Could not load the CV.</span> Try refreshing the page.`));
