(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const token = new URLSearchParams(location.search).get("t");
  const PREFS = "app:v1:prefs";
  const API = ((window.APP_CONFIG && window.APP_CONFIG.API_BASE) || "").replace(/\/+$/, "");
  // デモ版: サーバを呼ばず demo.js のモックで動く(トークン不要)
  const DEMO = !!(window.APP_CONFIG && window.APP_CONFIG.DEMO_MODE && window.DEMO);
  const TYPES_SHOWN = 6;
  const st = { allTypes: false, catalog: null, remaining: { scripts: 0, videos: 0 }, genre: null, type: null, position: null, count: 1, busy: false, scripts: [], sitekey: null };

  const MSG = {
    limit_scripts: "台本の上限に達しました。ご利用ありがとうございました。",
    limit_videos: "動画編集の上限に達しました。",
    budget_daily: "今日はたくさん使われたため、いったん受付を止めています。明日またお試しください。",
    budget_total: "受付を終了しました。ご利用ありがとうございました。",
    busy: "いま作っています。終わるまでお待ちください。",
    gen_failed: "うまく作れませんでした。回数は減っていません。もう一度おしてください。",
    bad_turnstile: "もう一度おしてください。",
    net: "通信がうまくいきませんでした。電波のよい所でもう一度おしてください。",
  };

  const CLOSED = {
    expired: ["このリンクの期限が切れました", "ご参加ありがとうございました。"],
    killed: ["受付を終了しました", "ご参加ありがとうございました。"],
  };
  function showClosed(reason) {
    const c = CLOSED[reason];
    if (c) { $("closedTitle").textContent = c[0]; $("closedMsg").textContent = c[1]; }
    $("app").hidden = true; $("closed").hidden = false; document.title = "終了しました";
  }
  // 上限到達: 入力部分と生成ボタンを隠し、平易なメッセージだけ出す(できた台本のコピーは残す)
  function showLimit(msg) {
    $("limitMsg").textContent = msg; $("limit").hidden = false; $("app").classList.add("limited");
    $("limit").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function loadPrefs() { try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch { return {}; } }
  function savePrefs() {
    try { localStorage.setItem(PREFS, JSON.stringify({ genre: st.genre, type: st.type, position: st.position, count: st.count, theme: $("theme").value, target: $("target").value })); } catch {}
  }
  const genreOf = (id) => st.catalog.genres.find((g) => g.id === id);
  const typeOf = (id) => st.catalog.types.find((t) => t.id === id);

  function chip(label, sub, checked, disabled, tag, onTap) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "chip"; b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(!!checked));
    if (disabled) b.setAttribute("aria-disabled", "true");
    b.innerHTML = "";
    const s = document.createElement("span"); s.textContent = label; b.appendChild(s);
    if (sub) { const m = document.createElement("small"); m.textContent = sub; b.appendChild(m); }
    if (tag) { const t = document.createElement("span"); t.className = "tag"; t.textContent = tag; b.appendChild(t); }
    b.addEventListener("click", () => { if (!disabled && !st.busy) onTap(); });
    return b;
  }
  function segBtn(label, checked, disabled, onTap) {
    const b = document.createElement("button");
    b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(!!checked));
    const m = label.match(/^(.+?)(\(.+\))$/); // 「1週間分(3本)」→ 2行(かっこ側を小さく)
    if (m) { b.append(m[1]); const sm = document.createElement("small"); sm.textContent = m[2]; b.appendChild(sm); } else b.textContent = label;
    if (disabled) b.setAttribute("aria-disabled", "true");
    b.addEventListener("click", () => { if (!disabled && !st.busy) onTap(); });
    return b;
  }

  function render() {
    const c = st.catalog;
    if (st.count > st.remaining.scripts) st.count = [5, 3, 1].find((n) => n <= st.remaining.scripts) || 1;
    $("remain").textContent = `のこり ${st.remaining.scripts}本`;
    // ① ジャンル
    const gbox = $("genres"); gbox.innerHTML = "";
    c.genres.forEach((g) => gbox.appendChild(chip(g.label, null, st.genre === g.id, !g.enabled, g.badge, () => {
      if (st.genre !== g.id) st.allTypes = false;
      st.genre = g.id;
      const gg = genreOf(g.id);
      if (!gg.types.includes(st.type)) st.type = null;
      st.position = gg.positions && gg.positions.length ? (gg.positions.some((p) => p.id === st.position) ? st.position : gg.positions[0].id) : null;
      const first = !st.type; render(); savePrefs();
      if (first) reveal("s2");
    })));
    // ② 型
    const g = st.genre ? genreOf(st.genre) : null;
    const tbox = $("types"); tbox.innerHTML = "";
    $("typeHint").hidden = !!g;
    if (g) {
      const sel = g.types.indexOf(st.type);
      const showAll = st.allTypes || g.types.length <= TYPES_SHOWN + 1 || sel >= TYPES_SHOWN;
      (showAll ? g.types : g.types.slice(0, TYPES_SHOWN)).forEach((id) => {
        const t = typeOf(id);
        const needBatch = t.batch_only && st.remaining.scripts < 3;
        tbox.appendChild(chip(t.label, t.desc + (needBatch ? "(のこり3本以上で使えます)" : ""), st.type === id, needBatch, null, () => {
          st.type = id;
          if (t.batch_only && st.count === 1) st.count = Math.min(3, st.remaining.scripts) >= 3 ? 3 : 1;
          render(); savePrefs();
          if (!$("theme").value.trim()) reveal(g.positions && g.positions.length ? "posWrap" : "s3");
        }));
      });
    }
    const more = $("moreTypes");
    more.hidden = !g || st.allTypes || g.types.length <= TYPES_SHOWN + 1 || g.types.indexOf(st.type) >= TYPES_SHOWN;
    if (!more.hidden) more.textContent = `ほかの型も見る(あと${g.types.length - TYPES_SHOWN}種類)`;
    const pw = $("posWrap"), pbox = $("pos"); pbox.innerHTML = "";
    pw.hidden = !(g && g.positions && g.positions.length);
    if (!pw.hidden) g.positions.forEach((p) => pbox.appendChild(segBtn(p.label, st.position === p.id, false, () => { st.position = p.id; render(); savePrefs(); })));
    // 入力のプレースホルダー
    if (g && g.placeholders) { $("theme").placeholder = g.placeholders.theme; $("target").placeholder = g.placeholders.target; }
    else { $("theme").placeholder = "例: インスタ初心者向けの投稿づくり講座"; $("target").placeholder = "例: 毎日投稿してるのに伸びない30代の会社員"; }
    // 本数
    const cbox = $("counts"); cbox.innerHTML = "";
    const isBatchOnly = st.type && typeOf(st.type).batch_only;
    c.counts.forEach((o) => {
      const dis = o.n > st.remaining.scripts || (isBatchOnly && o.n === 1);
      cbox.appendChild(segBtn(o.label, st.count === o.n, dis, () => { st.count = o.n; render(); savePrefs(); }));
    });
    updateBar();
  }

  function need() {
    if (st.remaining.scripts <= 0) return "のこりの本数がありません";
    if (!st.genre) return "ジャンルを選んでください";
    if (!st.type) return "台本の型を選んでください";
    if (!$("theme").value.trim()) return "テーマを入力してください";
    if (!$("target").value.trim()) return "届けたい相手を入力してください";
    if (st.count > st.remaining.scripts) return "本数を減らしてください";
    return "";
  }
  function updateBar() {
    const n = st.scripts.length ? "" : need();
    $("need").textContent = st.busy ? WAIT : n;
    $("go").disabled = st.busy || !!n;
    if (!st.busy) $("go").textContent = "台本をつくる";
  }

  let toastTimer;
  function toast(t) { const e = $("toast"); e.textContent = t; e.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove("show"), 1500); }
  async function copy(text, btn) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch {} ta.remove();
    }
    toast("コピーしました");
    if (btn) {
      const label = btn.dataset.label || (btn.dataset.label = btn.textContent);
      btn.textContent = "コピーしました"; btn.classList.add("done");
      clearTimeout(btn._t); btn._t = setTimeout(() => { btn.textContent = label; btn.classList.remove("done"); }, 1800);
    }
  }
  // 選んだ次の手順を画面に入れる(すでに見えていれば動かさない)
  function reveal(id) {
    const e = $(id); if (!e || e.hidden) return;
    const r = e.getBoundingClientRect(), barTop = $("bar").getBoundingClientRect().top;
    if (r.top >= 0 && r.top < barTop - 160) return;
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    e.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  }
  function notice(t) { const m = $("msg"); m.textContent = t || ""; m.hidden = !t; if (t) m.scrollIntoView({ behavior: "smooth", block: "center" }); }

  function renderResults() {
    const box = $("cards"); box.innerHTML = "";
    st.scripts.forEach((s, i) => {
      const card = document.createElement("article"); card.className = "card";
      const head = document.createElement("div"); head.className = "card-head";
      const lab = document.createElement("strong"); lab.textContent = s.label || "台本";
      const b1 = document.createElement("button"); b1.type = "button"; b1.className = "cp"; b1.textContent = "コピー"; b1.addEventListener("click", () => copy(s.body, b1));
      head.append(lab, b1);
      const pre = document.createElement("pre"); pre.textContent = s.body;
      const b2 = document.createElement("button"); b2.type = "button"; b2.className = "cp full"; b2.textContent = st.scripts.length > 1 ? `${i + 1}本目をコピー` : "コピー"; b2.addEventListener("click", () => copy(s.body, b2));
      const b3 = document.createElement("button"); b3.type = "button"; b3.className = "cp full vmake"; b3.textContent = "この台本で動画をつくる"; b3.addEventListener("click", () => window.VIDEO.open(s.body));
      card.append(head, pre, b2, b3); box.appendChild(card);
    });
    const has = st.scripts.length > 0;
    $("results").hidden = !has;
    $("copyAll").hidden = !has; $("again").hidden = !has; $("go").hidden = has;
    if (has) $("results").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const WAIT = "1本30秒〜1分ほど。このままお待ちください";
  const PHASES = ["内容を考えています…", "台本を書いています…", "仕上げています…"];
  async function generate() {
    if (st.busy || need()) return;
    ["eTheme", "eTarget"].forEach((i) => ($(i).hidden = true));
    notice("");
    st.busy = true; $("progress").hidden = false; $("go").disabled = true;
    let p = 0; $("go").textContent = PHASES[0]; updateBarBusy();
    const timer = setInterval(() => { p = Math.min(p + 1, 2); $("go").textContent = PHASES[p]; }, 12000);
    try {
      const body = { t: token, genre: st.genre, type: st.type, position: st.position, count: st.count, inputs: { theme: $("theme").value, target: $("target").value, extra: $("extra").value } };
      if (st.sitekey && window.turnstile) body.turnstile = await turnstileToken();
      const j = DEMO ? await window.DEMO.generate(body)
        : await fetch(API + "/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => null);
      if (!j) throw new Error("net");
      if (j.ok) {
        st.scripts = j.scripts; st.remaining = j.remaining; savePrefs(); renderResults();
        if (st.remaining.scripts <= 0) showLimit(MSG.limit_scripts);
      } else if (j.code === "closed") showClosed(j.reason);
      else if (j.code === "bad_input") {
        if (j.field === "theme") $("eTheme").hidden = false; else if (j.field === "target") $("eTarget").hidden = false;
        else notice("入力を確かめてください。");
      } else {
        if (j.remaining) st.remaining = j.remaining;
        if (["limit_scripts", "budget_total", "budget_daily"].includes(j.code)) showLimit(MSG[j.code]);
        else notice(MSG[j.code] || MSG.gen_failed);
      }
    } catch { notice(MSG.net); }
    finally { clearInterval(timer); st.busy = false; $("progress").hidden = true; render(); }
  }
  function updateBarBusy() { $("need").textContent = WAIT; }

  function turnstileToken() {
    return new Promise((res) => {
      const d = document.createElement("div"); document.body.appendChild(d);
      window.turnstile.render(d, { sitekey: st.sitekey, callback: (t) => { d.remove(); res(t); } });
    });
  }

  async function init() {
    if (!token && !DEMO) return showClosed();
    let j;
    if (DEMO) j = await window.DEMO.session();
    else {
      try { const r = await fetch(API + "/api/session?t=" + encodeURIComponent(token), { cache: "no-store" }); j = await r.json(); }
      catch { return showClosed(); }
    }
    if (!j || !j.ok) return showClosed(j && j.reason);
    st.catalog = j.catalog; st.remaining = j.remaining; st.sitekey = j.turnstile_sitekey || null;
    if (st.sitekey) { const s = document.createElement("script"); s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js"; s.async = true; document.head.appendChild(s); }
    const pr = loadPrefs(), g = pr.genre && genreOf(pr.genre);
    if (g && g.enabled) {
      st.genre = g.id;
      if (pr.type && g.types.includes(pr.type)) st.type = pr.type;
      st.position = g.positions && g.positions.length ? (g.positions.some((p) => p.id === pr.position) ? pr.position : g.positions[0].id) : null;
    }
    if ([1, 3, 5].includes(pr.count) && pr.count <= st.remaining.scripts) st.count = pr.count;
    else st.count = 1;
    $("theme").value = pr.theme || ""; $("target").value = pr.target || "";
    $("app").hidden = false;
    if (DEMO) {
      $("demoTag").hidden = false; $("demoReset").hidden = false;
      $("demoReset").addEventListener("click", () => { window.DEMO.reset(); location.reload(); });
    }
    // 動画の書き出し回数: デモは端末内(localStorage)、本番はサーバの動画枠で数える
    window.VIDEO.init({
      remaining: () => st.remaining.videos || 0,
      consume: async () => {
        const j = DEMO ? await window.DEMO.video()
          : await fetch(API + "/api/video", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: token }) }).then((r) => r.json()).catch(() => null);
        if (!j) return { ok: false, code: "net" };
        if (j.remaining) st.remaining = j.remaining;
        if (!j.ok && j.code === "closed") showClosed(j.reason);
        return j;
      },
    });
    render();
    if (st.remaining.scripts <= 0) showLimit(MSG.limit_scripts);
    ["theme", "target"].forEach((i) => $(i).addEventListener("input", () => { updateBar(); savePrefs(); }));
    $("go").addEventListener("click", generate);
    $("moreTypes").addEventListener("click", () => { st.allTypes = true; render(); const c = $("types").children[TYPES_SHOWN]; if (c) c.focus({ preventScroll: true }); });
    $("copyAll").addEventListener("click", () => copy(st.scripts.map((s) => s.body).join("\n\n\n"), $("copyAll")));
    $("again").addEventListener("click", () => { st.scripts = []; $("video").hidden = true; $("results").hidden = true; $("copyAll").hidden = true; $("again").hidden = true; $("go").hidden = false; render(); window.scrollTo({ top: 0, behavior: "smooth" }); });
  }
  init();
})();
