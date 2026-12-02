// ── Gestão: visão do gestor, viagens, carros, agenda, salas, ponto, humor e documentos ──
// Carregado por index.html depois do script principal; usa esc, rhNorm, rhModalAbrir, rhModalFechar, currentToken.
const GESTAO_URL = "https://igsoruvlyvydocdfatde.supabase.co/functions/v1/gestao-api";
let gBoot = null;
async function gCall(action, extra) {
  const r = await fetch(GESTAO_URL, { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + currentToken }, body: JSON.stringify(Object.assign({ action }, extra || {})) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error(d.error || "Erro " + r.status);
  return d;
}
async function gBase() { if (!gBoot) gBoot = await gCall("bootstrap"); return gBoot; }
const G_TZ = "America/Sao_Paulo";
const gDia = v => v ? new Date(v.length === 10 ? v + "T12:00:00" : v).toLocaleDateString("pt-BR", v.length === 10 ? {} : { timeZone: G_TZ }) : "—";
const gDM = v => v ? new Date(v.length === 10 ? v + "T12:00:00" : v).toLocaleDateString("pt-BR", Object.assign({ day: "2-digit", month: "2-digit" }, v.length === 10 ? {} : { timeZone: G_TZ })) : "—";
const gHora = v => new Date(v).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: G_TZ });
const gDH = v => v ? gDM(v) + " " + gHora(v) : "—";
const gMoney = v => v == null || v === "" ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const gHoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const gSomaDias = (iso, n) => new Date(new Date(iso + "T12:00:00Z").getTime() + n * 86400000).toISOString().slice(0, 10);
const gDiasEntre = (a, b) => Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000);
const gParaIso = v => new Date(v + ":00-03:00").toISOString();
const gParaInput = iso => new Date(iso).toLocaleString("sv-SE", { timeZone: G_TZ }).replace(" ", "T").slice(0, 16);
const gHM = min => (min < 0 ? "−" : "+") + Math.floor(Math.abs(min) / 60) + ":" + String(Math.abs(min) % 60).padStart(2, "0");
const gV = id => { const e = document.getElementById("gf-" + id); return e ? e.value : ""; };
const gOpts = (lista, sel, vazio) => (vazio ? '<option value="">' + esc(vazio) + '</option>' : "") + lista.map(x => '<option value="' + esc(x[0]) + '"' + (String(x[0]) === String(sel) ? " selected" : "") + '>' + esc(x[1]) + '</option>').join("");
const gF = (id, rot, html, full) => '<div class="g-f' + (full ? " full" : "") + '"><label for="gf-' + id + '">' + esc(rot) + '</label>' + html + '</div>';
const gIn = (id, tipo, val, extra) => '<input id="gf-' + id + '" type="' + tipo + '" value="' + esc(val == null ? "" : val) + '" ' + (extra || "") + '>';
const gSel = (id, opts) => '<select id="gf-' + id + '">' + opts + '</select>';
const gGrid = html => '<div class="g-grid">' + html + '</div>';
const gPessoasOpts = (b, sel, vazio) => gOpts(b.pessoas.map(p => [p.id, p.name]), sel, vazio);
function gMsg(c, msg) { const m = c.querySelector("#g-msg"); if (m) { m.textContent = msg || ""; m.style.display = msg ? "block" : "none"; } }
async function gAcao(key, fn, confirmar) {
  if (confirmar && !confirm(confirmar)) return;
  try { await fn(); gRecarregar(key); } catch (e) { alert(e.message); }
}
function gCabeca(titulo, botoes) { return '<div class="admin-card-h"><span>' + titulo + '</span><span style="display:flex;gap:8px;flex-wrap:wrap">' + (botoes || "") + '</span></div>'; }
const gBtn = (txt, fn, cls) => '<button type="button" class="' + (cls || "btn-edit") + '" onclick="' + fn + '">' + txt + '</button>';
const gKpi = (n, t) => '<div class="rhx-kpi"><b>' + n + '</b><small>' + esc(t) + '</small></div>';
const gPill = (cls, t) => '<span class="g-pill ' + cls + '">' + esc(t) + '</span>';
const gTab = (cols, linhas, vazio) => linhas.length ? '<div class="table-scroll"><table class="admin-table"><thead><tr>' + cols.map(c => '<th>' + c + '</th>').join("") + '</tr></thead><tbody>' + linhas.join("") + '</tbody></table></div>' : '<div class="rh-vazio">' + esc(vazio) + '</div>';
// ── Visualizações A/B/C por aba: a escolha fica salva por usuário (banco + navegador) ──
const G_VIS_PADRAO = { adm: 0, viagens: 2, carros: 0, agenda: 0, salas: 0, ponto: 1, humor: 2, docs_cert: 0, consumo: 0 };
const gRedraw = {};
const gVisChave = k => "g_vis_" + ((gBoot && gBoot.employeeId) || "u") + "_" + k;
function gVisPref(key) {
  try { const p = (gBoot && gBoot.prefs) || {}; if (p[key] != null) return Number(p[key]); const l = localStorage.getItem(gVisChave(key)); if (l != null) return Number(l); } catch (e) { /* sem armazenamento */ }
  return G_VIS_PADRAO[key] || 0;
}
function gVisSet(key, i) {
  try { localStorage.setItem(gVisChave(key), String(i)); } catch (e) { /* ignora */ }
  if (gBoot) { gBoot.prefs = gBoot.prefs || {}; gBoot.prefs[key] = i; }
  gCall("pref_salvar", { aba: key, visao: i }).catch(() => {});
  if (gRedraw[key]) gRedraw[key](); else gRecarregar(key);
}
const gVisBar = (key, nomes) => { const a = gVisPref(key); return '<span class="rhx-seg" role="group" aria-label="Visualização">' + nomes.map((n, i) => '<button type="button" aria-pressed="' + (i === a) + '" onclick="gVisSet(\'' + key + '\',' + i + ')">' + esc(n) + '</button>').join("") + '</span>'; };
// ── navegação, filtros vindos da Visão do gestor e utilidades de gráfico ──
let gFiltro = null, gFA = null;
function gIr(key, f) { gFiltro = f ? Object.assign({ key }, f) : null; rhAbrirAba(key); }
function gRecarregar(key) { if (gFA && gFA.key === key) gFiltro = gFA; rhAbrirAba(key); }
function gChipFiltro(key) { return gFA && gFA.key === key ? '<div class="g-filtro">Filtro ativo: <b>' + esc(gFA.rot) + '</b><button type="button" onclick="gIr(\'' + key + '\')">✕ Limpar filtro</button></div>' : ""; }
function gDonut(partes, centro) {
  const tot = partes.reduce((s, p) => s + p.n, 0), R = 42, C = 2 * Math.PI * R; let off = 0;
  const arcos = tot ? partes.filter(p => p.n > 0).map(p => { const len = p.n / tot * C, a = '<circle cx="60" cy="60" r="' + R + '" fill="none" stroke="' + p.cor + '" stroke-width="16" stroke-dasharray="' + len + ' ' + (C - len) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 60 60)"/>'; off += len; return a; }).join("") : '<circle cx="60" cy="60" r="' + R + '" fill="none" stroke="var(--border)" stroke-width="16"/>';
  return '<div class="g-donut"><svg viewBox="0 0 120 120" role="img" aria-label="Gráfico">' + arcos + '<text x="60" y="58" text-anchor="middle" font-size="22" font-weight="700" fill="var(--head)">' + (centro != null ? centro : tot) + '</text><text x="60" y="74" text-anchor="middle" font-size="9" fill="var(--muted)">total</text></svg>'
    + '<div class="g-leg">' + partes.map(p => '<div><i style="background:' + p.cor + '"></i>' + esc(p.rot) + ' <b>' + p.n + '</b></div>').join("") + '</div></div>';
}
const gBarra = (rot, n, max, cor, onclick, w) => '<div class="g-hb"' + (onclick ? ' onclick="' + onclick + '" role="button" tabindex="0"' : "") + '><div class="g-hb-l"><span>' + esc(rot) + '</span><b>' + n + '</b></div><div class="g-hb-t"><div style="width:' + (max ? Math.round((w != null ? w : n) / max * 100) : 0) + '%;background:' + cor + '"></div></div></div>';
function gAbrirArquivo(chamada) {
  const w = window.open("", "_blank");
  chamada().then(r => { if (w) w.location = r.url; else window.location = r.url; }).catch(e => { if (w) w.close(); alert(e.message); });
}
function gFotoB64(file, maxDim, maxBytes) {
  maxDim = maxDim || 1600; maxBytes = maxBytes || 850000;
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.naturalWidth, h = img.naturalHeight; const m = Math.max(w, h), k = m > maxDim ? maxDim / m : 1; w = Math.round(w * k); h = Math.round(h * k);
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.getContext("2d").drawImage(img, 0, 0, w, h);
      let q = 0.85, b64 = "";
      for (let i = 0; i < 7; i++) { b64 = cv.toDataURL("image/jpeg", q).split(",")[1]; if (b64.length * 0.75 < maxBytes * 0.95) break; q -= 0.1; }
      b64.length * 0.75 < maxBytes ? ok(b64) : no(new Error("Foto grande demais."));
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error("Não foi possível ler a foto. Use uma imagem JPEG ou PNG.")); };
    img.src = url;
  });
}
function gArquivoB64(file, maxBytes) {
  if (!file) return Promise.resolve(null);
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
    if (file.size > maxBytes) return Promise.reject(new Error("PDF maior que " + Math.round(maxBytes / 1000) + " KB."));
    return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = () => no(new Error("Não foi possível ler o arquivo.")); r.readAsDataURL(file); });
  }
  return gFotoB64(file, 1800, maxBytes);
}

function gestaoAbrir(key, c) {
  gFA = gFiltro && gFiltro.key === key ? gFiltro : null; gFiltro = null;
  const fn = { adm: gRenderAdm, viagens: gRenderViagens, carros: gRenderCarros, agenda: gRenderAgenda, salas: gRenderSalas, ponto: gRenderPonto, humor: gRenderHumor, docs_cert: gRenderDocs, consumo: gRenderConsumo }[key];
  return fn(c);
}

// ───────────── Visão do gestor (ADM) ─────────────
async function gRenderAdm(c) {
  const [b, r] = await Promise.all([gBase(), gCall("adm_resumo")]);
  const v = r.viagens, ca = r.carros, h = r.humor, d = r.docs;
  const kpi = (n, t, sub, tom, key, f) => '<button type="button" class="g-kpi ' + (tom || "") + '" onclick="gIr(\'' + key + '\'' + (f ? ',' + JSON.stringify(f).replace(/"/g, "&quot;") : "") + ')"><span class="g-kpi-n">' + n + '</span><span class="g-kpi-t">' + esc(t) + '</span><small>' + esc(sub) + '</small><i>→</i></button>';
  const alertas = ca.lista.length ? ca.lista.map(x => '<div class="g-res" onclick="gIr(\'carros\',{tipo:\'manut\',rot:\'Carros com manutenção próxima ou vencida\'})" role="button" tabindex="0" style="cursor:pointer"><div><b>' + esc(x.placa) + '</b> ' + esc(x.modelo) + '</div>' + gPill(x.alerta === "vencida" ? "bad" : "warn", x.alerta === "vencida" ? "Vencida" : "Próxima") + '</div>').join("") : '<div class="rh-vazio">Nenhum carro com manutenção próxima.</div>';
  c.innerHTML = '<div class="g-kpis">'
    + kpi(v.fora, "Passagens fora dos 15 dias", "Viagens que precisam de atenção", v.fora ? "bad" : "ok", "viagens", { tipo: "fora", rot: "Passagens fora dos 15 dias" })
    + kpi(v.sem, "Viagens sem passagem", "Ainda não registradas", v.sem ? "warn" : "ok", "viagens", { tipo: "sem", rot: "Viagens sem passagem registrada" })
    + kpi(ca.alertas, "Carros com manutenção", ca.vencidas ? ca.vencidas + " vencida(s)" : "Próximas ou vencidas", ca.vencidas ? "bad" : ca.alertas ? "warn" : "ok", "carros", { tipo: "manut", rot: "Carros com manutenção próxima ou vencida" })
    + kpi(d.vencidos + d.vencendo, "Documentos a vencer", d.vencidos + " vencido(s) · vencem em 30 dias", d.vencidos ? "bad" : d.vencendo ? "warn" : "ok", "docs_cert", { tipo: "venc", rot: "Documentos vencidos ou a vencer em 30 dias" })
    + kpi(d.pendentes, "Documentos para validar", "Aguardando o RH", d.pendentes ? "warn" : "ok", "docs_cert", { tipo: "pend", rot: "Documentos aguardando validação" })
    + kpi(h.media == null ? "—" : h.media.toString().replace(".", ","), "Humor médio hoje", h.respostas + " de " + h.ativos + " responderam" + (h.baixo ? " · " + h.baixo + " abaixo de 3" : ""), h.baixo ? "warn" : "", "humor", h.baixo ? { tipo: "baixo", rot: "Pessoas que marcaram humor baixo hoje" } : null)
    + kpi(r.agenda.hoje, "Compromissos hoje", r.agenda.semana + " nos próximos 7 dias", "", "agenda")
    + kpi(r.salas.hoje, "Reuniões em sala hoje", "Sala Cozac e Casa 3", "", "salas")
    + kpi(ca.em_uso, "Carros em uso agora", r.reservas_carro + " reserva(s) nos próximos 7 dias", "", "carros")
    + '</div>'
    + '<div class="g-duas"><div class="admin-card">' + gCabeca("Compras de passagem", gBtn("Abrir viagens", "gIr('viagens')")) + '<div style="padding:14px">' + gDonut([{ n: v.ok, cor: "#1a7f3c", rot: "Dentro dos 15 dias" }, { n: v.fora, cor: "#d93025", rot: "Fora dos 15 dias" }, { n: v.sem, cor: "#e8b800", rot: "Sem passagem" }], v.total) + '</div></div>'
    + '<div class="admin-card">' + gCabeca("Manutenção de carros", gBtn("Abrir carros", "gIr('carros')")) + '<div style="padding:6px 14px 14px">' + alertas + '</div></div></div>'
    + '<p class="g-nota">Clique em qualquer cartão para abrir a lista já filtrada. Dados de hoje, ' + gDia(r.hoje) + '.</p>';
}

// ───────────── Viagens ─────────────
let gViagens = [], gHojeV = "";
function gAlertaViagem(v) {
  if (v.passagem_comprada_em) {
    const d = gDiasEntre(v.passagem_comprada_em, v.data_ida);
    return d >= 15 ? { cls: "ok", t: "Dentro do prazo", d } : { cls: "bad", t: "Fora do prazo", d: Math.max(d, 0) };
  }
  const d = gDiasEntre(gHojeV, v.data_ida);
  if (d < 0) return { cls: "mute", t: "Não registrada", d: null };
  if (d < 15) return { cls: "bad", t: "Sem passagem (atrasado)", d: null };
  return { cls: "warn", t: "Sem passagem", d: null };
}
async function gRenderViagens(c) {
  const [b, r] = await Promise.all([gBase(), gCall("viagem_listar")]);
  gViagens = r.viagens; gHojeV = r.hoje;
  const fut = gViagens.filter(v => v.data_ida >= gHojeV);
  const comp = gViagens.filter(v => v.passagem_comprada_em);
  const dentro = comp.filter(v => gAlertaViagem(v).cls === "ok").length, fora = comp.filter(v => gAlertaViagem(v).cls === "bad").length;
  const semP = fut.filter(v => !v.passagem_comprada_em).length;
  const gasto = gViagens.reduce((s, v) => s + Number(v.passagem_valor || 0) + Number(v.hotel_valor || 0) + Number(v.carro_valor || 0), 0);
  let lista = gViagens;
  if (gFA && gFA.tipo === "fora") lista = fut.filter(v => gAlertaViagem(v).cls === "bad");
  if (gFA && gFA.tipo === "sem") lista = fut.filter(v => !v.passagem_comprada_em);
  const lin = lista.map(v => {
    const a = gAlertaViagem(v);
    return '<tr><td><strong>' + esc(v.nome) + '</strong></td><td>' + esc(v.companhia || "—") + '</td><td>' + esc(v.destino) + (v.motivo ? '<div class="adm-nome">' + esc(v.motivo) + '</div>' : '') + '</td><td>' + esc(v.escalas || "—") + '</td>'
      + '<td>' + gDia(v.data_ida) + '</td><td>' + (v.data_volta ? gDia(v.data_volta) : "—") + '</td>'
      + '<td>' + (v.passagem_comprada_em ? gDia(v.passagem_comprada_em) + (v.passagem_comprada_hora ? " " + esc(v.passagem_comprada_hora) : "") : "—") + '</td>'
      + '<td>' + (a.d == null ? "—" : a.d) + '</td><td>' + gPill(a.cls, a.t) + '</td><td>' + (v.passagem_valor != null ? gMoney(v.passagem_valor) : "—") + '</td>'
      + '<td>' + gBtn("Editar", "gViagemForm('" + v.id + "')") + ' ' + gBtn("Cancelar", "gViagemCancelar('" + v.id + "')", "btn-delete") + '</td></tr>';
  });
  const desenhar = () => { const vis = gVisPref("viagens");
  c.innerHTML = '<div class="g-duas"><div class="admin-card">' + gCabeca("Compras de passagem") + '<div style="padding:14px">' + gDonut([{ n: dentro, cor: "#1a7f3c", rot: "Dentro dos 15 dias" }, { n: fora, cor: "#d93025", rot: "Fora dos 15 dias" }, { n: semP, cor: "#e8b800", rot: "Futuras sem passagem" }], comp.length + semP) + '</div></div>'
    + '<div class="rhx-kpis g-k2">' + gKpi(fut.length, "Próximas viagens") + gKpi(fora, "Compradas fora dos 15 dias") + gKpi(semP, "Sem passagem registrada") + gKpi(gMoney(gasto), "Total lançado") + '</div></div>'
    + '<div class="admin-card">' + gCabeca(r.viagens.length && !b.gestor ? "Minhas viagens" : "Viagens", gVisBar("viagens", ["Tabela", "Quadro", "Linha do tempo"]) + gBtn("+ Nova viagem", "gViagemForm()", "btn-add")) + gChipFiltro("viagens")
    + '<p class="g-nota">' + (b.gestor ? "Visão gestor: todas as viagens." : "Você vê só as suas viagens.") + ' Verde: passagem comprada com 15 dias ou mais de antecedência. Vermelho: menos de 15 dias.</p>'
    + (!lista.length ? '<div class="rh-vazio">Nenhuma viagem lançada.</div>' : vis === 1 ? gViagKanban(lista) : vis === 2 ? gViagTimeline(lista) : gTab(["Quem", "Companhia", "Destino", "Escalas", "Ida", "Volta", "Compra", "Antecedência (dias)", "Prazo", "Valor", ""], lin, "Nenhuma viagem lançada.")) + '</div>';
  };
  gRedraw.viagens = desenhar; desenhar();
}
function gViagKanban(lista) {
  const col = (t, cls, arr) => '<div class="gv-col"><h4>' + t + ' ' + gPill(cls, String(arr.length)) + '</h4>' + (arr.map(v => { const a = gAlertaViagem(v);
    return '<div class="gv-item s-' + cls + '"><b>' + esc(v.destino) + '</b><span>' + esc(v.nome) + ' · ' + esc(v.companhia || "—") + (v.escalas ? ' · ' + esc(v.escalas) : '') + '</span><span>Ida ' + gDM(v.data_ida) + (v.data_volta ? ' · volta ' + gDM(v.data_volta) : '') + '</span><span>Compra: ' + (v.passagem_comprada_em ? gDia(v.passagem_comprada_em) + (v.passagem_comprada_hora ? ' ' + esc(v.passagem_comprada_hora) : '') + ' (' + a.d + ' dias antes)' : 'não registrada') + '</span><div>' + gBtn("Editar", "gViagemForm('" + v.id + "')") + '</div></div>'; }).join("") || '<div class="rh-vazio">Nada aqui.</div>') + '</div>';
  return '<div class="gv-kan">' + col("Dentro dos 15 dias", "ok", lista.filter(v => gAlertaViagem(v).cls === "ok")) + col("Fora do prazo", "bad", lista.filter(v => gAlertaViagem(v).cls === "bad")) + col("Sem passagem", "warn", lista.filter(v => ["warn", "mute"].includes(gAlertaViagem(v).cls))) + '</div>';
}
function gViagTimeline(lista) {
  const dow = (new Date(gHojeV + "T12:00:00Z").getUTCDay() + 6) % 7, seg0 = gSomaDias(gHojeV, -dow);
  const semanas = Array.from({ length: 6 }, (_, i) => gSomaDias(seg0, i * 7));
  const pessoas = [...new Set(lista.map(v => v.nome))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const linhas = pessoas.map(n => '<div class="gv-r">' + esc(n) + '</div>' + semanas.map(sm => { const fim = gSomaDias(sm, 6);
    return '<div>' + lista.filter(v => v.nome === n && v.data_ida <= fim && (v.data_volta || v.data_ida) >= sm).map(v => { const a = gAlertaViagem(v);
      return '<button type="button" class="gv-chip ' + a.cls + '" onclick="gViagemForm(\'' + v.id + '\')" title="' + esc(v.destino + " · " + a.t) + '"><b>' + esc(v.destino) + '</b> ' + gDM(v.data_ida) + (v.data_volta ? '–' + gDM(v.data_volta) : '') + '</button>'; }).join("") + '</div>'; }).join("")).join("");
  return '<div class="table-scroll"><div class="gv-tl" style="grid-template-columns:170px repeat(6,minmax(130px,1fr))"><div class="gv-h">Colaborador</div>' + semanas.map(sm => '<div class="gv-h">Semana de ' + gDM(sm) + '</div>').join("") + linhas + '</div></div>'
    + '<p class="g-nota">Mostra as próximas 6 semanas. Verde: passagem comprada com 15 dias ou mais. Vermelho: fora do prazo. Amarelo: sem passagem. Viagens antigas ficam na tabela.</p>';
}
async function gViagemForm(id) {
  const b = await gBase(), v = id ? gViagens.find(x => x.id === id) : {};
  const corpo = gGrid(
    (b.gestor ? gF("pessoa", "Quem viaja", gSel("pessoa", gPessoasOpts(b, v.pessoa_id, "Escolha…"))) : "")
    + gF("destino", "Destino", gIn("destino", "text", v.destino, 'maxlength="120"'))
    + gF("motivo", "Motivo", gIn("motivo", "text", v.motivo, 'maxlength="200"'), true)
    + gF("ida", "Ida", gIn("ida", "date", v.data_ida)) + gF("volta", "Volta", gIn("volta", "date", v.data_volta))
    + '<h4 class="g-h full">Passagem</h4>'
    + gF("cia", "Companhia", gIn("cia", "text", v.companhia, 'maxlength="80" placeholder="LATAM, GOL, Azul…"')) + gF("esc", "Escalas (aeroportos)", gIn("esc", "text", v.escalas, 'maxlength="120" placeholder="Ex.: GRU, CWB"'))
    + gF("pcomp", "Comprada em (dia)", gIn("pcomp", "date", v.passagem_comprada_em)) + gF("phora", "Comprada às", gIn("phora", "time", v.passagem_comprada_hora))
    + gF("pval", "Valor (R$)", gIn("pval", "text", v.passagem_valor, 'inputmode="decimal"')) + gF("pobs", "Localizador / observação", gIn("pobs", "text", v.passagem_obs, 'maxlength="200"'))
    + '<h4 class="g-h full">Hotel</h4>'
    + gF("hnome", "Hotel", gIn("hnome", "text", v.hotel_nome, 'maxlength="120"'), true) + gF("hin", "Check-in", gIn("hin", "date", v.hotel_checkin)) + gF("hout", "Check-out", gIn("hout", "date", v.hotel_checkout)) + gF("hval", "Valor (R$)", gIn("hval", "text", v.hotel_valor, 'inputmode="decimal"'))
    + '<h4 class="g-h full">Carro alugado</h4>'
    + gF("cloc", "Locadora", gIn("cloc", "text", v.carro_locadora, 'maxlength="120"'), true) + gF("cret", "Retirada", gIn("cret", "date", v.carro_retirada)) + gF("cdev", "Devolução", gIn("cdev", "date", v.carro_devolucao)) + gF("cval", "Valor (R$)", gIn("cval", "text", v.carro_valor, 'inputmode="decimal"')));
  rhModalAbrir(id ? "Editar viagem" : "Nova viagem", corpo, "Salvar", async () => {
    await gCall("viagem_salvar", { campos: { id, pessoa_id: gV("pessoa"), destino: gV("destino"), motivo: gV("motivo"), data_ida: gV("ida"), data_volta: gV("volta"), companhia: gV("cia"), escalas: gV("esc"), passagem_comprada_em: gV("pcomp"), passagem_comprada_hora: gV("phora"), passagem_valor: gV("pval"), passagem_obs: gV("pobs"), hotel_nome: gV("hnome"), hotel_checkin: gV("hin"), hotel_checkout: gV("hout"), hotel_valor: gV("hval"), carro_locadora: gV("cloc"), carro_retirada: gV("cret"), carro_devolucao: gV("cdev"), carro_valor: gV("cval") } });
    gRecarregar("viagens");
  });
}
function gViagemCancelar(id) { gAcao("viagens", () => gCall("viagem_cancelar", { id }), "Cancelar esta viagem?"); }

// ───────────── Carros ─────────────
let gCarros = null;
const G_TIPO_CARRO = { combustao: "Combustão", eletrico: "Elétrico", hibrido: "Híbrido" };
const G_TIPO_REG = { manutencao: "Manutenção", carregamento: "Carregamento", combustivel: "Combustível" };
const G_LADOS = [["frente", "Frente"], ["traseira", "Traseira"], ["esquerda", "Lateral esquerda"], ["direita", "Lateral direita"], ["painel", "Painel central"]];
function gManut(v, hoje) {
  const d = v.proxima_manutencao_data ? gDiasEntre(hoje, v.proxima_manutencao_data) : null;
  const kr = v.proxima_manutencao_km != null && v.km_atual != null ? v.proxima_manutencao_km - v.km_atual : null;
  if ((d !== null && d < 0) || (kr !== null && kr < 0)) return { cls: "bad", t: "Manutenção vencida", d, kr };
  if ((d !== null && d <= 30) || (kr !== null && kr <= 1000)) return { cls: "warn", t: "Manutenção próxima", d, kr };
  if (d === null && kr === null) return { cls: "mute", t: "Sem manutenção prevista", d, kr };
  return { cls: "ok", t: "Manutenção em dia", d, kr };
}
async function gRenderCarros(c) {
  const [b, r] = await Promise.all([gBase(), gCall("carro_listar")]);
  gCarros = r;
  const agora = r.agora;
  const status = v => {
    const rs = r.reservas.filter(x => x.veiculo_id === v.id);
    const uso = rs.find(x => x.inicio <= agora && x.fim >= agora);
    if (uso) return gPill("bad", "Em uso: " + uso.nome + " até " + gDH(uso.fim));
    const prox = rs.find(x => x.inicio > agora);
    return gPill("ok", "Livre") + (prox ? '<div class="adm-nome">Próxima reserva: ' + esc(prox.nome) + ' em ' + gDH(prox.inicio) + '</div>' : "");
  };
  let veic = r.veiculos;
  if (gFA && gFA.tipo === "manut") veic = veic.filter(v => ["bad", "warn"].includes(gManut(v, r.hoje).cls));
  const cards = veic.map(v => {
    const m = gManut(v, r.hoje);
    const prox = [v.proxima_manutencao_data ? gDia(v.proxima_manutencao_data) + (m.d != null ? " (" + (m.d < 0 ? "há " + (-m.d) + " dias" : "em " + m.d + " dias") + ")" : "") : "", v.proxima_manutencao_km != null ? v.proxima_manutencao_km.toLocaleString("pt-BR") + " km" + (m.kr != null ? " (" + (m.kr < 0 ? "passou " + (-m.kr).toLocaleString("pt-BR") : "faltam " + m.kr.toLocaleString("pt-BR")) + ")" : "") : ""].filter(Boolean).join(" · ");
    return '<div class="g-card"><div class="g-card-t"><strong>' + esc(v.placa) + '</strong>' + gPill("mute", G_TIPO_CARRO[v.tipo]) + '</div><div><b>' + esc(v.modelo) + '</b>' + (v.ano_fabricacao ? ' · ' + v.ano_fabricacao : '') + '</div>'
      + '<div class="adm-nome">' + (v.renavam ? 'Renavam ' + esc(v.renavam) + ' · ' : '') + (v.km_atual != null ? v.km_atual.toLocaleString("pt-BR") + ' km' : 'km não informado') + '</div>'
      + '<div class="adm-nome">' + (v.responsavel ? 'Usuário alocado: ' + esc(v.responsavel) : 'Sem usuário alocado') + '</div><div>' + status(v) + '</div>'
      + '<div>' + gPill(m.cls, m.t) + (prox ? '<div class="adm-nome">Próxima: ' + prox + '</div>' : "") + '</div>'
      + '<div class="g-card-b">' + gBtn("Reservar", "gCarroReservar('" + v.id + "')") + gBtn("Checklist de retirada", "gCarroChecklist('" + v.id + "')") + gBtn("Lançar nota", "gCarroRegistro('" + v.id + "')")
      + (v.tem_crlv ? gBtn("Ver CRLV", "gCarroCrlv('" + v.id + "')") : "") + (b.gestor ? gBtn("Alocar", "gCarroAlocar('" + v.id + "')") + gBtn("Editar", "gCarroForm('" + v.id + "')") : "") + '</div></div>';
  }).join("");
  const nomeCarro = id => { const v = r.veiculos.find(x => x.id === id); return v ? v.placa : "—"; };
  const podeCancelar = pid => b.gestor || pid === r.employeeId;
  const linR = r.reservas.filter(x => x.fim >= agora).map(x => '<tr><td><strong>' + esc(nomeCarro(x.veiculo_id)) + '</strong></td><td>' + esc(x.nome) + '</td><td>' + gDH(x.inicio) + '</td><td>' + gDH(x.fim) + '</td><td>' + esc(x.motivo || "") + '</td><td>' + (podeCancelar(x.pessoa_id) ? gBtn("Cancelar", "gCarroCancelarReserva('" + x.id + "')", "btn-delete") : "") + '</td></tr>');
  const linC = r.checklists.map(x => '<tr><td>' + gDH(x.criado_em) + '</td><td><strong>' + esc(nomeCarro(x.veiculo_id)) + '</strong></td><td>' + esc(x.nome) + '</td><td>' + (x.tipo === "devolucao" ? "Devolução" : "Retirada") + '</td><td>' + x.km.toLocaleString("pt-BR") + ' km</td><td>' + G_LADOS.map(l => '<button type="button" class="g-foto" onclick="gVerFoto(\'' + x.id + "','" + l[0] + '\')">' + l[1].replace("Lateral ", "Lat. ") + '</button>').join("") + '</td><td>' + esc(x.obs || "") + '</td></tr>');
  const linG = r.registros.map(x => '<tr><td>' + gDia(x.data) + '</td><td><strong>' + esc(nomeCarro(x.veiculo_id)) + '</strong></td><td>' + G_TIPO_REG[x.tipo] + '</td><td>' + esc(x.nome || "—") + '</td><td>' + gMoney(x.valor) + '</td><td>' + (x.km != null ? x.km.toLocaleString("pt-BR") + " km" : "—") + '</td><td>' + (x.quantidade != null ? Number(x.quantidade).toLocaleString("pt-BR") + (x.tipo === "carregamento" ? " kWh" : x.tipo === "combustivel" ? " L" : "") : "—") + '</td><td>' + esc(x.descricao || "") + '</td><td>' + (x.tem_nota ? gBtn("Ver foto", "gCarroNota('" + x.id + "')") : '<span class="adm-nome">sem foto</span>') + ' ' + gBtn("Cancelar", "gCarroCancelarRegistro('" + x.id + "')", "btn-delete") + '</td></tr>');
  c.innerHTML = '<div class="admin-card">' + gCabeca(b.gestor ? "Carros da empresa" : "Carros da empresa · minha visão", b.gestor ? gBtn("+ Novo carro", "gCarroForm()", "btn-add") : "") + gChipFiltro("carros")
    + '<p class="g-nota">' + (b.gestor ? "Visão gestor: frota, manutenção e todos os lançamentos." : "Reserve um carro, faça o checklist na retirada e lance as suas notas. Você vê só o que é seu.") + '</p>'
    + (cards ? '<div class="g-cards">' + cards + '</div>' : '<div class="rh-vazio">Nenhum carro ' + (gFA ? "com esse filtro" : "cadastrado" + (b.gestor ? '. Use "+ Novo carro"' : "")) + '.</div>') + '</div>'
    + '<div class="admin-card">' + gCabeca("Próximas reservas") + gTab(["Carro", "Quem", "Retirada", "Devolução", "Motivo", ""], linR, "Nenhuma reserva futura.") + '</div>'
    + '<div class="admin-card">' + gCabeca(b.gestor ? "Checklists de retirada" : "Meus checklists") + gTab(["Data", "Carro", "Quem", "Tipo", "Km", "Fotos", "Observação"], linC, "Nenhum checklist ainda.") + '</div>'
    + '<div class="admin-card">' + gCabeca(b.gestor ? "Manutenção, carregamento e combustível" : "Meus lançamentos") + gTab(["Data", "Carro", "Tipo", "Quem", "Valor", "Km", "Qtd.", "Descrição", ""], linG, "Nenhum lançamento ainda.") + '</div>';
}
function gCarroForm(id) {
  const v = id ? gCarros.veiculos.find(x => x.id === id) : {};
  rhModalAbrir(id ? "Editar carro" : "Novo carro", gGrid(
    gF("placa", "Placa", gIn("placa", "text", v.placa, 'maxlength="10" style="text-transform:uppercase"')) + gF("modelo", "Modelo", gIn("modelo", "text", v.modelo, 'maxlength="80"'))
    + gF("ano", "Ano de fabricação", gIn("ano", "number", v.ano_fabricacao, 'min="1990" max="2100" inputmode="numeric"')) + gF("renavam", "Renavam", gIn("renavam", "text", v.renavam, 'maxlength="20" inputmode="numeric"'))
    + gF("tipo", "Tipo", gSel("tipo", gOpts(Object.entries(G_TIPO_CARRO), v.tipo || "combustao"))) + gF("obs", "Observação", gIn("obs", "text", v.obs, 'maxlength="200"'))
    + '<h4 class="g-h full">Próxima manutenção (gera alerta 30 dias / 1.000 km antes)</h4>'
    + gF("pmd", "Data prevista", gIn("pmd", "date", v.proxima_manutencao_data)) + gF("pmk", "Km previsto", gIn("pmk", "number", v.proxima_manutencao_km, 'min="0" inputmode="numeric"'))
    + gF("crlv", "Documento do carro (CRLV) · PDF ou foto" + (v.tem_crlv ? " — já enviado, envie outro para trocar" : ""), '<input id="gf-crlv" type="file" accept="application/pdf,image/*">', true)
    + (id ? '<div class="g-f full">' + gBtn("Tirar este carro da lista", "gCarroDesativar('" + id + "')", "btn-delete") + '</div>' : "")), "Salvar", async () => {
    const crlv_b64 = await gArquivoB64(document.getElementById("gf-crlv").files[0], 1500000);
    await gCall("carro_salvar", { campos: { id, placa: gV("placa"), modelo: gV("modelo"), tipo: gV("tipo"), obs: gV("obs"), ano_fabricacao: gV("ano"), renavam: gV("renavam"), proxima_manutencao_data: gV("pmd"), proxima_manutencao_km: gV("pmk"), crlv_b64 } });
    gRecarregar("carros");
  });
}
function gCarroCrlv(id) { gAbrirArquivo(() => gCall("carro_crlv_url", { id })); }
function gVerFoto(id, lado) { gAbrirArquivo(() => gCall("carro_checklist_foto_url", { id, lado })); }
function gCarroDesativar(id) { if (!confirm("Tirar este carro da lista? O histórico fica guardado.")) return; rhModalFechar(); gAcao("carros", () => gCall("carro_desativar", { id })); }
async function gCarroAlocar(id) {
  const b = await gBase(), v = gCarros.veiculos.find(x => x.id === id);
  rhModalAbrir("Usuário do carro " + v.placa, gF("pessoa", "Quem usa este carro", gSel("pessoa", gPessoasOpts(b, v.responsavel_pessoa_id, "Ninguém (carro livre para reserva)")), true), "Salvar", async () => {
    await gCall("carro_alocar", { veiculo_id: id, pessoa_id: gV("pessoa") }); gRecarregar("carros");
  });
}
async function gCarroReservar(id) {
  const b = await gBase(), v = gCarros.veiculos.find(x => x.id === id), hoje = gHoje();
  rhModalAbrir("Reservar " + v.placa, gGrid(
    (b.gestor ? gF("pessoa", "Quem vai usar", gSel("pessoa", gPessoasOpts(b, b.employeeId, "Escolha…")), true) : "")
    + gF("ini", "Retirada", gIn("ini", "datetime-local", hoje + "T08:00")) + gF("fim", "Devolução", gIn("fim", "datetime-local", hoje + "T18:00"))
    + gF("motivo", "Motivo", gIn("motivo", "text", "", 'maxlength="200"'), true)), "Reservar", async () => {
    await gCall("carro_reservar", { veiculo_id: id, pessoa_id: gV("pessoa") || undefined, inicio: gParaIso(gV("ini")), fim: gParaIso(gV("fim")), motivo: gV("motivo") }); gRecarregar("carros");
  });
}
function gCarroCancelarReserva(id) { gAcao("carros", () => gCall("carro_cancelar_reserva", { id }), "Cancelar esta reserva?"); }
function gCarroCancelarRegistro(id) { gAcao("carros", () => gCall("carro_registro_cancelar", { id }), "Cancelar este lançamento?"); }
async function gCarroNota(id) { gAbrirArquivo(() => gCall("carro_nota_url", { id })); }
async function gCarroChecklist(id) {
  const b = await gBase(), v = gCarros.veiculos.find(x => x.id === id);
  rhModalAbrir("Checklist · " + v.placa, gGrid(
    gF("tipo", "Momento", gSel("tipo", gOpts([["retirada", "Retirada"], ["devolucao", "Devolução"]], "retirada"))) + gF("km", "Km do painel", gIn("km", "number", "", 'min="0" inputmode="numeric" placeholder="' + (v.km_atual != null ? "último: " + v.km_atual : "") + '"'))
    + '<h4 class="g-h full">Fotos (obrigatórias)</h4>'
    + G_LADOS.map(l => gF("f-" + l[0], l[1], '<input id="gf-f-' + l[0] + '" type="file" accept="image/*" capture="environment">')).join("")
    + gF("obs", "Observações (avarias, limpeza, combustível)", gIn("obs", "text", "", 'maxlength="400"'), true)), "Salvar checklist", async () => {
    if (!gV("km")) throw new Error("Informe o km do painel.");
    const fotos = {};
    for (const l of G_LADOS) {
      const f = document.getElementById("gf-f-" + l[0]).files[0];
      if (!f) throw new Error("Falta a foto: " + l[1].toLowerCase() + ".");
      fotos[l[0]] = await gFotoB64(f, 1280, 550000);
    }
    await gCall("carro_checklist_criar", { veiculo_id: id, tipo: gV("tipo"), km: gV("km"), obs: gV("obs"), fotos });
    gRecarregar("carros");
  });
}
async function gCarroRegistro(id) {
  const b = await gBase(), v = gCarros.veiculos.find(x => x.id === id);
  const tipos = Object.entries(G_TIPO_REG).filter(([k]) => !(k === "carregamento" && v.tipo === "combustao") && !(k === "combustivel" && v.tipo === "eletrico"));
  rhModalAbrir("Lançar nota · " + v.placa, gGrid(
    gF("tipo", "O que foi", gSel("tipo", gOpts(tipos, tipos[0][0]))) + gF("data", "Data", gIn("data", "date", gHoje()))
    + gF("valor", "Valor (R$)", gIn("valor", "text", "", 'inputmode="decimal"')) + gF("km", "Km do painel", gIn("km", "number", "", 'min="0" inputmode="numeric"'))
    + gF("qtd", "Litros ou kWh", gIn("qtd", "text", "", 'inputmode="decimal"')) + (b.gestor ? gF("pessoa", "Quem lançou", gSel("pessoa", gPessoasOpts(b, b.employeeId, "—"))) : "")
    + gF("desc", "Descrição", gIn("desc", "text", "", 'maxlength="200" placeholder="Posto, oficina, serviço"'), true)
    + '<h4 class="g-h full">Se for manutenção: quando é a próxima?</h4>'
    + gF("pd", "Próxima manutenção (data)", gIn("pd", "date", "")) + gF("pk", "Próxima manutenção (km)", gIn("pk", "number", "", 'min="0" inputmode="numeric"'))
    + gF("foto", "Foto da nota", '<input id="gf-foto" type="file" accept="image/*">', true)), "Salvar", async () => {
    const f = document.getElementById("gf-foto").files[0];
    const nota_b64 = f ? await gFotoB64(f, 1600, 850000) : null;
    await gCall("carro_registro_criar", { veiculo_id: id, tipo: gV("tipo"), data: gV("data"), valor: gV("valor"), km: gV("km"), quantidade: gV("qtd"), pessoa_id: gV("pessoa") || undefined, descricao: gV("desc"), proxima_data: gV("pd"), proxima_km: gV("pk"), nota_b64 });
    gRecarregar("carros");
  });
}


// ── seletor de pessoas com busca (participantes) ──
const gParts = { sala: [], ag: [] };
const gNorm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const gPickHtml = kind => '<div class="g-chips" id="g-chips-' + kind + '"></div><div class="g-pick"><input type="search" id="g-pick-' + kind + '" placeholder="Buscar pessoa para convidar…" autocomplete="off" oninput="gPickBusca(\'' + kind + '\')" onfocus="gPickBusca(\'' + kind + '\')"><div class="g-pick-l" id="g-pick-l-' + kind + '" hidden></div></div>';
function gPickBusca(kind) {
  const inp = document.getElementById("g-pick-" + kind), l = document.getElementById("g-pick-l-" + kind); if (!inp || !l) return;
  const q = gNorm(inp.value);
  const lista = gBoot.pessoas.filter(p => !gParts[kind].includes(String(p.id)) && p.id !== gBoot.employeeId && (!q || gNorm(p.name).includes(q))).slice(0, 8);
  l.innerHTML = lista.length ? lista.map(p => '<button type="button" onmousedown="event.preventDefault();gPickAdd(\'' + kind + "'," + p.id + ')">' + esc(p.name) + (p.dep ? '<small>' + esc(p.dep) + '</small>' : '') + '</button>').join("") : '<div class="adm-nome" style="padding:8px 10px">Ninguém encontrado</div>';
  l.hidden = false;
}
function gPickAdd(kind, id) { id = String(id); if (!gParts[kind].includes(id)) gParts[kind].push(id); const inp = document.getElementById("g-pick-" + kind); if (inp) inp.value = ""; document.getElementById("g-pick-l-" + kind).hidden = true; gPickChips(kind); }
function gPickDel(kind, id) { gParts[kind] = gParts[kind].filter(x => x !== String(id)); gPickChips(kind); }
function gPickChips(kind) {
  const e = document.getElementById("g-chips-" + kind); if (!e) return;
  e.innerHTML = gParts[kind].map(id => { const p = gBoot.pessoas.find(x => String(x.id) === String(id)); return '<span class="g-chip">' + esc(p ? p.name : id) + '<button type="button" onclick="gPickDel(\'' + kind + "'," + id + ')" aria-label="Remover">✕</button></span>'; }).join("");
}
document.addEventListener("click", e => { if (!e.target.closest || !e.target.closest(".g-pick")) document.querySelectorAll(".g-pick-l").forEach(l => { l.hidden = true; }); });

// ───────────── Agenda comercial (calendário do mês, como no Outlook) ─────────────
let gAgMes = null, gAgVendedor = "", gAgEventos = [];
const G_TIPO_AG = { visita: "Visita", reuniao: "Reunião", ligacao: "Ligação", feira: "Feira", outro: "Outro" };
const G_MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const gDiaSem = iso => new Date(iso + "T12:00:00Z").getUTCDay();
const gDiaLocal = iso => gParaInput(iso).slice(0, 10);
const G_VCORES = ["#2f66bd", "#1a7f3c", "#c2410c", "#7a3db5", "#0e7490", "#b91c1c", "#a16207", "#be185d", "#4d7c0f", "#475569", "#0f766e", "#9333ea"];
const gVCor = id => { const l = ((gBoot && gBoot.vendedores) || []).map(p => p.id); const i = l.indexOf(id); return G_VCORES[(i < 0 ? Math.abs(Number(id) || 0) : i) % G_VCORES.length]; };
const gPrimeiroNome = n => String(n || "").trim().split(/\s+/)[0] || "—";
async function gRenderAgenda(c) {
  const b = await gBase();
  if (!gAgMes) gAgMes = gHoje().slice(0, 7) + "-01";
  const primeiro = gAgMes, ini = gSomaDias(primeiro, -gDiaSem(primeiro));
  const dias = []; for (let i = 0; i < 42; i++) dias.push(gSomaDias(ini, i));
  const r = await gCall("agenda_listar", { de: gParaIso(ini + "T00:00"), ate: gParaIso(gSomaDias(ini, 42) + "T00:00"), pessoa_id: gAgVendedor || undefined });
  gAgEventos = r.eventos;
  const hoje = gHoje(), mesAtual = primeiro.slice(0, 7);
  const evDia = d => gAgEventos.filter(e => gDiaLocal(e.inicio) <= d && gDiaLocal(e.fim) >= d);
  const celula = d => {
    const evs = evDia(d), fora = d.slice(0, 7) !== mesAtual;
    const chips = evs.slice(0, 3).map(e => { const cont = gDiaLocal(e.inicio) < d; return '<button type="button" class="g-ev g-ev-v" style="--vc:' + gVCor(e.pessoa_id) + '" onclick="event.stopPropagation();gAgendaForm(\'' + e.id + '\')" title="' + esc(e.nome + " · " + (G_TIPO_AG[e.tipo] || "") + " · " + e.titulo) + '">' + (cont ? "↳ " : "<b>" + gHora(e.inicio) + "</b> ") + '<em>' + esc(gPrimeiroNome(e.nome)) + '</em> ' + esc(e.titulo) + '</button>'; }).join("");
    return '<div class="g-mdia' + (fora ? " fora" : "") + (d === hoje ? " hoje" : "") + '" onclick="gAgendaForm(null,\'' + d + '\')"><div class="g-mdia-n">' + Number(d.slice(8)) + '</div>' + chips + (evs.length > 3 ? '<button type="button" class="g-mais" onclick="event.stopPropagation();gAgDia(\'' + d + '\')">+' + (evs.length - 3) + ' mais</button>' : "") + '</div>';
  };
  const [ano, mes] = primeiro.split("-").map(Number);
  const ve = (r.todos && !gAgVendedor ? b.vendedores : b.vendedores.filter(p => String(p.id) === String(gAgVendedor || b.employeeId)));
  const legenda = '<div class="g-leg-ag"><b>Legenda:</b> ' + ve.map(p => '<span class="g-leg-i"><i style="background:' + gVCor(p.id) + '"></i>' + esc(p.name) + '</span>').join("") + '</div>';
  const fut = await gCall("agenda_listar", { de: gParaIso(hoje + "T00:00"), ate: gParaIso(gSomaDias(hoje, 400) + "T00:00"), pessoa_id: gAgVendedor || undefined });
  const prox = fut.eventos.slice().sort((x, y) => new Date(x.inicio) - new Date(y.inicio));
  const proxHtml = '<div class="admin-card">' + gCabeca("Próximos compromissos", '<span class="g-nota">' + prox.length + ' nos próximos 13 meses</span>') + (prox.length ? '<div class="g-prox">' + prox.map(e => '<div class="g-prox-l"><button type="button" class="g-ev g-ev-v" style="--vc:' + gVCor(e.pessoa_id) + '" onclick="gAgendaForm(\'' + e.id + '\')"><b>' + gDM(gDiaLocal(e.inicio)) + ' · ' + gHora(e.inicio) + '–' + gHora(e.fim) + '</b> <em>' + esc(e.nome) + '</em> · ' + esc(G_TIPO_AG[e.tipo] || "") + ' · ' + esc(e.titulo) + (e.cliente ? ' · ' + esc(e.cliente) : '') + (e.local ? '<span>' + esc(e.local) + '</span>' : '') + '</button><button type="button" class="btn-delete g-prox-x" onclick="gAgendaCancelar(\'' + e.id + '\')" aria-label="Excluir compromisso">Excluir</button></div>').join("") + '</div>' : '<div class="rh-vazio">Nenhum compromisso futuro.</div>') + '</div>';
  const kp = '<div class="rhx-kpis g-k2">' + gKpi(gAgEventos.filter(e => gDiaLocal(e.inicio).slice(0, 7) <= mesAtual && gDiaLocal(e.fim).slice(0, 7) >= mesAtual).length, "Compromissos no mês") + gKpi(evDia(hoje).length, "Hoje") + gKpi(prox.filter(e => gDiaLocal(e.inicio) <= gSomaDias(hoje, 7)).length, "Próximos 7 dias") + gKpi(new Set(prox.map(e => e.pessoa_id)).size, "Vendedores com agenda futura") + '</div>';
  const semIni = gAgSem || (hoje.slice(0, 7) === mesAtual ? gSomaDias(hoje, -gDiaSem(hoje)) : ini);
  const dSem = Array.from({ length: 7 }, (_, i) => gSomaDias(semIni, i));
  const corpoSemana = () => {
    const vend = (r.todos && !gAgVendedor ? b.vendedores : ve);
    const lin = vend.map(p => '<div class="gv-r"><span class="gv-av" style="background:' + gVCor(p.id) + '">' + esc(p.name.split(" ").map(x => x[0]).slice(0, 2).join("")) + '</span>' + esc(gPrimeiroNome(p.name)) + '</div>' + dSem.map(d => '<div onclick="gAgendaForm(null,\'' + d + '\')">' + evDia(d).filter(e => e.pessoa_id === p.id).map(e => '<button type="button" class="g-ev g-ev-v" style="--vc:' + gVCor(e.pessoa_id) + '" onclick="event.stopPropagation();gAgendaForm(\'' + e.id + '\')"><b>' + gHora(e.inicio) + '</b> ' + esc(e.titulo) + '</button>').join("") + '</div>').join("")).join("");
    return legenda + '<div class="table-scroll"><div class="gv-tl" style="grid-template-columns:150px repeat(7,minmax(110px,1fr))"><div class="gv-h">Vendedor</div>' + dSem.map(d => '<div class="gv-h' + (d === hoje ? ' hoje' : '') + '">' + ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][gDiaSem(d)] + " " + gDM(d) + '</div>').join("") + lin + '</div></div>';
  };
  const corpoLista = () => {
    const dias2 = []; prox.forEach(e => { const d = gDiaLocal(e.inicio); if (!dias2.includes(d)) dias2.push(d); });
    const mini = '<div class="gv-mini">' + ["D", "S", "T", "Q", "Q", "S", "S"].map(x => '<i>' + x + '</i>').join("") + Array.from({ length: gDiaSem(primeiro) }, () => '<span></span>').join("") + Array.from({ length: new Date(Date.UTC(ano, mes, 0)).getUTCDate() }, (_, i) => { const d = primeiro.slice(0, 8) + String(i + 1).padStart(2, "0"); const tem = gAgEventos.some(e => gDiaLocal(e.inicio) <= d && gDiaLocal(e.fim) >= d); return '<button type="button" class="' + (d === hoje ? "hoje " : "") + (tem ? "tem" : "") + '" onclick="gAgendaForm(null,\'' + d + '\')">' + (i + 1) + '</button>'; }).join("") + '</div>';
    return '<div class="gv-split"><div class="admin-card"><div style="padding:12px"><b>' + G_MESES[mes - 1] + ' ' + ano + '</b>' + mini + '<p class="g-nota">Ponto = dia com compromisso. Clique num dia para lançar.</p></div></div><div class="gv-dias">' + (dias2.slice(0, 20).map(d => '<div class="admin-card"><div style="padding:12px"><b>' + gDia(d) + '</b> <small class="g-nota">' + ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][gDiaSem(d)] + '</small>' + prox.filter(e => gDiaLocal(e.inicio) === d).map(e => '<div class="gv-ln"><span class="gv-av" style="background:' + gVCor(e.pessoa_id) + '">' + esc(e.nome.split(" ").map(x => x[0]).slice(0, 2).join("")) + '</span><button type="button" class="gv-lk" onclick="gAgendaForm(\'' + e.id + '\')"><b>' + esc(e.titulo) + '</b><small>' + esc(e.nome) + ' · ' + gHora(e.inicio) + (e.cliente ? ' · ' + esc(e.cliente) : '') + '</small></button><button type="button" class="btn-delete g-prox-x" onclick="gAgendaCancelar(\'' + e.id + '\')">Excluir</button></div>').join("") + '</div></div>').join("") || '<div class="rh-vazio">Nenhum compromisso futuro.</div>') + '</div></div>';
  };
  const desenhar = () => { const vis = gVisPref("agenda");
    const nav = vis === 1 ? '<span class="rhx-seg"><button type="button" onclick="gAgSemNav(-1)" aria-label="Semana anterior">‹</button><button type="button" onclick="gAgSemNav(0)">Hoje</button><button type="button" onclick="gAgSemNav(1)" aria-label="Próxima semana">›</button></span>'
      : '<span class="rhx-seg"><button type="button" onclick="gAgNav(-1)" aria-label="Mês anterior">‹</button><button type="button" onclick="gAgNav(0)">Hoje</button><button type="button" onclick="gAgNav(1)" aria-label="Próximo mês">›</button></span><input type="month" class="adm-sel" value="' + mesAtual + '" onchange="gAgIr(this.value)" aria-label="Ir para o mês">';
    c.innerHTML = kp + '<div class="admin-card">' + gCabeca("Agenda comercial", gVisBar("agenda", ["Mês", "Semana", "Lista"]) + nav
      + (r.todos ? '<select class="adm-sel" aria-label="Vendedor" onchange="gAgVendedor=this.value;gRecarregar(\'agenda\')">' + gOpts(b.vendedores.map(p => [p.id, p.name]), gAgVendedor, "Todos os vendedores") + '</select>' : "") + gBtn("+ Novo compromisso", "gAgendaForm()", "btn-add"))
      + '<p class="g-nota"><b class="g-mes-t">' + (vis === 1 ? "Semana de " + gDM(semIni) + " a " + gDM(dSem[6]) : G_MESES[mes - 1] + " de " + ano) + '</b> · ' + (r.todos ? "Visão gestor: todos os vendedores. Clique num dia para lançar." : "Você vê a sua agenda. Clique num dia para lançar um compromisso.") + '</p>'
      + (vis === 1 ? corpoSemana() : vis === 2 ? corpoLista() : legenda + '<div class="g-mes"><div class="g-mes-h">' + ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map(n => '<div>' + n + '</div>').join("") + '</div><div class="g-mes-g">' + dias.map(celula).join("") + '</div></div>') + '</div>' + (vis === 0 ? proxHtml : "");
  };
  gRedraw.agenda = desenhar; desenhar();
}
let gAgSem = null;
function gAgSemNav(n) {
  const hoje = gHoje(), base = gAgSem || (gAgMes && gAgMes.slice(0, 7) !== hoje.slice(0, 7) ? gAgMes : hoje);
  const ini = n === 0 ? gSomaDias(hoje, -gDiaSem(hoje)) : gSomaDias(gSomaDias(base, -gDiaSem(base)), n * 7);
  gAgSem = ini; gAgMes = ini.slice(0, 7) + "-01"; gRecarregar("agenda");
}
function gAgIr(v) { if (!v) return; gAgMes = v + "-01"; gAgSem = null; gRecarregar("agenda"); }
function gAgNav(n) {
  const [a, m] = (gAgMes || gHoje().slice(0, 7) + "-01").split("-").map(Number);
  gAgMes = n === 0 ? gHoje().slice(0, 7) + "-01" : new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10); gAgSem = null;
  gRecarregar("agenda");
}
function gAgDia(d) {
  const evs = gAgEventos.filter(e => gDiaLocal(e.inicio) <= d && gDiaLocal(e.fim) >= d);
  rhModalAbrir("Compromissos de " + gDia(d), '<div class="g-lista-dia">' + evs.map(e => '<button type="button" class="g-ev g-ev-' + e.tipo + '" onclick="rhModalFechar();gAgendaForm(\'' + e.id + '\')"><b>' + gHora(e.inicio) + '–' + gHora(e.fim) + '</b> ' + esc(e.titulo) + (e.cliente ? '<span>' + esc(e.cliente) + '</span>' : '') + '<span>' + esc(e.nome) + '</span></button>').join("") + '</div>', "Novo neste dia", async () => { setTimeout(() => gAgendaForm(null, d), 50); });
}
async function gAgendaForm(id, dia) {
  const b = await gBase(), e = id ? gAgEventos.find(x => x.id === id) : {}, d = dia || gHoje(), todos = b.areas.includes("gestao_agenda_todos");
  gParts.ag = (e.participantes || []).map(String);
  const corpo = gGrid(
    gF("titulo", "Título", gIn("titulo", "text", e.titulo, 'maxlength="120"'), true)
    + gF("cliente", "Cliente", gIn("cliente", "text", e.cliente, 'maxlength="120"')) + gF("tipo", "Tipo", gSel("tipo", gOpts(Object.entries(G_TIPO_AG), e.tipo || "visita")))
    + gF("ini", "Início", gIn("ini", "datetime-local", e.inicio ? gParaInput(e.inicio) : d + "T09:00")) + gF("fim", "Fim (pode ser em outro dia)", gIn("fim", "datetime-local", e.fim ? gParaInput(e.fim) : d + "T10:00"))
    + (todos ? gF("pessoa", "Vendedor", gSel("pessoa", gOpts(b.vendedores.map(p => [p.id, p.name]), e.pessoa_id || gAgVendedor || (b.vendedores.some(p => p.id === b.employeeId) ? b.employeeId : ""), "Escolha…")), true) : "")
    + gF("local", "Local ou link", gIn("local", "text", e.local, 'maxlength="160"'), true)
    + gF("part", "Participantes", gPickHtml("ag"), true)
    + gF("obs", "Observação", gIn("obs", "text", e.obs, 'maxlength="400"'), true)
    + (id ? '<div class="g-f full">' + gBtn("Excluir compromisso", "gAgendaCancelar('" + id + "')", "btn-delete") + '</div>' : ""));
  rhModalAbrir(id ? "Editar compromisso" : "Novo compromisso", corpo, "Salvar", async () => {
    const r = await gCall("agenda_salvar", { campos: { id, titulo: gV("titulo"), cliente: gV("cliente"), tipo: gV("tipo"), inicio: gParaIso(gV("ini")), fim: gParaIso(gV("fim")), pessoa_id: gV("pessoa") || undefined, local: gV("local"), obs: gV("obs"), participantes: gParts.ag } });
    gRecarregar("agenda");
  });
  gPickChips("ag");
}
function gAgendaCancelar(id) { if (!confirm("Excluir este compromisso?")) return; rhModalFechar(); gAcao("agenda", () => gCall("agenda_cancelar", { id })); }


// ───────────── Salas de reunião ─────────────
const G_SLOTS = ["08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30"];
let gSalaDia = "", gSalas = null, gSalaSel = null, gArrasta = false, gSalaAviso = null;
const gSlotFim = h => G_SLOTS[G_SLOTS.indexOf(h) + 1] || "18:00";
function gDiasSala() {
  const out = []; let d = gHoje();
  while (out.length < 8) { const w = new Date(d + "T12:00:00Z").getUTCDay(); if (w !== 0 && w !== 6) out.push(d); d = gSomaDias(d, 1); }
  if (gSalaDia && !out.includes(gSalaDia)) out.unshift(gSalaDia);
  return out;
}
const gSlotPassado = h => new Date(gParaIso(gSalaDia + "T" + gSlotFim(h))).getTime() <= Date.now();
function gSlotOcupado(sala, h) {
  const ini = new Date(gParaIso(gSalaDia + "T" + h)).getTime(), fim = new Date(gParaIso(gSalaDia + "T" + gSlotFim(h))).getTime();
  if (fim <= Date.now()) return true;
  if ((gSalas.salas.find(x => x.id === sala) || {}).online) return false;
  return gSalas.reservas.some(r => r.sala_id === sala && new Date(r.inicio).getTime() < fim && new Date(r.fim).getTime() > ini);
}
let gSalaEsc = null;
let gSalaC = null;
function gSalaEscolher(id) { gSalaEsc = id; gSalaSel = null; gParts.sala = []; if (gSalas && gSalaC && gSalaC.isConnected) gSalaDesenhar(gSalaC); else gRecarregar("salas"); }
async function gRenderSalas(c) {
  const b = await gBase();
  if (!gSalaDia) gSalaDia = gHoje();
  const r = await gCall("sala_listar", { de: gParaIso(gSalaDia + "T00:00"), ate: gParaIso(gSomaDias(gSalaDia, 1) + "T00:00") });
  gSalas = r; gSalaSel = null; gParts.sala = []; gSalaC = c; gRedraw.salas = () => gSalaDesenhar(gSalaC);
  gSalaDesenhar(c);
}
function gSalaDesenhar(c) {
  const r = gSalas;
  if (gSalaEsc && !r.salas.find(x => x.id === gSalaEsc)) gSalaEsc = null;
  const s = gSalaEsc ? r.salas.find(x => x.id === gSalaEsc) : null;
  const tiles = r.salas.map(x => '<button type="button" class="rhx-tpl' + (x.id === gSalaEsc ? " on" : "") + '" aria-pressed="' + (x.id === gSalaEsc) + '" onclick="gSalaEscolher(\'' + x.id + '\')"><b>' + esc(x.nome) + '</b><small>' + (x.online ? "Online · link do Teams" : (x.capacidade ? x.capacidade + " lugares" : "Presencial")) + '</small></button>').join("");
  const dias = gDiasSala().map(d => '<button type="button" class="' + (d === gSalaDia ? "on" : "") + '" onclick="gSalaDiaSet(\'' + d + '\')">' + gDM(d) + '</button>').join("");
  const passo2 = s
    ? '<div class="admin-card"><div class="rhx-lbl">Passo 2</div>' + gCabeca("Escolha o dia e o horário · " + esc(s.nome), gBtn("Editar sala", "gSalaForm('" + s.id + "')"))
      + '<div class="g-dias">' + dias + '<input type="date" id="g-dia-in" value="' + gSalaDia + '" onchange="gSalaDiaSet(this.value)" aria-label="Escolher outro dia"></div>'
      + '<div class="g-nota">Clique e arraste nos horários livres para escolher o período.</div>'
      + '<div class="g-slots" data-sala="' + s.id + '">' + (G_SLOTS.filter(h => !gSlotPassado(h)).map(h => '<div class="g-slot' + (gSlotOcupado(s.id, h) ? " busy" : "") + '" data-h="' + h + '" data-sala="' + s.id + '">' + h + '</div>').join("") || '<div class="adm-nome" style="grid-column:1/-1;padding:10px">Sem horários livres neste dia.</div>') + '</div>'
      + '<div class="g-conf" id="g-conf"></div></div>'
    : '<div class="admin-card"><div class="rh-vazio">' + (r.salas.length ? "Escolha uma sala acima para ver os dias e horários." : "Nenhuma sala cadastrada ainda.") + '</div></div>';
  const agora = Date.now(), prox = r.reservas.filter(x => new Date(x.fim).getTime() > agora).sort((x, y) => new Date(x.inicio) - new Date(y.inicio))[0];
  const kp = '<div class="rhx-kpis g-k2">' + gKpi(r.reservas.length, "Reuniões em " + gDM(gSalaDia)) + gKpi(r.salas.length, "Salas ativas") + gKpi(prox ? gHora(prox.inicio) : "—", "Próxima reunião" + (prox ? " · " + (r.salas.find(x => x.id === prox.sala_id) || {}).nome : "")) + gKpi(r.salas.filter(x => !x.online && !G_SLOTS.every(h => gSlotOcupado(x.id, h))).length, "Salas com horário livre") + '</div>';
  const aviso = gSalaAviso ? '<div class="g-aviso ' + gSalaAviso.cls + '">' + esc(gSalaAviso.t) + '</div>' : "";
  const vis = gVisPref("salas"), visBar = gVisBar("salas", ["Reservar", "Agenda do dia", "Lista"]);
  let corpo;
  if (vis === 1) {
    const hs = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"];
    const ms = h => new Date(gParaIso(gSalaDia + "T" + h)).getTime();
    const lin = r.salas.map(x => '<div class="gv-r">' + esc(x.nome) + '</div>' + hs.map(h => { const i = ms(h), f = i + 3600000, rs = r.reservas.filter(y => y.sala_id === x.id && new Date(y.inicio).getTime() < f && new Date(y.fim).getTime() > i);
      if (rs.length) return '<div>' + rs.map(y => '<span class="gv-chip brand" title="' + esc(y.titulo + " · " + y.nome) + '"><b>' + esc(y.titulo) + '</b> ' + gHora(y.inicio) + '</span>').join("") + '</div>';
      return gSlotOcupado(x.id, h) ? '<div class="gv-pass"></div>' : '<div><button type="button" class="gv-livre" onclick="gSalaRapido(\'' + x.id + '\',\'' + h + '\')">livre</button></div>'; }).join("")).join("");
    corpo = '<div class="admin-card">' + gCabeca("Agenda de " + gDia(gSalaDia), visBar + gBtn("+ Nova sala", "gSalaForm()", "btn-edit")) + '<div class="g-dias">' + dias + '<input type="date" value="' + gSalaDia + '" onchange="gSalaDiaSet(this.value)" aria-label="Escolher outro dia"></div>'
      + '<div class="table-scroll"><div class="gv-tl" style="grid-template-columns:170px repeat(10,minmax(86px,1fr))"><div class="gv-h">Sala</div>' + hs.map(h => '<div class="gv-h">' + h + '</div>').join("") + lin + '</div></div><p class="g-nota">Clique em "livre" para abrir a reserva já nesse horário. Cinza = horário que já passou.</p></div>'
      + '<div class="admin-card">' + gCabeca("Reuniões de " + gDia(gSalaDia)) + gSalaLista(r) + '</div>';
  } else if (vis === 2) {
    const [ay, am] = gSalaDia.split("-").map(Number), prim = gSalaDia.slice(0, 8) + "01", nd = new Date(Date.UTC(ay, am, 0)).getUTCDate();
    const mini = '<div class="gv-mini">' + ["D", "S", "T", "Q", "Q", "S", "S"].map(x => '<i>' + x + '</i>').join("") + Array.from({ length: gDiaSem(prim) }, () => '<span></span>').join("") + Array.from({ length: nd }, (_, i) => { const d = prim.slice(0, 8) + String(i + 1).padStart(2, "0"); return '<button type="button" class="' + (d === gSalaDia ? "hoje" : "") + '" onclick="gSalaDiaSet(\'' + d + '\')">' + (i + 1) + '</button>'; }).join("") + '</div>';
    corpo = '<div class="gv-split"><div class="admin-card"><div style="padding:12px"><b>' + G_MESES[am - 1] + ' ' + ay + '</b>' + mini + '</div></div><div class="admin-card">' + gCabeca("Reuniões de " + gDia(gSalaDia), visBar + gBtn("+ Nova reserva", "gVisSet('salas',0)", "btn-add")) + gSalaLista(r) + '</div></div>';
  } else {
    corpo = '<div class="admin-card"><div class="rhx-lbl">Passo 1</div>' + gCabeca("Escolha a sala", visBar + gBtn("+ Nova sala", "gSalaForm()", "btn-edit")) + '<div class="rhx-tpls">' + tiles + '</div></div>'
      + passo2
      + '<div class="admin-card">' + gCabeca("Reuniões de " + gDia(gSalaDia)) + gSalaLista(r) + '</div>';
  }
  c.innerHTML = aviso + kp + corpo;
  gSalaAviso = null;
}
function gSalaRapido(id, h) { gSalaEsc = id; gVisSet("salas", 0); gSalaSel = { sala: id, a: h, b: h }; gSelPintar(); }
function gSalaLista(r) {
  if (!r.reservas.length) return '<div class="rh-vazio">Nenhuma reunião agendada neste dia.</div>';
  const nomeSala = id => (r.salas.find(x => x.id === id) || {}).nome || "—";
  return '<div class="g-reunioes">' + r.reservas.map(x => {
    const ps = (x.participantes || []).map(id => { const p = gBoot.pessoas.find(y => String(y.id) === String(id)); return p ? p.name : null; }).filter(Boolean);
    return '<div class="g-reuniao"><div class="g-reuniao-h"><span class="g-reuniao-sala">' + esc(nomeSala(x.sala_id)) + '</span><b>' + gHora(x.inicio) + ' – ' + gHora(x.fim) + '</b></div>'
      + '<div class="g-reuniao-t">' + esc(x.titulo) + '</div>' + (x.descricao ? '<div class="g-reuniao-d">' + esc(x.descricao) + '</div>' : '')
      + '<div class="adm-nome">Marcada por <b>' + esc(x.nome) + '</b></div>' + (ps.length ? '<div class="g-reuniao-p">' + ps.map(n => '<span class="g-chip">' + esc(n) + '</span>').join('') + '</div>' : '<div class="adm-nome">Sem participantes convidados</div>')
      + '<div class="g-reuniao-b">' + (x.outlook_status === 'created' ? gPill('ok', 'Convite no Outlook') : gPill('mute', 'Sem convite')) + (x.pessoa_id === gBoot.employeeId || gBoot.gestor ? gBtn('Cancelar', "gSalaCancelar('" + x.id + "')", 'btn-delete') : '') + '</div></div>';
  }).join('') + '</div>';
}
function gSalaDiaSet(d) { if (!d) return; gSalaDia = d; gRecarregar("salas"); }
function gSelPintar() {
  const a = gSalaSel ? Math.min(G_SLOTS.indexOf(gSalaSel.a), G_SLOTS.indexOf(gSalaSel.b)) : -1, z = gSalaSel ? Math.max(G_SLOTS.indexOf(gSalaSel.a), G_SLOTS.indexOf(gSalaSel.b)) : -1;
  document.querySelectorAll(".g-slot").forEach(e => { const i = G_SLOTS.indexOf(e.dataset.h); e.classList.toggle("sel", !!gSalaSel && e.dataset.sala === gSalaSel.sala && i >= a && i <= z); });
  const c = document.getElementById("g-conf"); if (!c) return;
  if (!gSalaSel || gArrasta) { c.classList.remove("on"); return; }
  const sala = gSalas.salas.find(x => x.id === gSalaSel.sala), ini = G_SLOTS[a], fim = gSlotFim(G_SLOTS[z]);
  c.innerHTML = '<b>' + esc(sala.nome) + ' · ' + gDia(gSalaDia) + ' · ' + ini + ' às ' + fim + '</b>'
    + gGrid(gF("titulo", "Assunto", gIn("titulo", "text", "", 'maxlength="120" placeholder="Ex.: Reunião de proposta"'), true)
      + gF("desc", "Descrição da reunião (vai no convite)", '<textarea id="gf-desc" rows="3" maxlength="2000" placeholder="Pauta, o que vai rolar, link…"></textarea>', true)
      + gF("part", "Participantes", gPickHtml("sala"), true)
      + gF("img", "Imagem para anexar (opcional)", '<input id="gf-img" type="file" accept="image/*">', true))
    + '<div class="g-nota">Ao fixar, o convite vai para o seu Outlook e o dos participantes.</div>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn-add" onclick="gSalaFixar()">Fixar reserva</button><button type="button" class="btn-edit" onclick="gSelLimpar()">Limpar</button></div><div id="g-msg"></div>';
  c.classList.add("on"); gPickChips("sala");
}
function gSelLimpar() { gSalaSel = null; gSelPintar(); }
async function gSalaFixar() {
  const a = Math.min(G_SLOTS.indexOf(gSalaSel.a), G_SLOTS.indexOf(gSalaSel.b)), z = Math.max(G_SLOTS.indexOf(gSalaSel.a), G_SLOTS.indexOf(gSalaSel.b));
  const titulo = gV("titulo").trim(); const m = document.getElementById("g-msg");
  if (titulo.length < 2) { if (m) { m.textContent = "Informe o assunto da reunião."; m.style.display = "block"; } return; }
  try {
    const f = document.getElementById("gf-img").files[0];
    const imagem_b64 = f ? await gFotoB64(f, 1400, 700000) : null;
    const r = await gCall("sala_reservar", { sala_id: gSalaSel.sala, titulo, descricao: gV("desc"), imagem_b64, pessoa_id: gBoot.employeeId, participantes: gParts.sala, inicio: gParaIso(gSalaDia + "T" + G_SLOTS[a]), fim: gParaIso(gSalaDia + "T" + gSlotFim(G_SLOTS[z])) });
    gSalaAviso = r.calendar === "created" ? { cls: "ok", t: "Reunião agendada. O convite foi enviado ao seu Outlook e aos participantes. Confira na lista abaixo." } : { cls: "warn", t: "Reunião agendada, mas não foi possível enviar o convite do Outlook agora. A reserva está na lista abaixo." };
    gRecarregar("salas");
  } catch (e) { if (m) { m.textContent = e.message; m.style.display = "block"; } }
}
if (!window.__gSalaDrag) {
  window.__gSalaDrag = true;
  document.addEventListener("pointerdown", e => {
    const s = e.target.closest && e.target.closest(".g-slot"); if (!s || s.classList.contains("busy")) return;
    gArrasta = true; gSalaSel = { sala: s.dataset.sala, a: s.dataset.h, b: s.dataset.h }; gSelPintar();
  });
  document.addEventListener("pointermove", e => {
    if (!gArrasta || !gSalaSel) return;
    const el = document.elementFromPoint(e.clientX, e.clientY), s = el && el.closest && el.closest(".g-slot");
    if (!s || s.dataset.sala !== gSalaSel.sala || s.classList.contains("busy")) return;
    const i = G_SLOTS.indexOf(gSalaSel.a), j = G_SLOTS.indexOf(s.dataset.h), lo = Math.min(i, j), hi = Math.max(i, j);
    for (let k = lo; k <= hi; k++) if (gSlotOcupado(gSalaSel.sala, G_SLOTS[k])) return;
    gSalaSel.b = s.dataset.h; gSelPintar();
  });
  document.addEventListener("pointerup", () => { if (gArrasta) { gArrasta = false; gSelPintar(); } });
}
function gSalaForm(id) {
  const s = id ? gSalas.salas.find(x => x.id === id) : {};
  rhModalAbrir(id ? "Editar sala" : "Nova sala", gGrid(gF("nome", "Nome", gIn("nome", "text", s.nome, 'maxlength="60"')) + gF("cap", "Lugares", gIn("cap", "number", s.capacidade, 'min="1"')) + '<div class="g-f full"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="gf-online"' + (s.online ? " checked" : "") + '> Sala online (gera o link do Teams no convite do Outlook)</label></div>'
    + (id ? '<div class="g-f full">' + gBtn("Tirar esta sala da lista", "gSalaDesativar('" + id + "')", "btn-delete") + '</div>' : "")), "Salvar", async () => {
    await gCall("sala_salvar", { campos: { id, nome: gV("nome"), capacidade: gV("cap"), online: document.getElementById("gf-online").checked } }); gRecarregar("salas");
  });
}
function gSalaDesativar(id) { if (!confirm("Tirar esta sala da lista? O histórico fica guardado.")) return; rhModalFechar(); gAcao("salas", () => gCall("sala_desativar", { id })); }
function gSalaCancelar(id) { gAcao("salas", () => gCall("sala_cancelar_reserva", { id }), "Cancelar esta reserva? O convite do Outlook também será apagado."); }

// ───────────── Ponto (somente leitura; virá do sistema de ponto eletrônico) ─────────────
async function gRenderPonto(c) {
  const b = await gBase();
  const r = await gCall("ponto_resumo");
  const neg = r.saldos.filter(s => s.minutos < 0).length, total = r.saldos.reduce((s, x) => s + x.minutos, 0);
  const meu = r.saldos.find(s => s.pessoa_id === b.employeeId);
  const max = Math.max(1, ...r.saldos.map(s => Math.abs(s.minutos)));
  const lin = r.saldos.map(s => '<tr><td><strong>' + esc(s.nome) + '</strong></td><td class="' + (s.minutos < 0 ? "g-neg" : "g-pos") + '">' + gHM(s.minutos) + ' h</td></tr>');
  const ls = r.lancamentos.map(l => '<tr><td>' + gDia(l.data) + '</td><td>' + esc(l.nome) + '</td><td>' + ({ hora_extra: "Hora extra", compensacao: "Compensação", ajuste: "Ajuste" })[l.tipo] + '</td><td class="' + (l.minutos < 0 ? "g-neg" : "g-pos") + '">' + gHM(l.minutos) + ' h</td><td>' + esc(l.obs || "") + '</td></tr>');
  c.innerHTML = '<div class="rhx-kpis">' + (r.gestor ? gKpi(r.saldos.length, "Pessoas com saldo") + gKpi(neg, "Com saldo negativo") + gKpi(gHM(total) + " h", "Saldo total") : gKpi(meu ? gHM(meu.minutos) + " h" : "0:00 h", "Meu saldo") + gKpi(r.lancamentos.length, "Meus apontamentos"))
    + '<div class="rhx-kpi"><b style="font-size:14px">' + gPill("mute", "Aguardando integração") + '</b><small>Os apontamentos virão direto do sistema de ponto.</small></div></div>'
    + (r.gestor && r.saldos.length ? '<div class="admin-card">' + gCabeca("Saldo por pessoa") + '<div style="padding:12px 16px">' + r.saldos.map(s => gBarra(s.nome, gHM(s.minutos) + " h", max, s.minutos < 0 ? "#d93025" : "#1a7f3c", null, Math.abs(s.minutos))).join("") + '</div></div>' : "")
    + '<div class="admin-card">' + gCabeca(r.gestor ? "Banco de horas · visão gestor" : "Meus apontamentos") + (r.gestor ? gTab(["Pessoa", "Saldo"], lin, "Nenhum apontamento ainda.") : "") + '</div>'
    + '<div class="admin-card">' + gCabeca(r.gestor ? "Apontamentos recentes" : "Meu histórico") + gTab(["Data", "Pessoa", "Tipo", "Horas", "Observação"], ls, "Nenhum apontamento ainda.") + '</div>';
}

// ───────────── Como estou hoje (humor diário) ─────────────
const G_FACES = [[1, "😞", "Muito mal", "#d93025"], [2, "🙁", "Mal", "#f08a24"], [3, "😐", "Normal", "#e8b800"], [4, "🙂", "Bem", "#7cb342"], [5, "😄", "Muito bem", "#1a7f3c"]];
let gHumorNivel = 0, gHumorDia = "";
const gFace = n => G_FACES.find(f => f[0] === n) || G_FACES[2];
function gHumorPick(n) { gHumorNivel = n; document.querySelectorAll(".g-face").forEach(e => e.classList.toggle("on", Number(e.dataset.n) === n)); }
const gFaces = () => '<div class="g-faces">' + G_FACES.map(f => '<button type="button" class="g-face" data-n="' + f[0] + '" onclick="gHumorPick(' + f[0] + ')" style="--fc:' + f[3] + '" aria-label="' + f[2] + '"><span>' + f[1] + '</span><small>' + f[2] + '</small></button>').join("") + '</div>';
async function gRenderHumor(c) {
  const b = await gBase();
  const meu = b.areas.includes("gestao_humor") && b.employeeId ? await gCall("humor_meu") : null;
  if (b.gestor && !gHumorDia) gHumorDia = gHoje();
  const rel = b.gestor ? await gCall("humor_relatorio", { dia: gHumorDia }) : null;
  gHumorNivel = 0;
  let html = "";
  if (meu) {
    const hojeR = meu.historico.find(h => h.data === meu.hoje);
    const tira = meu.historico.slice().reverse().map(h => '<span class="g-dot" style="background:' + gFace(h.nivel)[3] + '" title="' + gDia(h.data) + ': ' + gFace(h.nivel)[2] + '">' + gFace(h.nivel)[1] + '</span>').join("");
    html += '<div class="admin-card">' + gCabeca("Como você está se sentindo hoje?") + '<div style="padding:14px 16px">' + (hojeR ? '<p class="g-nota">Hoje você marcou <b>' + gFace(hojeR.nivel)[2] + '</b>. Pode mudar até o fim do dia.</p>' : '<p class="g-nota">Um toque por dia. O comentário é opcional e só o RH vê.</p>') + gFaces()
      + '<div class="g-f" style="margin:12px 0"><label for="gf-hcom">Quer contar mais? (opcional)</label>' + gIn("hcom", "text", hojeR ? hojeR.comentario : "", 'maxlength="400" placeholder="Só o RH vê"') + '</div>'
      + gBtn(hojeR ? "Atualizar" : "Registrar", "gHumorEnviar()", "btn-add") + '<div id="g-msg" class="g-nota"></div>'
      + (tira ? '<h4 class="g-h" style="margin-top:16px">Seus últimos dias</h4><div class="g-tira">' + tira + '</div>' : "") + '</div></div>';
  }
  if (rel) {
    const reg = rel.registros.filter(x => x.data === rel.dia), dist = [1, 2, 3, 4, 5].map(n => ({ n, q: reg.filter(x => x.nivel === n).length }));
    const media = reg.length ? (reg.reduce((s, x) => s + x.nivel, 0) / reg.length) : null;
    let linhas = reg; if (gFA && gFA.tipo === "baixo") linhas = reg.filter(x => x.nivel <= 2);
    const porDia = {}; rel.registros.forEach(x => { (porDia[x.data] = porDia[x.data] || []).push(x.nivel); });
    const serie = Object.keys(porDia).sort().map(d => ({ d, m: porDia[d].reduce((s, n) => s + n, 0) / porDia[d].length, q: porDia[d].length }));
    const barras = serie.map(p => '<div class="g-col" title="' + gDia(p.d) + ': média ' + p.m.toFixed(1).replace(".", ",") + ' (' + p.q + ' resp.)"><div style="height:' + Math.round(p.m / 5 * 100) + '%;background:' + gFace(Math.round(p.m))[3] + '"></div><small>' + gDM(p.d) + '</small></div>').join("");
    html += '<div class="rhx-kpis">' + gKpi(reg.length + " de " + rel.ativos, "Responderam no dia") + gKpi(media == null ? "—" : media.toFixed(1).replace(".", ","), "Humor médio") + gKpi(reg.filter(x => x.nivel <= 2).length, "Abaixo de 3") + gKpi(reg.filter(x => x.comentario).length, "Com comentário") + '</div>'
      + '<div class="g-duas"><div class="admin-card">' + gCabeca("Como o time está") + '<div style="padding:12px 16px">' + dist.map(x => gBarra(gFace(x.n)[1] + " " + gFace(x.n)[2], x.q, Math.max(1, ...dist.map(y => y.q)), gFace(x.n)[3])).join("") + '</div></div>'
      + '<div class="admin-card">' + gCabeca("Média diária · últimos 30 dias") + '<div class="g-cols">' + (barras || '<div class="rh-vazio">Sem respostas ainda.</div>') + '</div></div></div>'
      + '<div class="admin-card">' + gCabeca("Relatório do dia · RH", '<input type="date" class="adm-sel" value="' + rel.dia + '" max="' + gHoje() + '" onchange="gHumorDia=this.value;gRecarregar(\'humor\')" aria-label="Dia do relatório">') + gChipFiltro("humor")
      + gTab(["Pessoa", "Área", "Humor", "Comentário"], linhas.map(x => '<tr><td><strong>' + esc(x.nome) + '</strong></td><td>' + esc(x.dep || "—") + '</td><td><span class="g-pill" style="background:' + gFace(x.nivel)[3] + '22;color:' + gFace(x.nivel)[3] + '">' + gFace(x.nivel)[1] + " " + gFace(x.nivel)[2] + '</span></td><td>' + esc(x.comentario || "") + '</td></tr>'), "Ninguém respondeu neste dia.") + '</div>'
      + '<div class="admin-card">' + gCabeca("Registrar por um técnico") + '<div style="padding:14px 16px"><p class="g-nota">Para quem não usa o portal (técnicos): marque como a pessoa disse que está hoje.</p>' + gF("hpes", "Pessoa", gSel("hpes", gPessoasOpts(b, "", "Escolha…"))) + '<div style="height:10px"></div>' + (meu ? "" : gFaces()) + (meu ? '<p class="g-nota">Escolha a carinha acima, selecione a pessoa e clique em registrar.</p>' : "") + gBtn("Registrar para a pessoa", "gHumorEnviar(true)", "btn-edit") + '</div></div>';
  }
  c.innerHTML = html || '<div class="admin-card"><div class="rh-vazio">Seu usuário ainda não está ligado a um cadastro de pessoa.</div></div>';
  const hr = meu && meu.historico.find(h => h.data === meu.hoje); if (hr) gHumorPick(hr.nivel);
}
async function gHumorEnviar(outro) {
  const m = document.getElementById("g-msg");
  if (!gHumorNivel) { alert("Escolha uma carinha."); return; }
  const pessoa = outro ? gV("hpes") : "";
  if (outro && !pessoa) { alert("Escolha a pessoa."); return; }
  try { await gCall("humor_registrar", { nivel: gHumorNivel, comentario: outro ? "" : gV("hcom"), pessoa_id: pessoa || undefined }); gRecarregar("humor"); }
  catch (e) { if (m) m.textContent = e.message; else alert(e.message); }
}

// ───────────── Documentos e certificados ─────────────
let gDocs = null;
const G_TIPOS_DOC = ["NR-10", "NR-35", "NR-12", "ASO", "Certificado", "Outro"];
function gValDoc(d, hoje) {
  if (!d.validade) return { cls: "mute", t: "Sem validade", n: null };
  const n = gDiasEntre(hoje, d.validade);
  return n < 0 ? { cls: "bad", t: "Vencido", n } : n <= 30 ? { cls: "warn", t: "Vencendo", n } : { cls: "ok", t: "Válido", n };
}
async function gRenderDocs(c) {
  const [b, r] = await Promise.all([gBase(), gCall("docs_listar")]);
  gDocs = r;
  const est = r.docs.map(d => gValDoc(d, r.hoje));
  const venc = est.filter(e => e.cls === "bad").length, vend = est.filter(e => e.cls === "warn").length, pend = r.docs.filter(d => !d.validado).length;
  let lista = r.docs;
  if (gFA && gFA.tipo === "venc") lista = r.docs.filter((d, i) => ["bad", "warn"].includes(est[i].cls));
  if (gFA && gFA.tipo === "pend") lista = r.docs.filter(d => !d.validado);
  const lin = lista.map(d => {
    const e = gValDoc(d, r.hoje);
    return '<tr><td><strong>' + esc(d.nome) + '</strong></td><td>' + esc(d.tipo) + '</td><td>' + esc(d.titulo || "—") + '</td><td>' + (d.emissao ? gDia(d.emissao) : "—") + '</td><td>' + (d.validade ? gDia(d.validade) : "—") + '</td><td>' + gPill(e.cls, e.t) + (e.n != null && e.n >= 0 && e.n <= 30 ? '<div class="adm-nome">em ' + e.n + ' dias</div>' : '') + '</td>'
      + '<td>' + gPill(d.validado ? "ok" : "warn", d.validado ? "Validado" : "Pendente") + (d.validado && d.validado_por ? '<div class="adm-nome">' + esc(d.validado_por) + '</div>' : '') + '</td>'
      + '<td>' + (d.tem_arquivo ? gBtn("Abrir", "gDocAbrir('" + d.id + "')") : '<span class="adm-nome">sem arquivo</span>') + ' ' + gBtn(d.validado ? "Desfazer" : "Validar", "gDocValidar('" + d.id + "'," + (!d.validado) + ")", d.validado ? "btn-edit" : "btn-add") + ' ' + gBtn("Excluir", "gDocCancelar('" + d.id + "')", "btn-delete") + '</td></tr>';
  });
  c.innerHTML = '<div class="rhx-kpis">' + gKpi(r.docs.length, "Documentos") + gKpi(venc, "Vencidos") + gKpi(vend, "Vencem em 30 dias") + gKpi(pend, "Aguardando validação") + '</div>'
    + '<div class="admin-card">' + gCabeca("Documentos e certificados dos técnicos", gBtn("+ Documento", "gDocForm()", "btn-add")) + gChipFiltro("docs_cert")
    + '<p class="g-nota">NR-10, NR-35, ASO e certificados. O RH valida cada documento; o alerta aparece 30 dias antes do vencimento.</p>'
    + gTab(["Pessoa", "Tipo", "Descrição", "Emissão", "Validade", "Situação", "Validação", ""], lin, "Nenhum documento lançado.") + '</div>';
}
function gDocForm() {
  const b = gBoot, r = gDocs;
  rhModalAbrir("Novo documento", gGrid(
    gF("pessoa", "Pessoa", gSel("pessoa", gOpts(r.tecnicos.map(p => [p.id, p.name + (p.department_name ? " · " + p.department_name : "")]), "", "Escolha…")), true)
    + gF("tipo", "Tipo", gSel("tipo", gOpts(G_TIPOS_DOC.map(t => [t, t]), "NR-10"))) + gF("titulo", "Descrição", gIn("titulo", "text", "", 'maxlength="120" placeholder="Ex.: NR-10 básico, reciclagem"'))
    + gF("emissao", "Emissão", gIn("emissao", "date", "")) + gF("validade", "Validade", gIn("validade", "date", ""))
    + gF("arq", "Arquivo (PDF ou foto)", '<input id="gf-arq" type="file" accept="application/pdf,image/*">', true)), "Salvar", async () => {
    if (!gV("pessoa")) throw new Error("Escolha a pessoa.");
    const arquivo_b64 = await gArquivoB64(document.getElementById("gf-arq").files[0], 1500000);
    await gCall("docs_salvar", { pessoa_id: gV("pessoa"), tipo: gV("tipo"), titulo: gV("titulo"), emissao: gV("emissao"), validade: gV("validade"), arquivo_b64 });
    gRecarregar("docs_cert");
  });
}
function gDocAbrir(id) { gAbrirArquivo(() => gCall("docs_url", { id })); }
function gDocValidar(id, validado) { gAcao("docs_cert", () => gCall("docs_validar", { id, validado }), validado ? "Confirmar que o documento foi conferido e está válido?" : null); }
function gDocCancelar(id) { gAcao("docs_cert", () => gCall("docs_cancelar", { id }), "Excluir este documento da lista?"); }



// ───────────── Água e energia (MOCKUP: dados de exemplo, ainda sem leitura real) ─────────────
async function gRenderConsumo(c) {
  const meses = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const agua = [118, 124, 131, 120, 115, 109, 112, 126, 134, 141, 138, 129];
  const luz = [5420, 5610, 5980, 5730, 5390, 5150, 5260, 5840, 6120, 6480, 6350, 5990];
  const colunas = (arr, cor, un) => { const mx = Math.max(...arr), mn = Math.min(...arr); return '<div class="g-cols">' + arr.map((v, i) => '<div class="g-col" title="' + meses[i] + ': ' + v.toLocaleString("pt-BR") + ' ' + un + '"><div style="height:' + Math.round(25 + (v - mn) / (mx - mn || 1) * 75) + '%;background:' + cor + '"></div><small>' + meses[i] + '</small></div>').join("") + '</div>'; };
  const gasta = (rot, n, tot, cor) => '<div class="g-rank"><span>' + esc(rot) + '</span><div class="g-rank-b"><i style="width:' + Math.round(n / tot * 100) + '%;background:' + cor + '"></i></div><b>' + Math.round(n / tot * 100) + '%</b></div>';
  const topAgua = [["Produção e testes de equipamentos", 46], ["Banheiros e vestiários", 28], ["Copa e limpeza", 14], ["Jardim e lavagem de carros", 12]];
  const topLuz = [["Ar-condicionado", 38], ["Máquinas e bancadas de teste", 31], ["Iluminação", 14], ["Escritório (computadores)", 11], ["Outros", 6]];
  const cx = 68;
  c.innerHTML = '<div class="g-aviso warn">Tela de exemplo. Os números abaixo são fictícios, só para validar o desenho. A leitura real (hidrômetro, medidor de energia ou lançamento da conta) será ligada depois que você aprovar.</div>'
    + '<div class="g-grid">'
    + '<div class="g-kpi ok"><span class="g-kpi-n">129 m³</span><span class="g-kpi-t">Água no mês</span><small>−6,5% vs mês anterior</small></div>'
    + '<div class="g-kpi warn"><span class="g-kpi-n">5.990 kWh</span><span class="g-kpi-t">Energia no mês</span><small>−5,7% vs mês anterior</small></div>'
    + '<div class="g-kpi"><span class="g-kpi-n">R$ 9.870</span><span class="g-kpi-t">Custo estimado do mês</span><small>água R$ 1.480 · energia R$ 8.390</small></div>'
    + '<div class="g-kpi"><span class="g-kpi-n">' + cx + '%</span><span class="g-kpi-t">Caixa d\'água</span><small>≈ 6.800 L de 10.000 L</small></div></div>'
    + '<div class="g-grid g-2">'
    + '<div class="admin-card">' + gCabeca("Consumo de água por mês (m³)") + colunas(agua, "#4f8ef7", "m³") + '</div>'
    + '<div class="admin-card">' + gCabeca("Consumo de energia por mês (kWh)") + colunas(luz, "#f0a43a", "kWh") + '</div></div>'
    + '<div class="g-grid g-2">'
    + '<div class="admin-card">' + gCabeca("O que mais gasta água") + '<div style="padding:8px 16px 14px">' + topAgua.map((x, i) => gasta(x[0], x[1], 100, ["#4f8ef7", "#6aa5fa", "#93bdfb", "#bcd6fc"][i])).join("") + '</div></div>'
    + '<div class="admin-card">' + gCabeca("O que mais gasta energia") + '<div style="padding:8px 16px 14px">' + topLuz.map((x, i) => gasta(x[0], x[1], 100, ["#e8892b", "#f0a43a", "#f4bb6a", "#f8d193", "#fbe3bd"][i])).join("") + '</div></div></div>'
    + '<div class="admin-card">' + gCabeca("Nível da caixa d\'água (últimos 7 dias)") + '<div class="g-cols" style="height:110px">' + [82, 74, 61, 90, 77, 70, cx].map((v, i) => '<div class="g-col" style="max-width:48px"><div style="height:' + v + '%;background:' + (v < 65 ? "#d95c4a" : "#4f8ef7") + '"></div><small>' + ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Hoje"][i] + '</small></div>').join("") + '</div>'
    + '<div class="adm-nome" style="padding:0 16px 14px">Alerta previsto: abaixo de 30% (caixa) ou consumo 15% acima da média dos últimos 3 meses.</div></div>';
}
