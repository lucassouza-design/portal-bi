// ── Tabelas do portal: ordenar (clique no cabeçalho), buscar e filtrar por coluna ──
// Melhora automaticamente toda <table class="admin-table"> que aparece na tela. Para excluir uma tabela: data-ts="off".
// Se a tabela já tem busca própria na tela (input[type=search] no mesmo cartão), só adiciona ordenação e filtros.
(function () {
  const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const txt = td => (td ? td.textContent : "").replace(/\s+/g, " ").trim();
  const MESES = {};
  function valor(t) {
    const s = t.replace(/\s/g, "");
    let m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s); if (m) return { n: Date.UTC(+m[3], +m[2] - 1, +m[1]) };
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return { n: Date.UTC(+m[1], +m[2] - 1, +m[3]) };
    m = /^(?:R\$)?([+\-−]?)(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d+))?(?::(\d{2}))?(?:h|km|%)?$/.exec(s.replace(/^−/, "-"));
    if (m && !m[4]) { const n = parseFloat((m[1] === "−" ? "-" : m[1]) + m[2].replace(/\./g, "") + (m[3] ? "." + m[3] : "")); if (!isNaN(n)) return { n }; }
    return { s: norm(t) };
  }
  function cmp(a, b) {
    if (a.n != null && b.n != null) return a.n - b.n;
    if (a.n != null) return -1; if (b.n != null) return 1;
    return (a.s || "").localeCompare(b.s || "", "pt-BR", { numeric: true });
  }
  const ligados = new WeakMap();
  const ehCampo = th => !!th.textContent.trim() && !/^(acoes?|opcoes|editar|remover)$/.test(norm(th.textContent)) && !th.querySelector("input,button,select,a");
  function melhorar(table) {
    if (table.dataset.ts) return;
    const ths = [...table.querySelectorAll("thead th")], body = table.tBodies[0];
    if (!body || !ths.some(ehCampo)) return;
    table.dataset.ts = "1";
    const linhas = () => [...(table.tBodies[0]?.rows || [])].filter(r => r.cells.length > 1 || !r.cells[0] || !r.cells[0].colSpan || r.cells[0].colSpan < 2);
    const card = table.closest(".admin-card") || table.parentElement;
    const temBusca = !!card.querySelector('input[type="search"]:not(.ts-input)');
    const wrap = table.closest(".table-scroll") || table;
    const estado = { q: "", col: -1, dir: 1, f: {}, colunaFiltro: "", termoFiltro: "" };
    let antigas = [], textosAntigos = [];
    // colunas filtráveis: 2 a 12 valores distintos curtos
    const filtraveis = [];
    ths.forEach((th, i) => {
      const t = th.textContent.trim(); if (!ehCampo(th)) return;
      const vals = [...new Set(linhas().map(r => txt(r.cells[i]).split(" · ")[0]).filter(Boolean))];
      if (vals.filter(v => v !== "—").every(v => /^[\d\/:.,R$\s+−-]+(h|km|dias)?$/.test(v))) return;
      if (vals.length >= 2 && vals.length <= 12 && vals.every(v => v.length <= 40) && linhas().length > vals.length) filtraveis.push({ i, t, vals: vals.sort((a, b) => a.localeCompare(b, "pt-BR")) });
    });
    // cabeçalhos ordenáveis
    ths.forEach((th, i) => {
      if (!ehCampo(th)) return;
      th.classList.add("ts-th"); th.tabIndex = 0; th.title = "Clique para ordenar";
      const ic = document.createElement("span"); ic.className = "ts-ic"; ic.setAttribute("aria-hidden", "true"); ic.textContent = "↕"; th.appendChild(ic);
      const go = () => { estado.dir = estado.col === i ? -estado.dir : 1; estado.col = i; aplicar(); };
      th.addEventListener("click", go); th.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
    // barra
    const bar = document.createElement("div"); bar.className = "ts-bar";
    if (!temBusca) { const q = document.createElement("input"); q.type = "search"; q.className = "ts-input"; q.placeholder = "Buscar na tabela…"; q.setAttribute("aria-label", "Buscar na tabela"); q.autocomplete = "off"; q.oninput = () => { estado.q = norm(q.value); aplicar(); }; bar.appendChild(q); }
    filtraveis.slice(0, 3).forEach(f => {
      const sel = document.createElement("select"); sel.setAttribute("aria-label", "Filtrar " + f.t);
      sel.innerHTML = '<option value="">' + f.t.replace(/</g, "&lt;") + ": todos</option>" + f.vals.map(v => '<option value="' + v.replace(/"/g, "&quot;") + '">' + v.replace(/</g, "&lt;") + "</option>").join("");
      sel.onchange = () => { if (sel.value) estado.f[f.i] = sel.value; else delete estado.f[f.i]; aplicar(); }; bar.appendChild(sel);
    });
    const col = document.createElement("select"); col.setAttribute("aria-label", "Coluna do filtro");
    col.add(new Option("Filtrar por coluna…", ""));
    ths.forEach((th,i) => { if (th.classList.contains("ts-th")) col.add(new Option(th.firstChild?.textContent.trim() || th.textContent.replace("↕","").trim(), String(i))); });
    const termo = document.createElement("input");
    termo.type = "search"; termo.className = "ts-input"; termo.placeholder = "Valor do filtro…"; termo.setAttribute("aria-label", "Valor do filtro"); termo.disabled = true;
    col.onchange = () => {
      estado.colunaFiltro = col.value; termo.disabled = col.value === "";
      if (termo.disabled) { termo.value = ""; estado.termoFiltro = ""; }
      aplicar();
    };
    termo.oninput = () => { estado.termoFiltro = norm(termo.value); aplicar(); };
    bar.append(col, termo);
    const info = document.createElement("span"); info.className = "ts-n"; info.setAttribute("aria-live", "polite"); bar.appendChild(info);
    const lim = document.createElement("button"); lim.type = "button"; lim.className = "ts-clear"; lim.textContent = "Limpar"; lim.hidden = true;
    lim.onclick = () => { estado.q = ""; estado.f = {}; estado.col = -1; estado.colunaFiltro = estado.termoFiltro = ""; termo.disabled = true; bar.querySelectorAll("input,select").forEach(e => { e.value = ""; }); aplicar(); }; bar.appendChild(lim);
    wrap.parentNode.insertBefore(bar, wrap);
    function aplicar() {
      const ls = linhas(), tot = ls.length; let vis = 0;
      ls.forEach(r => {
        const t = norm(r.textContent);
        let ok = !estado.q || t.includes(estado.q);
        for (const k in estado.f) if (ok && txt(r.cells[k]).split(" · ")[0] !== estado.f[k]) ok = false;
        if (ok && estado.termoFiltro && estado.colunaFiltro !== "") ok = norm(txt(r.cells[+estado.colunaFiltro])).includes(estado.termoFiltro);
        r.classList.toggle("ts-hide", !ok); if (ok) vis++;
      });
      if (estado.col >= 0) {
        const ord = ls.map((r, n) => ({ r, n, v: valor(r.cells[estado.col]?.dataset.tsValue ?? txt(r.cells[estado.col])) })).sort((a, b) => cmp(a.v, b.v) * estado.dir || a.n - b.n);
        if (ord.some((o,i) => o.r !== ls[i])) ord.forEach(o => table.tBodies[0].appendChild(o.r));
      }
      ths.forEach((th,i) => {
        const ic = th.querySelector(".ts-ic"); if (!ic) return;
        const ativo = i === estado.col, icon = ativo ? (estado.dir > 0 ? "▲" : "▼") : "↕";
        if (ic.textContent !== icon) ic.textContent = icon;
        th.classList.toggle("ts-on", ativo);
        if (ativo) th.setAttribute("aria-sort", estado.dir > 0 ? "ascending" : "descending");
        else th.removeAttribute("aria-sort");
      });
      const contagem = vis === tot ? tot + (tot === 1 ? " registro" : " registros") : vis + " de " + tot;
      if (info.textContent !== contagem) info.textContent = contagem;
      lim.hidden = !(estado.q || estado.col >= 0 || estado.colunaFiltro || Object.keys(estado.f).length);
      let vz = table.nextElementSibling;
      if (!vis && tot && !vz?.classList.contains("ts-vazio")) {
        vz = document.createElement("div"); vz.className = "rh-vazio ts-vazio"; vz.textContent = "Nada encontrado com esses filtros."; table.after(vz);
      } else if ((vis || !tot) && vz?.classList.contains("ts-vazio")) vz.remove();
      antigas = linhas(); textosAntigos = antigas.map(r => r.textContent);

    }
    ligados.set(table, () => {
      const atuais = linhas();
      if (atuais.length !== antigas.length || atuais.some((r,i) => r !== antigas[i] || r.textContent !== textosAntigos[i])) aplicar();
    });
    aplicar();
  }
  function varrer() {
    document.querySelectorAll("table.admin-table, table.rh-tbl").forEach(table => {
      if (ligados.has(table)) ligados.get(table)(); else melhorar(table);
    });
  }
  let t = null;
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => varrer(), 120); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  varrer();
})();
