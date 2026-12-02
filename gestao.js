// ── Gestão: viagens, carros, agenda comercial, salas de reunião e banco de horas (ponto) ──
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
function gRecarregar(key) { rhAbrirAba(key); }
async function gAcao(key, fn, confirmar) {
  if (confirmar && !confirm(confirmar)) return;
  try { await fn(); gRecarregar(key); } catch (e) { alert(e.message); }
}
function gCabeca(titulo, botoes) { return '<div class="admin-card-h"><span>' + titulo + '</span><span style="display:flex;gap:8px;flex-wrap:wrap">' + (botoes || "") + '</span></div>'; }
const gBtn = (txt, fn, cls) => '<button type="button" class="' + (cls || "btn-edit") + '" onclick="' + fn + '">' + txt + '</button>';
const gKpi = (n, t) => '<div class="rhx-kpi"><b>' + n + '</b><small>' + esc(t) + '</small></div>';
const gPill = (cls, t) => '<span class="g-pill ' + cls + '">' + esc(t) + '</span>';
const gTab = (cols, linhas, vazio) => linhas.length ? '<div class="table-scroll"><table class="admin-table"><thead><tr>' + cols.map(c => '<th>' + c + '</th>').join("") + '</tr></thead><tbody>' + linhas.join("") + '</tbody></table></div>' : '<div class="rh-vazio">' + esc(vazio) + '</div>';

function gestaoAbrir(key, c) {
  const fn = { viagens: gRenderViagens, carros: gRenderCarros, agenda: gRenderAgenda, salas: gRenderSalas, ponto: gRenderPonto }[key];
  return fn(c);
}

// ───────────── Viagens ─────────────
let gViagens = [], gHojeV = "";
function gAlertaViagem(v) {
  if (v.passagem_comprada_em) {
    const d = gDiasEntre(v.passagem_comprada_em, v.data_ida);
    return d >= 15 ? { cls: "ok", t: "Comprada com " + d + " dias" } : { cls: "bad", t: "Comprada com só " + Math.max(d, 0) + " dias" };
  }
  const d = gDiasEntre(gHojeV, v.data_ida);
  if (d < 0) return { cls: "mute", t: "Passagem não registrada" };
  if (d < 15) return { cls: "bad", t: "Sem passagem · ida em " + d + " dias" };
  return { cls: "warn", t: "Não comprada · " + (d - 15) + " dias para o prazo" };
}
async function gRenderViagens(c) {
  const [b, r] = await Promise.all([gBase(), gCall("viagem_listar")]);
  gViagens = r.viagens; gHojeV = r.hoje;
  const fut = gViagens.filter(v => v.data_ida >= gHojeV);
  const bad = fut.filter(v => gAlertaViagem(v).cls === "bad").length;
  const semP = fut.filter(v => !v.passagem_comprada_em).length;
  const gasto = gViagens.reduce((s, v) => s + Number(v.passagem_valor || 0) + Number(v.hotel_valor || 0) + Number(v.carro_valor || 0), 0);
  const lin = gViagens.map(v => {
    const a = gAlertaViagem(v);
    return '<tr><td><strong>' + esc(v.nome) + '</strong></td><td>' + esc(v.destino) + (v.motivo ? '<div class="adm-nome">' + esc(v.motivo) + '</div>' : '') + '</td><td>' + gDia(v.data_ida) + (v.data_volta ? ' a ' + gDia(v.data_volta) : '') + '</td>'
      + '<td>' + gPill(a.cls, a.t) + '<div class="adm-nome">' + (v.passagem_comprada_em ? 'Compra em ' + gDia(v.passagem_comprada_em) + ' · ' + gMoney(v.passagem_valor) : '') + '</div></td>'
      + '<td>' + (v.hotel_nome ? esc(v.hotel_nome) + '<div class="adm-nome">' + gDM(v.hotel_checkin) + ' a ' + gDM(v.hotel_checkout) + ' · ' + gMoney(v.hotel_valor) + '</div>' : '<span class="adm-nome">—</span>') + '</td>'
      + '<td>' + (v.carro_locadora ? esc(v.carro_locadora) + '<div class="adm-nome">' + gDM(v.carro_retirada) + ' a ' + gDM(v.carro_devolucao) + ' · ' + gMoney(v.carro_valor) + '</div>' : '<span class="adm-nome">—</span>') + '</td>'
      + '<td>' + gBtn("Editar", "gViagemForm('" + v.id + "')") + ' ' + gBtn("Cancelar", "gViagemCancelar('" + v.id + "')", "btn-delete") + '</td></tr>';
  });
  c.innerHTML = '<div class="rhx-kpis">' + gKpi(fut.length, "Próximas viagens") + gKpi(bad, "Passagem fora dos 15 dias") + gKpi(semP, "Sem passagem registrada") + gKpi(gMoney(gasto), "Total lançado") + '</div>'
    + '<div class="admin-card">' + gCabeca("Viagens", gBtn("+ Nova viagem", "gViagemForm()", "btn-add")) + '<p class="g-nota">Verde: passagem comprada com 15 dias ou mais de antecedência. Vermelho: menos de 15 dias.</p>'
    + gTab(["Pessoa", "Destino", "Datas", "Passagem", "Hotel", "Carro", ""], lin, "Nenhuma viagem lançada.") + '</div>';
}
async function gViagemForm(id) {
  const b = await gBase(), v = id ? gViagens.find(x => x.id === id) : {};
  const corpo = gGrid(
    gF("pessoa", "Quem viaja", gSel("pessoa", gPessoasOpts(b, v.pessoa_id, "Escolha…")))
    + gF("destino", "Destino", gIn("destino", "text", v.destino, 'maxlength="120"'))
    + gF("motivo", "Motivo", gIn("motivo", "text", v.motivo, 'maxlength="200"'), true)
    + gF("ida", "Ida", gIn("ida", "date", v.data_ida)) + gF("volta", "Volta", gIn("volta", "date", v.data_volta))
    + '<h4 class="g-h full">Passagem</h4>'
    + gF("pcomp", "Comprada em", gIn("pcomp", "date", v.passagem_comprada_em)) + gF("pval", "Valor (R$)", gIn("pval", "text", v.passagem_valor, 'inputmode="decimal"'))
    + gF("pobs", "Companhia / localizador", gIn("pobs", "text", v.passagem_obs, 'maxlength="200"'), true)
    + '<h4 class="g-h full">Hotel</h4>'
    + gF("hnome", "Hotel", gIn("hnome", "text", v.hotel_nome, 'maxlength="120"'), true) + gF("hin", "Check-in", gIn("hin", "date", v.hotel_checkin)) + gF("hout", "Check-out", gIn("hout", "date", v.hotel_checkout)) + gF("hval", "Valor (R$)", gIn("hval", "text", v.hotel_valor, 'inputmode="decimal"'))
    + '<h4 class="g-h full">Carro alugado</h4>'
    + gF("cloc", "Locadora", gIn("cloc", "text", v.carro_locadora, 'maxlength="120"'), true) + gF("cret", "Retirada", gIn("cret", "date", v.carro_retirada)) + gF("cdev", "Devolução", gIn("cdev", "date", v.carro_devolucao)) + gF("cval", "Valor (R$)", gIn("cval", "text", v.carro_valor, 'inputmode="decimal"')));
  rhModalAbrir(id ? "Editar viagem" : "Nova viagem", corpo, "Salvar", async () => {
    await gCall("viagem_salvar", { campos: { id, pessoa_id: gV("pessoa"), destino: gV("destino"), motivo: gV("motivo"), data_ida: gV("ida"), data_volta: gV("volta"), passagem_comprada_em: gV("pcomp"), passagem_valor: gV("pval"), passagem_obs: gV("pobs"), hotel_nome: gV("hnome"), hotel_checkin: gV("hin"), hotel_checkout: gV("hout"), hotel_valor: gV("hval"), carro_locadora: gV("cloc"), carro_retirada: gV("cret"), carro_devolucao: gV("cdev"), carro_valor: gV("cval") } });
    gRecarregar("viagens");
  });
}
function gViagemCancelar(id) { gAcao("viagens", () => gCall("viagem_cancelar", { id }), "Cancelar esta viagem?"); }

// ───────────── Carros ─────────────
let gCarros = null;
const G_TIPO_CARRO = { combustao: "Combustão", eletrico: "Elétrico", hibrido: "Híbrido" };
const G_TIPO_REG = { manutencao: "Manutenção", carregamento: "Carregamento", combustivel: "Combustível" };
async function gRenderCarros(c) {
  const [b, r] = await Promise.all([gBase(), gCall("carro_listar")]);
  gCarros = r;
  const agora = r.agora;
  const status = v => {
    const rs = r.reservas.filter(x => x.veiculo_id === v.id);
    const uso = rs.find(x => x.inicio <= agora && x.fim >= agora);
    if (uso) return gPill("bad", "Em uso: " + uso.nome + " até " + gDH(uso.fim));
    const prox = rs.find(x => x.inicio > agora);
    return gPill("ok", "Livre") + (prox ? '<div class="adm-nome">Próxima: ' + esc(prox.nome) + ' em ' + gDH(prox.inicio) + '</div>' : "");
  };
  const cards = r.veiculos.map(v => '<div class="g-card"><div class="g-card-t"><strong>' + esc(v.placa) + '</strong>' + gPill("mute", G_TIPO_CARRO[v.tipo]) + '</div><div>' + esc(v.modelo) + '</div>'
    + '<div class="adm-nome">' + (v.responsavel ? 'Usuário alocado: ' + esc(v.responsavel) : 'Sem usuário alocado') + '</div><div>' + status(v) + '</div>'
    + '<div class="g-card-b">' + gBtn("Reservar", "gCarroReservar('" + v.id + "')") + gBtn("Alocar", "gCarroAlocar('" + v.id + "')") + gBtn("Lançar nota", "gCarroRegistro('" + v.id + "')") + gBtn("Editar", "gCarroForm('" + v.id + "')") + '</div></div>').join("");
  const nomeCarro = id => { const v = r.veiculos.find(x => x.id === id); return v ? v.placa : "—"; };
  const linR = r.reservas.filter(x => x.fim >= agora).map(x => '<tr><td><strong>' + esc(nomeCarro(x.veiculo_id)) + '</strong></td><td>' + esc(x.nome) + '</td><td>' + gDH(x.inicio) + ' até ' + gDH(x.fim) + '</td><td>' + esc(x.motivo || "") + '</td><td>' + gBtn("Cancelar", "gCarroCancelarReserva('" + x.id + "')", "btn-delete") + '</td></tr>');
  const linG = r.registros.map(x => '<tr><td>' + gDia(x.data) + '</td><td><strong>' + esc(nomeCarro(x.veiculo_id)) + '</strong></td><td>' + G_TIPO_REG[x.tipo] + '</td><td>' + esc(x.nome || "—") + '</td><td>' + gMoney(x.valor) + '</td><td>' + (x.km != null ? x.km.toLocaleString("pt-BR") + " km" : "—") + '</td><td>' + (x.quantidade != null ? Number(x.quantidade).toLocaleString("pt-BR") + (x.tipo === "carregamento" ? " kWh" : x.tipo === "combustivel" ? " L" : "") : "—") + '</td><td>' + esc(x.descricao || "") + '</td><td>' + (x.tem_nota ? gBtn("Ver foto", "gCarroNota('" + x.id + "')") : '<span class="adm-nome">sem foto</span>') + ' ' + gBtn("Cancelar", "gCarroCancelarRegistro('" + x.id + "')", "btn-delete") + '</td></tr>');
  c.innerHTML = '<div class="admin-card">' + gCabeca("Carros da empresa", gBtn("+ Novo carro", "gCarroForm()", "btn-add")) + (cards ? '<div class="g-cards">' + cards + '</div>' : '<div class="rh-vazio">Nenhum carro cadastrado. Use "+ Novo carro".</div>') + '</div>'
    + '<div class="admin-card">' + gCabeca("Reservas") + gTab(["Carro", "Quem", "Período", "Motivo", ""], linR, "Nenhuma reserva futura.") + '</div>'
    + '<div class="admin-card">' + gCabeca("Manutenção, carregamento e combustível") + gTab(["Data", "Carro", "Tipo", "Quem", "Valor", "Km", "Qtd.", "Descrição", ""], linG, "Nenhum lançamento ainda.") + '</div>';
}
function gCarroForm(id) {
  const v = id ? gCarros.veiculos.find(x => x.id === id) : {};
  rhModalAbrir(id ? "Editar carro" : "Novo carro", gGrid(
    gF("placa", "Placa", gIn("placa", "text", v.placa, 'maxlength="10" style="text-transform:uppercase"')) + gF("modelo", "Modelo", gIn("modelo", "text", v.modelo, 'maxlength="80"'))
    + gF("tipo", "Tipo", gSel("tipo", gOpts(Object.entries(G_TIPO_CARRO), v.tipo || "combustao"))) + gF("obs", "Observação", gIn("obs", "text", v.obs, 'maxlength="200"'))
    + (id ? '<div class="g-f full">' + gBtn("Tirar este carro da lista", "gCarroDesativar('" + id + "')", "btn-delete") + '</div>' : "")), "Salvar", async () => {
    await gCall("carro_salvar", { campos: { id, placa: gV("placa"), modelo: gV("modelo"), tipo: gV("tipo"), obs: gV("obs") } });
    gRecarregar("carros");
  });
}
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
    gF("pessoa", "Quem vai usar", gSel("pessoa", gPessoasOpts(b, b.employeeId, "Escolha…")), true)
    + gF("ini", "Retirada", gIn("ini", "datetime-local", hoje + "T08:00")) + gF("fim", "Devolução", gIn("fim", "datetime-local", hoje + "T18:00"))
    + gF("motivo", "Motivo", gIn("motivo", "text", "", 'maxlength="200"'), true)), "Reservar", async () => {
    await gCall("carro_reservar", { veiculo_id: id, pessoa_id: gV("pessoa"), inicio: gParaIso(gV("ini")), fim: gParaIso(gV("fim")), motivo: gV("motivo") }); gRecarregar("carros");
  });
}
function gCarroCancelarReserva(id) { gAcao("carros", () => gCall("carro_cancelar_reserva", { id }), "Cancelar esta reserva?"); }
function gCarroCancelarRegistro(id) { gAcao("carros", () => gCall("carro_registro_cancelar", { id }), "Cancelar este lançamento?"); }
async function gCarroNota(id) { try { const r = await gCall("carro_nota_url", { id }); window.open(r.url, "_blank", "noopener"); } catch (e) { alert(e.message); } }
function gFotoB64(file) {
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.naturalWidth, h = img.naturalHeight; const m = Math.max(w, h), k = m > 1600 ? 1600 / m : 1; w = Math.round(w * k); h = Math.round(h * k);
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.getContext("2d").drawImage(img, 0, 0, w, h);
      let q = 0.85, b64 = "";
      for (let i = 0; i < 6; i++) { b64 = cv.toDataURL("image/jpeg", q).split(",")[1]; if (b64.length * 0.75 < 850000) break; q -= 0.12; }
      b64.length * 0.75 < 900000 ? ok(b64) : no(new Error("Foto grande demais."));
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error("Não foi possível ler a foto. Use uma imagem JPEG ou PNG.")); };
    img.src = url;
  });
}
async function gCarroRegistro(id) {
  const b = await gBase(), v = gCarros.veiculos.find(x => x.id === id);
  const tipos = Object.entries(G_TIPO_REG).filter(([k]) => !(k === "carregamento" && v.tipo === "combustao") && !(k === "combustivel" && v.tipo === "eletrico"));
  rhModalAbrir("Lançar nota · " + v.placa, gGrid(
    gF("tipo", "O que foi", gSel("tipo", gOpts(tipos, tipos[0][0]))) + gF("data", "Data", gIn("data", "date", gHoje()))
    + gF("valor", "Valor (R$)", gIn("valor", "text", "", 'inputmode="decimal"')) + gF("km", "Km do painel", gIn("km", "number", "", 'min="0" inputmode="numeric"'))
    + gF("qtd", "Litros ou kWh", gIn("qtd", "text", "", 'inputmode="decimal"')) + gF("pessoa", "Quem lançou", gSel("pessoa", gPessoasOpts(b, b.employeeId, "—")))
    + gF("desc", "Descrição", gIn("desc", "text", "", 'maxlength="200" placeholder="Posto, oficina, serviço"'), true)
    + gF("foto", "Foto da nota", '<input id="gf-foto" type="file" accept="image/*">', true)), "Salvar", async () => {
    const f = document.getElementById("gf-foto").files[0];
    const nota_b64 = f ? await gFotoB64(f) : null;
    await gCall("carro_registro_criar", { veiculo_id: id, tipo: gV("tipo"), data: gV("data"), valor: gV("valor"), km: gV("km"), quantidade: gV("qtd"), pessoa_id: gV("pessoa"), descricao: gV("desc"), nota_b64 });
    gRecarregar("carros");
  });
}

// ───────────── Agenda comercial ─────────────
let gAgSemana = null, gAgVendedor = "", gAgEventos = [];
const G_TIPO_AG = { visita: "Visita", reuniao: "Reunião", ligacao: "Ligação", feira: "Feira", outro: "Outro" };
const gSegunda = iso => { const d = new Date(iso + "T12:00:00Z"), w = (d.getUTCDay() + 6) % 7; return gSomaDias(iso, -w); };
async function gRenderAgenda(c) {
  const b = await gBase();
  if (!gAgSemana) gAgSemana = gSegunda(gHoje());
  const de = gParaIso(gAgSemana + "T00:00"), ate = gParaIso(gSomaDias(gAgSemana, 7) + "T00:00");
  const r = await gCall("agenda_listar", { de, ate, pessoa_id: gAgVendedor || undefined });
  gAgEventos = r.eventos;
  const hoje = gHoje(), dias = [];
  for (let i = 0; i < 7; i++) dias.push(gSomaDias(gAgSemana, i));
  const NOMES = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const col = (d, i) => {
    const evs = gAgEventos.filter(e => gParaInput(e.inicio).slice(0, 10) <= d && gParaInput(e.fim).slice(0, 10) >= d);
    return '<div class="g-dia' + (d === hoje ? " hoje" : "") + '"><div class="g-dia-t">' + NOMES[i] + " " + gDM(d) + '</div>' + (evs.length ? evs.map(e => '<button type="button" class="g-ev g-ev-' + e.tipo + '" onclick="gAgendaForm(\'' + e.id + '\')"><b>' + gHora(e.inicio) + '</b> ' + esc(e.titulo) + (e.cliente ? '<span>' + esc(e.cliente) + '</span>' : '') + (r.todos ? '<span>' + esc(e.nome) + '</span>' : '') + '</button>').join("") : '<div class="adm-nome">Livre</div>') + '</div>';
  };
  c.innerHTML = '<div class="admin-card">' + gCabeca("Agenda comercial", '<span class="rhx-seg"><button type="button" onclick="gAgNav(-7)" aria-label="Semana anterior">‹</button><button type="button" onclick="gAgNav(0)">Hoje</button><button type="button" onclick="gAgNav(7)" aria-label="Próxima semana">›</button></span>'
    + (r.todos ? '<select class="adm-sel" aria-label="Vendedor" onchange="gAgVendedor=this.value;gRecarregar(\'agenda\')">' + gPessoasOpts(b, gAgVendedor, "Todos os vendedores") + '</select>' : "") + gBtn("+ Novo compromisso", "gAgendaForm()", "btn-add"))
    + '<p class="g-nota">Semana de ' + gDia(gAgSemana) + ' a ' + gDia(gSomaDias(gAgSemana, 6)) + (r.todos ? "" : ". Você vê apenas a sua agenda.") + '</p><div class="g-semana">' + dias.map(col).join("") + '</div></div>';
}
function gAgNav(n) { gAgSemana = n === 0 ? gSegunda(gHoje()) : gSomaDias(gAgSemana, n); gRecarregar("agenda"); }
async function gAgendaForm(id) {
  const b = await gBase(), e = id ? gAgEventos.find(x => x.id === id) : {}, hoje = gHoje(), todos = b.areas.includes("gestao_agenda_todos");
  const corpo = gGrid(
    gF("titulo", "Título", gIn("titulo", "text", e.titulo, 'maxlength="120"'), true)
    + gF("cliente", "Cliente", gIn("cliente", "text", e.cliente, 'maxlength="120"')) + gF("tipo", "Tipo", gSel("tipo", gOpts(Object.entries(G_TIPO_AG), e.tipo || "visita")))
    + gF("ini", "Início", gIn("ini", "datetime-local", e.inicio ? gParaInput(e.inicio) : hoje + "T09:00")) + gF("fim", "Fim", gIn("fim", "datetime-local", e.fim ? gParaInput(e.fim) : hoje + "T10:00"))
    + (todos ? gF("pessoa", "Vendedor", gSel("pessoa", gPessoasOpts(b, e.pessoa_id || b.employeeId, "Escolha…")), true) : "")
    + gF("local", "Local ou link", gIn("local", "text", e.local, 'maxlength="160"'), true) + gF("obs", "Observação", gIn("obs", "text", e.obs, 'maxlength="400"'), true)
    + (id ? '<div class="g-f full">' + gBtn("Cancelar este compromisso", "gAgendaCancelar('" + id + "')", "btn-delete") + '</div>' : ""));
  rhModalAbrir(id ? "Editar compromisso" : "Novo compromisso", corpo, "Salvar", async () => {
    await gCall("agenda_salvar", { campos: { id, titulo: gV("titulo"), cliente: gV("cliente"), tipo: gV("tipo"), inicio: gParaIso(gV("ini")), fim: gParaIso(gV("fim")), pessoa_id: gV("pessoa") || undefined, local: gV("local"), obs: gV("obs") } });
    gRecarregar("agenda");
  });
}
function gAgendaCancelar(id) { if (!confirm("Cancelar este compromisso?")) return; rhModalFechar(); gAcao("agenda", () => gCall("agenda_cancelar", { id })); }

// ───────────── Salas de reunião ─────────────
const G_SLOTS = ["08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30"];
let gSalaDia = "", gSalas = null, gSalaSel = null, gArrasta = false, gSalaConv = [];
const gSlotFim = h => G_SLOTS[G_SLOTS.indexOf(h) + 1] || "18:00";
function gDiasSala() {
  const out = []; let d = gHoje();
  while (out.length < 8) { const w = new Date(d + "T12:00:00Z").getUTCDay(); if (w !== 0 && w !== 6) out.push(d); d = gSomaDias(d, 1); }
  if (gSalaDia && !out.includes(gSalaDia)) out.unshift(gSalaDia);
  return out;
}
function gSlotOcupado(sala, h) {
  const ini = new Date(gParaIso(gSalaDia + "T" + h)).getTime(), fim = new Date(gParaIso(gSalaDia + "T" + gSlotFim(h))).getTime();
  if (fim <= Date.now()) return true;
  return gSalas.reservas.some(r => r.sala_id === sala && new Date(r.inicio).getTime() < fim && new Date(r.fim).getTime() > ini);
}
async function gRenderSalas(c) {
  const b = await gBase();
  if (!gSalaDia) gSalaDia = gHoje();
  const r = await gCall("sala_listar", { de: gParaIso(gSalaDia + "T00:00"), ate: gParaIso(gSomaDias(gSalaDia, 1) + "T00:00") });
  gSalas = r; gSalaSel = null; gSalaConv = [];
  const dias = gDiasSala().map(d => '<button type="button" class="' + (d === gSalaDia ? "on" : "") + '" onclick="gSalaDiaSet(\'' + d + '\')">' + gDM(d) + '</button>').join("");
  const cards = r.salas.map(s => {
    const rs = r.reservas.filter(x => x.sala_id === s.id);
    return '<div class="g-sala"><div class="g-sala-h"><h3>' + esc(s.nome) + '</h3>' + (s.capacidade ? gPill("mute", s.capacidade + " lugares") : "") + '</div>'
      + '<div class="g-nota">Clique e arraste nos horários livres para escolher o período.</div>'
      + '<div class="g-slots" data-sala="' + s.id + '">' + G_SLOTS.map(h => '<div class="g-slot' + (gSlotOcupado(s.id, h) ? " busy" : "") + '" data-h="' + h + '" data-sala="' + s.id + '">' + h + '</div>').join("") + '</div>'
      + (rs.length ? '<div class="g-sala-res">' + rs.map(x => '<div class="g-res"><div><b>' + gHora(x.inicio) + '–' + gHora(x.fim) + '</b> ' + esc(x.titulo) + '<div class="adm-nome">' + esc(x.nome) + '</div></div>' + gBtn("Cancelar", "gSalaCancelar('" + x.id + "')", "btn-delete") + '</div>').join("") + '</div>' : "")
      + '<div class="g-card-b">' + gBtn("Editar sala", "gSalaForm('" + s.id + "')") + '</div></div>';
  }).join("");
  c.innerHTML = '<div class="admin-card">' + gCabeca("Reserva de sala", gBtn("+ Nova sala", "gSalaForm()", "btn-edit"))
    + '<div class="g-dias">' + dias + '<input type="date" id="g-dia-in" value="' + gSalaDia + '" onchange="gSalaDiaSet(this.value)" aria-label="Escolher outro dia"></div>'
    + (cards ? '<div class="g-salas">' + cards + '</div>' : '<div class="rh-vazio">Nenhuma sala cadastrada ainda.</div>')
    + '<div class="g-conf" id="g-conf"></div></div>';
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
      + gF("part", "Participantes", '<div class="g-chips" id="g-chips"></div>' + gSel0("g-part-sel"), true))
    + '<div class="g-nota">Ao fixar, o convite vai para o seu Outlook e o dos participantes.</div>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn-add" onclick="gSalaFixar()">Fixar reserva</button><button type="button" class="btn-edit" onclick="gSelLimpar()">Limpar</button></div><div id="g-msg"></div>';
  c.classList.add("on"); gChipsPintar();
}
function gSel0(id) { const b = gBoot; return '<select id="' + id + '" onchange="gPartAdd(this.value);this.value=\'\'">' + gPessoasOpts(b, "", "+ adicionar participante") + '</select>'; }
function gPartAdd(v) { if (v && !gSalaConv.includes(v)) gSalaConv.push(v); gChipsPintar(); }
function gPartDel(v) { gSalaConv = gSalaConv.filter(x => x !== v); gChipsPintar(); }
function gChipsPintar() {
  const e = document.getElementById("g-chips"); if (!e) return;
  e.innerHTML = gSalaConv.map(id => { const p = gBoot.pessoas.find(x => String(x.id) === String(id)); return '<span class="g-chip">' + esc(p ? p.name : id) + '<button type="button" onclick="gPartDel(\'' + id + '\')" aria-label="Remover">✕</button></span>'; }).join("");
}
function gSelLimpar() { gSalaSel = null; gSelPintar(); }
async function gSalaFixar() {
  const a = Math.min(G_SLOTS.indexOf(gSalaSel.a), G_SLOTS.indexOf(gSalaSel.b)), z = Math.max(G_SLOTS.indexOf(gSalaSel.a), G_SLOTS.indexOf(gSalaSel.b));
  const titulo = gV("titulo").trim(); const m = document.getElementById("g-msg");
  if (titulo.length < 2) { if (m) { m.textContent = "Informe o assunto da reunião."; m.style.display = "block"; } return; }
  try {
    const r = await gCall("sala_reservar", { sala_id: gSalaSel.sala, titulo, pessoa_id: gBoot.employeeId, participantes: gSalaConv, inicio: gParaIso(gSalaDia + "T" + G_SLOTS[a]), fim: gParaIso(gSalaDia + "T" + gSlotFim(G_SLOTS[z])) });
    await gRecarregar("salas");
    setTimeout(() => alert(r.calendar === "created" ? "Reserva fixada e convite enviado pelo Outlook." : "Reserva fixada. Não foi possível enviar o convite do Outlook agora."), 50);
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
  rhModalAbrir(id ? "Editar sala" : "Nova sala", gGrid(gF("nome", "Nome", gIn("nome", "text", s.nome, 'maxlength="60"')) + gF("cap", "Lugares", gIn("cap", "number", s.capacidade, 'min="1"'))
    + (id ? '<div class="g-f full">' + gBtn("Tirar esta sala da lista", "gSalaDesativar('" + id + "')", "btn-delete") + '</div>' : "")), "Salvar", async () => {
    await gCall("sala_salvar", { campos: { id, nome: gV("nome"), capacidade: gV("cap") } }); gRecarregar("salas");
  });
}
function gSalaDesativar(id) { if (!confirm("Tirar esta sala da lista? O histórico fica guardado.")) return; rhModalFechar(); gAcao("salas", () => gCall("sala_desativar", { id })); }
function gSalaCancelar(id) { gAcao("salas", () => gCall("sala_cancelar_reserva", { id }), "Cancelar esta reserva? O convite do Outlook também será apagado."); }

// ───────────── Ponto e banco de horas ─────────────
async function gRenderPonto(c) {
  await gBase();
  const r = await gCall("ponto_resumo");
  const lin = r.saldos.map(s => '<tr><td><strong>' + esc(s.nome) + '</strong></td><td class="' + (s.minutos < 0 ? "g-neg" : "g-pos") + '">' + gHM(s.minutos) + ' h</td></tr>');
  const ls = r.lancamentos.map(l => '<tr><td>' + gDia(l.data) + '</td><td>' + esc(l.nome) + '</td><td>' + ({ hora_extra: "Hora extra", compensacao: "Compensação", ajuste: "Ajuste" })[l.tipo] + '</td><td class="' + (l.minutos < 0 ? "g-neg" : "g-pos") + '">' + gHM(l.minutos) + ' h</td><td>' + esc(l.obs || "") + '</td><td>' + gBtn("Cancelar", "gPontoCancelar('" + l.id + "')", "btn-delete") + '</td></tr>');
  c.innerHTML = '<div class="admin-card">' + gCabeca("Banco de horas", gBtn("+ Lançar horas", "gPontoForm()", "btn-add")) + '<p class="g-nota">Lançamento manual por enquanto. A leitura automática do ponto eletrônico entra quando o sistema de ponto for integrado.</p>' + gTab(["Pessoa", "Saldo"], lin, "Nenhum lançamento ainda.") + '</div>'
    + '<div class="admin-card">' + gCabeca("Lançamentos recentes") + gTab(["Data", "Pessoa", "Tipo", "Horas", "Observação", ""], ls, "Nenhum lançamento ainda.") + '</div>';
}
async function gPontoForm() {
  const b = await gBase();
  rhModalAbrir("Lançar horas", gGrid(
    gF("pessoa", "Pessoa", gSel("pessoa", gPessoasOpts(b, "", "Escolha…")), true) + gF("data", "Dia", gIn("data", "date", gHoje()))
    + gF("tipo", "Tipo", gSel("tipo", gOpts([["hora_extra", "Hora extra (soma)"], ["compensacao", "Compensação (desconta)"], ["ajuste", "Ajuste (use − para descontar)"]], "hora_extra")))
    + gF("hm", "Tempo (h:mm)", gIn("hm", "text", "", 'placeholder="1:30"')) + gF("obs", "Observação", gIn("obs", "text", "", 'maxlength="200"'))), "Salvar", async () => {
    const t = gV("hm").trim(), m = /^(-|−)?(\d{1,2})(?::(\d{2}))?$/.exec(t);
    if (!m) throw new Error("Informe o tempo no formato h:mm, por exemplo 1:30.");
    const min = (m[1] ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0));
    await gCall("ponto_lancar", { pessoa_id: gV("pessoa"), data: gV("data"), tipo: gV("tipo"), minutos: min, obs: gV("obs") }); gRecarregar("ponto");
  });
}
function gPontoCancelar(id) { gAcao("ponto", () => gCall("ponto_cancelar", { id }), "Cancelar este lançamento?"); }
