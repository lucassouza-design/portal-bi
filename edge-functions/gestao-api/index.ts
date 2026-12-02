// Edge Function: gestao-api  (Portal BI > Gestão: viagens, carros, agenda comercial, salas, ponto/banco de horas)
// Autenticação: JWT da portal-auth (mesmo JWT_SECRET). Autorização: usuario_areas (gestao_*).
// Dados só via service_role; tabelas gestao_* têm RLS sem policies.
// Deploy: supabase functions deploy gestao-api --no-verify-jwt
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://igsoruvlyvydocdfatde.supabase.co";
const SERVICE = Deno.env.get("SERVICE_ROLE") ?? "";
const JWT_SECRET = Deno.env.get("JWT_SECRET") ?? "";
const supabase = createClient(SUPABASE_URL, SERVICE);
const BUCKET = "gestao-notas";

const ALLOWED_ORIGINS = new Set(["https://portal.bi.mcpack.com.br", "https://lucassouza-design.github.io"]);
function cors(req: Request) {
  const o = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(o) ? o : "https://portal.bi.mcpack.com.br",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    "Vary": "Origin",
  };
}
const ok = (d: object, h: Record<string, string>) => new Response(JSON.stringify({ ok: true, ...d }), { headers: h });
const err = (m: string, h: Record<string, string>, s = 400) => new Response(JSON.stringify({ ok: false, error: m }), { status: s, headers: h });
class Erro extends Error { constructor(m: string, public status = 400) { super(m); } }

async function verifyJWT(token: string): Promise<any | null> {
  try {
    const [h, b, s] = token.split(".");
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(JWT_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const sig = Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    if (!(await crypto.subtle.verify("HMAC", key, sig, new TextEncoder().encode(`${h}.${b}`)))) return null;
    const pl = JSON.parse(atob(b.replace(/-/g, "+").replace(/_/g, "/")));
    return pl.exp < Math.floor(Date.now() / 1000) ? null : pl;
  } catch { return null; }
}
type Ctx = { id: number; username: string; employeeId: number | null; areas: Set<string> };
async function contexto(req: Request): Promise<Ctx | null> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
  const pl = token ? await verifyJWT(token) : null;
  if (!pl) return null;
  const { data: u } = await supabase.from("usuarios_portal").select("id, username, ativo, odoo_employee_id").eq("id", pl.uid).maybeSingle();
  if (!u || !u.ativo) return null;
  const { data: a } = await supabase.from("usuario_areas").select("area_key").eq("usuario_id", u.id);
  return { id: u.id, username: u.username, employeeId: u.odoo_employee_id, areas: new Set((a ?? []).map((x: any) => x.area_key)) };
}

// ── validações ──
const txt = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const orNull = (v: unknown, max = 200) => txt(v, max) || null;
const data = (v: unknown, obrig = false): string | null => {
  const s = txt(v, 10);
  if (!s) { if (obrig) throw new Erro("Informe a data."); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(new Date(s + "T00:00:00Z").getTime())) throw new Erro("Data inválida.");
  return s;
};
const instante = (v: unknown, rotulo: string): string => {
  const d = new Date(String(v ?? ""));
  if (isNaN(d.getTime())) throw new Erro(rotulo + " inválido.");
  return d.toISOString();
};
const valor = (v: unknown): number | null => {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number(String(v).replace(",", "."));
  if (!isFinite(n) || n < 0 || n > 9_999_999) throw new Erro("Valor inválido.");
  return Math.round(n * 100) / 100;
};
const inteiro = (v: unknown, rotulo: string): number => { const n = Number(v); if (!Number.isInteger(n)) throw new Erro(rotulo + " inválido."); return n; };
const nomes = async (ids: (number | null | undefined)[]) => {
  const m = new Map<number, string>();
  const u = [...new Set(ids.filter((x): x is number => !!x))];
  if (!u.length) return m;
  const { data: r } = await supabase.from("odoo_hr_employee").select("id, name").in("id", u);
  (r ?? []).forEach((x: any) => m.set(x.id, x.name));
  return m;
};
async function pessoaExiste(id: number) {
  const { data: p } = await supabase.from("odoo_hr_employee").select("id").eq("id", id).maybeSingle();
  if (!p) throw new Erro("Pessoa não encontrada.", 404);
}

// ── Microsoft Graph: convite do Outlook (best-effort: nunca derruba a reserva) ──
// Usa os mesmos secrets da massagem-api (MS_MASSAGEM_*), permissão de aplicativo Calendars.ReadWrite.
async function graphToken(): Promise<string | null> {
  const t = Deno.env.get("MS_MASSAGEM_TENANT_ID"), cid = Deno.env.get("MS_MASSAGEM_CLIENT_ID"), sec = Deno.env.get("MS_MASSAGEM_CLIENT_SECRET");
  if (!t || !cid || !sec) return null;
  const r = await fetch("https://login.microsoftonline.com/" + encodeURIComponent(t) + "/oauth2/v2.0/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: cid, client_secret: sec, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }) });
  if (!r.ok) return null;
  return (await r.json()).access_token ?? null;
}
async function criarConvite(organizador: string, titulo: string, sala: string, ini: string, fim: string, convidados: { email: string; nome: string }[]): Promise<{ status: "created" | "failed" | "skipped"; id?: string }> {
  try {
    const tk = await graphToken(); if (!tk || !organizador.includes("@")) return { status: "skipped" };
    const r = await fetch("https://graph.microsoft.com/v1.0/users/" + encodeURIComponent(organizador) + "/events", {
      method: "POST", headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: titulo, location: { displayName: sala },
        body: { contentType: "text", content: "Reunião na " + sala + ". Reserva feita pelo Portal BI MCPack." },
        start: { dateTime: ini.slice(0, 19), timeZone: "UTC" }, end: { dateTime: fim.slice(0, 19), timeZone: "UTC" },
        attendees: convidados.map((x) => ({ emailAddress: { address: x.email, name: x.nome }, type: "required" })),
        isReminderOn: true, reminderMinutesBeforeStart: 15, showAs: "busy",
      }),
    });
    if (!r.ok) { console.error("graph create", r.status, await r.text()); return { status: "failed" }; }
    const j = await r.json(); return j.id ? { status: "created", id: j.id } : { status: "failed" };
  } catch { return { status: "failed" }; }
}
async function apagarConvite(organizador: string, id: string): Promise<boolean> {
  try {
    const tk = await graphToken(); if (!tk) return false;
    const r = await fetch("https://graph.microsoft.com/v1.0/users/" + encodeURIComponent(organizador) + "/events/" + encodeURIComponent(id), { method: "DELETE", headers: { Authorization: "Bearer " + tk } });
    return r.ok || r.status === 404;
  } catch { return false; }
}
const emailDe = async (id: number): Promise<{ email: string; nome: string } | null> => {
  const { data } = await supabase.from("odoo_hr_employee").select("name, work_email").eq("id", id).maybeSingle();
  const e = String(data?.work_email ?? "").trim().toLowerCase();
  return e.includes("@") ? { email: e, nome: data?.name ?? e } : null;
};

Deno.serve(async (req) => {
  const H = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: H });
  if (!JWT_SECRET || !SERVICE) return err("Serviço mal configurado.", H, 500);
  try {
    const c = await contexto(req);
    if (!c) return err("Não autenticado", H, 401);
    const b = await req.json();
    const area = (k: string) => { if (!c.areas.has(k)) throw new Erro("Sem permissão", 403); };
    const audit = (acao: string, entidade: string, id: string, detalhes?: object) =>
      supabase.from("rh_auditoria").insert({ usuario: c.username, acao, entidade, entidade_id: id, detalhes: detalhes ?? null });

    switch (b.action) {
      // ── comum ──
      case "bootstrap": {
        const areas = [...c.areas].filter((a) => a.startsWith("gestao_"));
        if (!areas.length) throw new Erro("Sem permissão", 403);
        const { data: ps } = await supabase.from("odoo_hr_employee").select("id, name").eq("active", true).order("name");
        return ok({ areas, employeeId: c.employeeId, pessoas: ps ?? [] }, H);
      }

      // ── viagens ──
      case "viagem_listar": {
        area("gestao_viagens");
        const { data: vs } = await supabase.from("gestao_viagens").select("*").eq("cancelada", false).order("data_ida", { ascending: false }).limit(300);
        const nm = await nomes((vs ?? []).map((v: any) => v.pessoa_id));
        return ok({ hoje: new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10), viagens: (vs ?? []).map((v: any) => ({ ...v, nome: nm.get(v.pessoa_id) ?? "—" })) }, H);
      }
      case "viagem_salvar": {
        area("gestao_viagens");
        const cp = b.campos ?? {};
        const pessoa = inteiro(cp.pessoa_id, "Pessoa"); await pessoaExiste(pessoa);
        const destino = txt(cp.destino, 120); if (destino.length < 2) throw new Erro("Informe o destino.");
        const row = {
          pessoa_id: pessoa, destino, motivo: orNull(cp.motivo),
          data_ida: data(cp.data_ida, true), data_volta: data(cp.data_volta),
          passagem_comprada_em: data(cp.passagem_comprada_em), passagem_valor: valor(cp.passagem_valor), passagem_obs: orNull(cp.passagem_obs),
          hotel_nome: orNull(cp.hotel_nome, 120), hotel_checkin: data(cp.hotel_checkin), hotel_checkout: data(cp.hotel_checkout), hotel_valor: valor(cp.hotel_valor),
          carro_locadora: orNull(cp.carro_locadora, 120), carro_retirada: data(cp.carro_retirada), carro_devolucao: data(cp.carro_devolucao), carro_valor: valor(cp.carro_valor),
        };
        if (row.data_volta && row.data_volta < row.data_ida!) throw new Erro("A volta não pode ser antes da ida.");
        if (row.hotel_checkin && row.hotel_checkout && row.hotel_checkout < row.hotel_checkin) throw new Erro("Check-out antes do check-in.");
        if (row.carro_retirada && row.carro_devolucao && row.carro_devolucao < row.carro_retirada) throw new Erro("Devolução antes da retirada.");
        if (cp.id) {
          const { error } = await supabase.from("gestao_viagens").update(row).eq("id", String(cp.id)).eq("cancelada", false);
          if (error) throw new Erro(error.message, 500);
          await audit("editar_viagem", "viagem", String(cp.id));
        } else {
          const { data: n, error } = await supabase.from("gestao_viagens").insert({ ...row, criado_por: c.username }).select("id").single();
          if (error) throw new Erro(error.message, 500);
          await audit("criar_viagem", "viagem", n.id, { destino });
        }
        return ok({}, H);
      }
      case "viagem_cancelar": {
        area("gestao_viagens");
        await supabase.from("gestao_viagens").update({ cancelada: true }).eq("id", String(b.id));
        await audit("cancelar_viagem", "viagem", String(b.id));
        return ok({}, H);
      }

      // ── carros ──
      case "carro_listar": {
        area("gestao_carros");
        const de = new Date(Date.now() - 2 * 86400_000).toISOString();
        const [{ data: vs }, { data: rs }, { data: rg }] = await Promise.all([
          supabase.from("gestao_veiculos").select("*").eq("ativo", true).order("modelo"),
          supabase.from("gestao_veiculo_reservas").select("*").eq("cancelada", false).gte("fim", de).order("inicio").limit(300),
          supabase.from("gestao_veiculo_registros").select("*").eq("cancelado", false).order("data", { ascending: false }).order("criado_em", { ascending: false }).limit(150),
        ]);
        const nm = await nomes([...(vs ?? []).map((v: any) => v.responsavel_pessoa_id), ...(rs ?? []).map((r: any) => r.pessoa_id), ...(rg ?? []).map((r: any) => r.pessoa_id)]);
        const nome = (id: number | null) => (id ? nm.get(id) ?? "—" : null);
        return ok({
          agora: new Date().toISOString(),
          veiculos: (vs ?? []).map((v: any) => ({ ...v, responsavel: nome(v.responsavel_pessoa_id) })),
          reservas: (rs ?? []).map((r: any) => ({ ...r, nome: nome(r.pessoa_id) })),
          registros: (rg ?? []).map((r: any) => ({ ...r, nome: nome(r.pessoa_id), tem_nota: !!r.nota_path, nota_path: undefined })),
        }, H);
      }
      case "carro_salvar": {
        area("gestao_carros");
        const cp = b.campos ?? {};
        const placa = txt(cp.placa, 10).toUpperCase().replace(/[^A-Z0-9-]/g, "");
        const modelo = txt(cp.modelo, 80);
        if (placa.length < 6) throw new Erro("Informe a placa.");
        if (modelo.length < 2) throw new Erro("Informe o modelo.");
        const tipo = ["combustao", "eletrico", "hibrido"].includes(cp.tipo) ? cp.tipo : "combustao";
        const row = { placa, modelo, tipo, obs: orNull(cp.obs) };
        const { error } = cp.id
          ? await supabase.from("gestao_veiculos").update(row).eq("id", String(cp.id))
          : await supabase.from("gestao_veiculos").insert(row);
        if (error) throw new Erro((error as any).code === "23505" ? "Já existe um carro com esta placa." : error.message, (error as any).code === "23505" ? 409 : 500);
        await audit(cp.id ? "editar_carro" : "criar_carro", "carro", String(cp.id ?? placa));
        return ok({}, H);
      }
      case "carro_desativar": {
        area("gestao_carros");
        await supabase.from("gestao_veiculos").update({ ativo: false }).eq("id", String(b.id));
        await audit("desativar_carro", "carro", String(b.id));
        return ok({}, H);
      }
      case "carro_alocar": {
        area("gestao_carros");
        let p: number | null = null;
        if (b.pessoa_id !== null && b.pessoa_id !== "" && b.pessoa_id !== undefined) { p = inteiro(b.pessoa_id, "Pessoa"); await pessoaExiste(p); }
        await supabase.from("gestao_veiculos").update({ responsavel_pessoa_id: p }).eq("id", String(b.veiculo_id));
        await audit("alocar_carro", "carro", String(b.veiculo_id), { pessoa_id: p });
        return ok({}, H);
      }
      case "carro_reservar": {
        area("gestao_carros");
        const pessoa = b.pessoa_id ? inteiro(b.pessoa_id, "Pessoa") : c.employeeId;
        if (!pessoa) throw new Erro("Escolha quem vai usar o carro.");
        await pessoaExiste(pessoa);
        const ini = instante(b.inicio, "Início"), fim = instante(b.fim, "Fim");
        if (fim <= ini) throw new Erro("O fim precisa ser depois do início.");
        const { data: v } = await supabase.from("gestao_veiculos").select("id").eq("id", String(b.veiculo_id)).eq("ativo", true).maybeSingle();
        if (!v) throw new Erro("Carro não encontrado.", 404);
        const { data: choque } = await supabase.from("gestao_veiculo_reservas").select("id").eq("veiculo_id", v.id).eq("cancelada", false).lt("inicio", fim).gt("fim", ini).limit(1);
        if (choque && choque.length) throw new Erro("Este carro já está reservado nesse período.", 409);
        const { data: n, error } = await supabase.from("gestao_veiculo_reservas").insert({ veiculo_id: v.id, pessoa_id: pessoa, inicio: ini, fim, motivo: orNull(b.motivo), criado_por: c.username }).select("id").single();
        if (error) throw new Erro(error.message, 500);
        await audit("reservar_carro", "carro", n.id);
        return ok({}, H);
      }
      case "carro_cancelar_reserva": {
        area("gestao_carros");
        await supabase.from("gestao_veiculo_reservas").update({ cancelada: true }).eq("id", String(b.id));
        await audit("cancelar_reserva_carro", "carro", String(b.id));
        return ok({}, H);
      }
      case "carro_registro_criar": {
        area("gestao_carros");
        const { data: v } = await supabase.from("gestao_veiculos").select("id, tipo").eq("id", String(b.veiculo_id)).eq("ativo", true).maybeSingle();
        if (!v) throw new Erro("Carro não encontrado.", 404);
        const tipo = String(b.tipo);
        if (!["manutencao", "carregamento", "combustivel"].includes(tipo)) throw new Erro("Tipo inválido.");
        if (tipo === "carregamento" && v.tipo === "combustao") throw new Erro("Este carro é a combustão; use combustível.");
        if (tipo === "combustivel" && v.tipo === "eletrico") throw new Erro("Este carro é elétrico; use carregamento.");
        const pessoa = b.pessoa_id ? inteiro(b.pessoa_id, "Pessoa") : c.employeeId;
        if (pessoa) await pessoaExiste(pessoa);
        let nota: string | null = null;
        if (b.nota_b64) {
          let bytes: Uint8Array;
          try { bytes = Uint8Array.from(atob(String(b.nota_b64)), (x) => x.charCodeAt(0)); } catch { throw new Erro("Foto inválida."); }
          if (bytes.length < 200 || bytes.length > 900_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Erro("Envie uma foto JPEG de até 900 KB.");
          nota = `notas/${v.id}/${crypto.randomUUID()}.jpg`;
          const up = await supabase.storage.from(BUCKET).upload(nota, bytes, { contentType: "image/jpeg" });
          if (up.error) throw new Erro(up.error.message, 500);
        }
        const km = b.km === "" || b.km == null ? null : inteiro(b.km, "Km");
        const { data: n, error } = await supabase.from("gestao_veiculo_registros").insert({
          veiculo_id: v.id, pessoa_id: pessoa, tipo, data: data(b.data, true), valor: valor(b.valor), km,
          quantidade: valor(b.quantidade), descricao: orNull(b.descricao), nota_path: nota, criado_por: c.username,
        }).select("id").single();
        if (error) { if (nota) await supabase.storage.from(BUCKET).remove([nota]); throw new Erro(error.message, 500); }
        await audit("lancar_carro_" + tipo, "carro", n.id);
        return ok({}, H);
      }
      case "carro_registro_cancelar": {
        area("gestao_carros");
        await supabase.from("gestao_veiculo_registros").update({ cancelado: true }).eq("id", String(b.id));
        await audit("cancelar_registro_carro", "carro", String(b.id));
        return ok({}, H);
      }
      case "carro_nota_url": {
        area("gestao_carros");
        const { data: r } = await supabase.from("gestao_veiculo_registros").select("nota_path").eq("id", String(b.id)).maybeSingle();
        if (!r?.nota_path) throw new Erro("Sem foto.", 404);
        const { data: s, error } = await supabase.storage.from(BUCKET).createSignedUrl(r.nota_path, 120);
        if (error) throw new Erro(error.message, 500);
        return ok({ url: s.signedUrl }, H);
      }

      // ── agenda comercial ──
      case "agenda_listar": {
        area("gestao_agenda");
        const todos = c.areas.has("gestao_agenda_todos");
        const de = instante(b.de, "Início"), ate = instante(b.ate, "Fim");
        let q = supabase.from("gestao_agenda_eventos").select("*").eq("cancelado", false).lt("inicio", ate).gte("fim", de).order("inicio").limit(500);
        if (!todos) { if (!c.employeeId) return ok({ todos, eventos: [] }, H); q = q.eq("pessoa_id", c.employeeId); }
        else if (b.pessoa_id) q = q.eq("pessoa_id", inteiro(b.pessoa_id, "Pessoa"));
        const { data: es } = await q;
        const nm = await nomes((es ?? []).map((e: any) => e.pessoa_id));
        return ok({ todos, eventos: (es ?? []).map((e: any) => ({ ...e, nome: nm.get(e.pessoa_id) ?? "—" })) }, H);
      }
      case "agenda_salvar": {
        area("gestao_agenda");
        const todos = c.areas.has("gestao_agenda_todos");
        const cp = b.campos ?? {};
        const pessoa = todos && cp.pessoa_id ? inteiro(cp.pessoa_id, "Vendedor") : c.employeeId;
        if (!pessoa) throw new Erro("Seu usuário não está ligado a um cadastro de pessoa.");
        await pessoaExiste(pessoa);
        const titulo = txt(cp.titulo, 120); if (titulo.length < 2) throw new Erro("Informe o título.");
        const ini = instante(cp.inicio, "Início"), fim = instante(cp.fim, "Fim");
        if (fim < ini) throw new Erro("O fim não pode ser antes do início.");
        const tipo = ["visita", "reuniao", "ligacao", "feira", "outro"].includes(cp.tipo) ? cp.tipo : "visita";
        const row = { pessoa_id: pessoa, titulo, cliente: orNull(cp.cliente, 120), tipo, inicio: ini, fim, local: orNull(cp.local, 160), obs: orNull(cp.obs, 400) };
        if (cp.id) {
          let q = supabase.from("gestao_agenda_eventos").update(row).eq("id", String(cp.id)).eq("cancelado", false);
          if (!todos) q = q.eq("pessoa_id", c.employeeId!);
          const { error } = await q; if (error) throw new Erro(error.message, 500);
        } else {
          const { error } = await supabase.from("gestao_agenda_eventos").insert({ ...row, criado_por: c.username });
          if (error) throw new Erro(error.message, 500);
        }
        return ok({}, H);
      }
      case "agenda_cancelar": {
        area("gestao_agenda");
        let q = supabase.from("gestao_agenda_eventos").update({ cancelado: true }).eq("id", String(b.id));
        if (!c.areas.has("gestao_agenda_todos")) q = q.eq("pessoa_id", c.employeeId ?? -1);
        await q;
        return ok({}, H);
      }

      // ── salas ──
      case "sala_listar": {
        area("gestao_salas");
        const de = instante(b.de, "Início"), ate = instante(b.ate, "Fim");
        const [{ data: ss }, { data: rs }] = await Promise.all([
          supabase.from("gestao_salas").select("*").eq("ativo", true).order("nome"),
          supabase.from("gestao_sala_reservas").select("*").eq("cancelada", false).lt("inicio", ate).gte("fim", de).order("inicio").limit(500),
        ]);
        const nm = await nomes((rs ?? []).map((r: any) => r.pessoa_id));
        return ok({ salas: ss ?? [], reservas: (rs ?? []).map((r: any) => ({ ...r, nome: nm.get(r.pessoa_id) ?? "—" })), employeeId: c.employeeId }, H);
      }
      case "sala_salvar": {
        area("gestao_salas");
        const cp = b.campos ?? {};
        const nome = txt(cp.nome, 60); if (nome.length < 2) throw new Erro("Informe o nome da sala.");
        const cap = cp.capacidade === "" || cp.capacidade == null ? null : inteiro(cp.capacidade, "Capacidade");
        const { error } = cp.id
          ? await supabase.from("gestao_salas").update({ nome, capacidade: cap }).eq("id", String(cp.id))
          : await supabase.from("gestao_salas").insert({ nome, capacidade: cap });
        if (error) throw new Erro((error as any).code === "23505" ? "Já existe uma sala com este nome." : error.message, (error as any).code === "23505" ? 409 : 500);
        await audit(cp.id ? "editar_sala" : "criar_sala", "sala", String(cp.id ?? nome));
        return ok({}, H);
      }
      case "sala_desativar": {
        area("gestao_salas");
        await supabase.from("gestao_salas").update({ ativo: false }).eq("id", String(b.id));
        await audit("desativar_sala", "sala", String(b.id));
        return ok({}, H);
      }
      case "sala_reservar": {
        area("gestao_salas");
        const pessoa = b.pessoa_id ? inteiro(b.pessoa_id, "Pessoa") : c.employeeId;
        if (!pessoa) throw new Erro("Escolha quem reserva.");
        await pessoaExiste(pessoa);
        const titulo = txt(b.titulo, 120); if (titulo.length < 2) throw new Erro("Informe o assunto da reunião.");
        const ini = instante(b.inicio, "Início"), fim = instante(b.fim, "Fim");
        if (fim <= ini) throw new Erro("O fim precisa ser depois do início.");
        const parts = [...new Set((Array.isArray(b.participantes) ? b.participantes : []).map((x: unknown) => inteiro(x, "Participante")))].filter((x) => x !== pessoa).slice(0, 30) as number[];
        const { data: s } = await supabase.from("gestao_salas").select("id, nome").eq("id", String(b.sala_id)).eq("ativo", true).maybeSingle();
        if (!s) throw new Erro("Sala não encontrada.", 404);
        const { data: choque } = await supabase.from("gestao_sala_reservas").select("id").eq("sala_id", s.id).eq("cancelada", false).lt("inicio", fim).gt("fim", ini).limit(1);
        if (choque && choque.length) throw new Erro("Esta sala já está reservada nesse horário.", 409);
        const { data: n, error } = await supabase.from("gestao_sala_reservas").insert({ sala_id: s.id, pessoa_id: pessoa, titulo, inicio: ini, fim, criado_por: c.username, participantes: parts }).select("id").single();
        if (error) throw new Erro(error.message, 500);
        await audit("reservar_sala", "sala", n.id);
        // Convite do Outlook (depois da reserva confirmada)
        let calendar = "skipped";
        try {
          const org = await emailDe(pessoa);
          const convidados = (await Promise.all(parts.map(emailDe))).filter((x): x is { email: string; nome: string } => !!x);
          if (org) {
            const ev = await criarConvite(org.email, titulo, s.nome, ini, fim, convidados);
            calendar = ev.status;
            await supabase.from("gestao_sala_reservas").update({ outlook_status: ev.status, outlook_event_id: ev.id ?? null }).eq("id", n.id);
          }
        } catch { calendar = "failed"; }
        return ok({ calendar }, H);
      }
      case "sala_cancelar_reserva": {
        area("gestao_salas");
        const { data: rv } = await supabase.from("gestao_sala_reservas").select("pessoa_id, outlook_event_id").eq("id", String(b.id)).maybeSingle();
        await supabase.from("gestao_sala_reservas").update({ cancelada: true }).eq("id", String(b.id));
        if (rv?.outlook_event_id && rv.pessoa_id) { const org = await emailDe(rv.pessoa_id); if (org) await apagarConvite(org.email, rv.outlook_event_id); }
        await audit("cancelar_reserva_sala", "sala", String(b.id));
        return ok({}, H);
      }

      // ── ponto / banco de horas ──
      case "ponto_resumo": {
        area("gestao_ponto");
        const { data: ls } = await supabase.from("gestao_ponto_banco").select("*").eq("cancelado", false).order("data", { ascending: false }).order("criado_em", { ascending: false }).limit(1000);
        const nm = await nomes((ls ?? []).map((l: any) => l.pessoa_id));
        const saldo = new Map<number, number>();
        (ls ?? []).forEach((l: any) => saldo.set(l.pessoa_id, (saldo.get(l.pessoa_id) ?? 0) + l.minutos));
        return ok({
          saldos: [...saldo.entries()].map(([id, minutos]) => ({ pessoa_id: id, nome: nm.get(id) ?? "—", minutos })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
          lancamentos: (ls ?? []).slice(0, 150).map((l: any) => ({ ...l, nome: nm.get(l.pessoa_id) ?? "—" })),
        }, H);
      }
      case "ponto_lancar": {
        area("gestao_ponto");
        const pessoa = inteiro(b.pessoa_id, "Pessoa"); await pessoaExiste(pessoa);
        const tipo = String(b.tipo);
        if (!["hora_extra", "compensacao", "ajuste"].includes(tipo)) throw new Erro("Tipo inválido.");
        let min = Math.round(Number(String(b.minutos).replace(",", ".")));
        if (!isFinite(min) || min === 0 || Math.abs(min) > 24 * 60) throw new Erro("Informe os minutos (até 24 h).");
        min = tipo === "ajuste" ? min : tipo === "hora_extra" ? Math.abs(min) : -Math.abs(min);
        const { data: n, error } = await supabase.from("gestao_ponto_banco").insert({ pessoa_id: pessoa, data: data(b.data, true), minutos: min, tipo, obs: orNull(b.obs, 200), criado_por: c.username }).select("id").single();
        if (error) throw new Erro(error.message, 500);
        await audit("lancar_banco_horas", "ponto", n.id, { pessoa_id: pessoa, minutos: min, tipo });
        return ok({}, H);
      }
      case "ponto_cancelar": {
        area("gestao_ponto");
        await supabase.from("gestao_ponto_banco").update({ cancelado: true }).eq("id", String(b.id));
        await audit("cancelar_banco_horas", "ponto", String(b.id));
        return ok({}, H);
      }

      default:
        return err("Ação desconhecida", H, 400);
    }
  } catch (e: any) {
    if (e instanceof Erro) return err(e.message, H, e.status);
    return err("Erro interno: " + String(e.message ?? e).slice(0, 200), H, 500);
  }
});
