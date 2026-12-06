// Edge Function: gestao-api  (Portal BI > Gestão: viagens, carros, carregadores, agenda comercial, salas, ponto, humor, documentos, visão ADM)
// Gestor = área gestao_adm (vê tudo e cadastra); demais usuários veem e lançam só o que é seu.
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
const escHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// Horário de Brasília (UTC-3, sem horário de verão) para o Outlook mostrar a hora certa e o fuso "Brasília"
const brt = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 19);
async function criarConvite(organizador: string, titulo: string, sala: string, ini: string, fim: string, convidados: { email: string; nome: string }[], corpoHtml?: string, anexo?: { nome: string; b64: string }, online = false): Promise<{ status: "created" | "failed" | "skipped"; id?: string; teams?: string }> {
  try {
    const tk = await graphToken(); if (!tk || !organizador.includes("@")) return { status: "skipped" };
    const r = await fetch("https://graph.microsoft.com/v1.0/users/" + encodeURIComponent(organizador) + "/events", {
      method: "POST", headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: titulo, location: { displayName: sala },
        body: { contentType: "html", content: corpoHtml ?? ("<p>Reunião na " + escHtml(sala) + ". Reserva feita pelo Portal BI MCPack.</p>") },
        start: { dateTime: brt(ini), timeZone: "E. South America Standard Time" }, end: { dateTime: brt(fim), timeZone: "E. South America Standard Time" },
        attendees: convidados.map((x) => ({ emailAddress: { address: x.email, name: x.nome }, type: "required" })),
        isReminderOn: true, reminderMinutesBeforeStart: 15, showAs: "busy",
        ...(online ? { isOnlineMeeting: true, onlineMeetingProvider: "teamsForBusiness" } : {}),
      }),
    });
    if (!r.ok) { console.error("graph create", r.status, await r.text()); return { status: "failed" }; }
    const j = await r.json();
    if (!j.id) return { status: "failed" };
    if (anexo) {
      const a = await fetch("https://graph.microsoft.com/v1.0/users/" + encodeURIComponent(organizador) + "/events/" + encodeURIComponent(j.id) + "/attachments", {
        method: "POST", headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" },
        body: JSON.stringify({ "@odata.type": "#microsoft.graph.fileAttachment", name: anexo.nome, contentType: "image/jpeg", contentBytes: anexo.b64 }),
      });
      if (!a.ok) console.error("graph attach", a.status, await a.text());
    }
    return { status: "created", id: j.id, teams: j.onlineMeeting?.joinUrl ?? undefined };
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

const hojeBR = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
async function guardarArquivo(prefixo: string, b64: unknown, aceitaPdf: boolean, maxBytes: number): Promise<string> {
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(String(b64)), (x) => x.charCodeAt(0)); } catch { throw new Erro("Arquivo inválido."); }
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const pdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  if (bytes.length < 200 || bytes.length > maxBytes || !(jpg || (aceitaPdf && pdf))) throw new Erro(aceitaPdf ? "Envie um PDF ou foto JPEG de até " + Math.round(maxBytes / 1000) + " KB." : "Envie uma foto JPEG de até " + Math.round(maxBytes / 1000) + " KB.");
  const path = `${prefixo}/${crypto.randomUUID()}.${pdf ? "pdf" : "jpg"}`;
  const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: pdf ? "application/pdf" : "image/jpeg" });
  if (up.error) throw new Erro(up.error.message, 500);
  return path;
}
async function urlAssinada(path: string): Promise<string> {
  const { data: s, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 120);
  if (error) throw new Erro(error.message, 500);
  return s.signedUrl;
}
const diasEntre = (a: string, b: string) => Math.round((new Date(b + "T00:00:00Z").getTime() - new Date(a + "T00:00:00Z").getTime()) / 86400000);

const FROTA_ODOO_LIBERADO: boolean = false; // Envio exige aprovação e uma configuração separada.
async function criarRascunhoFrota(reg: any): Promise<number | null> {
  const origin = Deno.env.get("FROTA_ODOO_URL"), db = Deno.env.get("FROTA_ODOO_DB"), login = Deno.env.get("FROTA_ODOO_USER"), key = Deno.env.get("FROTA_ODOO_KEY");
  const product = Number(Deno.env.get("FROTA_ODOO_PRODUCT_ID")), currency=Number(Deno.env.get("FROTA_ODOO_BRL_ID"));
  if (!origin || !db || !login || !key || !Number.isInteger(product) || product<=0 || !Number.isInteger(currency) || currency<=0) return null;
  const url=new URL("/jsonrpc",origin);
  if (url.protocol!=="https:") throw new Error("Odoo precisa de HTTPS");
  const rpc=async(service:string,method:string,args:unknown[])=>{
    const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(10000),
      body:JSON.stringify({jsonrpc:"2.0",method:"call",params:{service,method,args},id:1})});
    const result=await res.json();
    if(!res.ok||result.error) throw new Error("Operação no Odoo não concluída.");
    return result.result;
  };
  const uid=await rpc("common","authenticate",[db,login,key,{}]);
  if(!uid) throw new Error("Não foi possível autenticar a integração.");
  const call=(model:string,method:string,args:unknown[],kw:object={})=>rpc("object","execute_kw",[db,uid,key,model,method,args,kw]);
  const identificador="Abastecimento Portal "+reg.abastecimento_ref;
  const arquivo="Abastecimento-"+reg.abastecimento_ref+".jpg";
  const ids=await call("hr.expense","search",[[["name","=",identificador],["employee_id","=",reg.pessoa_id]]],{limit:2});
  if(!Array.isArray(ids)||ids.length>1) throw new Error("Referência de despesa ambígua.");
  const {data:recibo,error}=await supabase.storage.from(BUCKET).download(reg.nota_path);
  if(error||!recibo) throw new Error("Comprovante não localizado.");
  const bytes=new Uint8Array(await recibo.arrayBuffer());
  let binary=""; for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const id=ids[0]||await call("hr.expense","create",[{name:identificador,employee_id:reg.pessoa_id,product_id:product,currency_id:currency,
    payment_mode:"own_account",date:reg.data,total_amount_currency:Number(reg.valor),
    description:"Reserva: "+reg.reserva_id+" | Posto: "+(reg.posto??"—")+" | Litros: "+reg.quantidade}]);
  if(!Number.isInteger(id)||id<=0) throw new Error("Despesa não confirmada.");
  const anexos=await call("ir.attachment","search",[[["res_model","=","hr.expense"],["res_id","=",id],["name","=",arquivo]]],{limit:1});
  if(!anexos?.length) await call("ir.attachment","create",[{name:arquivo,res_model:"hr.expense",res_id:id,mimetype:"image/jpeg",datas:btoa(binary)}]);
  return id;
}

Deno.serve(async (req) => {
  const H = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: H });
  if (!JWT_SECRET || !SERVICE) return err("Serviço mal configurado.", H, 500);
  try {
    const c = await contexto(req);
    if (!c) return err("Não autenticado", H, 401);
    const b = await req.json();
    const area = (k: string) => { if (!c.areas.has(k)) throw new Erro("Sem permissão", 403); };
    const gestor = c.areas.has("gestao_adm");
    const soGestor = () => { if (!gestor) throw new Erro("Somente o gestor pode fazer isso.", 403); };
    const audit = (acao: string, entidade: string, id: string, detalhes?: object) =>
      supabase.from("rh_auditoria").insert({ usuario: c.username, acao, entidade, entidade_id: id, detalhes: detalhes ?? null });

    // Piloto deliberadamente restrito aos dois cadastros ativos já vinculados.
    const gerenteFrota = c.id === 1 && gestor && c.areas.has("gestao_carros");
    const motoristaFrota = c.id === 53 && c.employeeId === 61;
    const frotaAcesso = gerenteFrota || motoristaFrota;
    const frota = () => { if (!frotaAcesso) throw new Erro("O novo fluxo de Veículos está em piloto.",403); };
    const frotaGestor = () => { if (!gerenteFrota) throw new Erro("Ação exclusiva do gestor da frota.",403); };
    switch (b.action) {
      // ── comum ──
      case "bootstrap": {
        const areas = [...c.areas].filter((a) => a.startsWith("gestao_"));
        if (!areas.length) throw new Erro("Sem permissão", 403);
        const { data: ps } = await supabase.from("odoo_hr_employee").select("id, name, department_name").eq("active", true).order("name");
        const pessoas = (ps ?? []).map((x: any) => ({ id: x.id, name: x.name, dep: x.department_name }));
        const { data: pf } = await supabase.from("gestao_preferencias").select("aba, visao").eq("username", c.username);
        const prefs: Record<string, number> = {};
        (pf ?? []).forEach((x: any) => { prefs[x.aba] = x.visao; });
        return ok({ areas, gestor, employeeId: c.employeeId, pessoas, vendedores: pessoas.filter((x: any) => x.dep === "Sales"), prefs }, H);
      }
      case "pref_salvar": {
        const abas = ["adm", "viagens", "carros", "carregadores", "agenda", "salas", "ponto", "humor", "docs_cert", "consumo"];
        const visao = Number(b.visao);
        if (!abas.includes(b.aba) || ![0, 1, 2].includes(visao)) throw new Erro("Preferência inválida.");
        const { error } = await supabase.from("gestao_preferencias").upsert({ username: c.username, aba: b.aba, visao, atualizado_em: new Date().toISOString() });
        if (error) throw new Erro(error.message, 500);
        return ok({}, H);
      }

      // ── viagens ──
      case "viagem_listar": {
        area("gestao_viagens");
        let qv = supabase.from("gestao_viagens").select("*").eq("cancelada", false).order("data_ida", { ascending: false }).limit(300);
        if (!gestor) qv = qv.eq("pessoa_id", c.employeeId ?? -1);
        const { data: vs } = await qv;
        const nm = await nomes((vs ?? []).map((v: any) => v.pessoa_id));
        return ok({ hoje: new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10), viagens: (vs ?? []).map((v: any) => ({ ...v, nome: nm.get(v.pessoa_id) ?? "—" })) }, H);
      }
      case "viagem_salvar": {
        area("gestao_viagens");
        const cp = b.campos ?? {};
        const pessoa = gestor ? inteiro(cp.pessoa_id, "Pessoa") : (c.employeeId ?? (() => { throw new Erro("Seu usuário não está ligado a um cadastro de pessoa."); })());
        await pessoaExiste(pessoa);
        const destino = txt(cp.destino, 120); if (destino.length < 2) throw new Erro("Informe o destino.");
        const hora = txt(cp.passagem_comprada_hora, 5);
        if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new Erro("Hora da compra inválida (use HH:MM).");
        const row = {
          pessoa_id: pessoa, destino, motivo: orNull(cp.motivo),
          data_ida: data(cp.data_ida, true), data_volta: data(cp.data_volta),
          passagem_comprada_em: data(cp.passagem_comprada_em), passagem_valor: valor(cp.passagem_valor), passagem_obs: orNull(cp.passagem_obs),
          companhia: orNull(cp.companhia, 80), escalas: orNull(cp.escalas, 120), passagem_comprada_hora: hora || null,
          hotel_nome: orNull(cp.hotel_nome, 120), hotel_checkin: data(cp.hotel_checkin), hotel_checkout: data(cp.hotel_checkout), hotel_valor: valor(cp.hotel_valor),
          carro_locadora: orNull(cp.carro_locadora, 120), carro_retirada: data(cp.carro_retirada), carro_devolucao: data(cp.carro_devolucao), carro_valor: valor(cp.carro_valor),
        };
        if (row.data_volta && row.data_volta < row.data_ida!) throw new Erro("A volta não pode ser antes da ida.");
        if (row.hotel_checkin && row.hotel_checkout && row.hotel_checkout < row.hotel_checkin) throw new Erro("Check-out antes do check-in.");
        if (row.carro_retirada && row.carro_devolucao && row.carro_devolucao < row.carro_retirada) throw new Erro("Devolução antes da retirada.");
        if (cp.id) {
          let qu = supabase.from("gestao_viagens").update(row).eq("id", String(cp.id)).eq("cancelada", false);
          if (!gestor) qu = qu.eq("pessoa_id", c.employeeId!);
          const { error } = await qu;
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
        let qc = supabase.from("gestao_viagens").update({ cancelada: true }).eq("id", String(b.id));
        if (!gestor) qc = qc.eq("pessoa_id", c.employeeId ?? -1);
        await qc;
        await audit("cancelar_viagem", "viagem", String(b.id));
        return ok({}, H);
      }

      // ── carros ──
      case "frota_acesso": return ok({ permitido: frotaAcesso, motorista: motoristaFrota },H);
      case "frota_disponibilidade":
      case "frota_painel": {
        frota();
        if (!gerenteFrota && !c.employeeId) throw new Erro("Vincule seu cadastro de colaborador para usar Veículos.",403);
        const agora=new Date().toISOString();
        const painel=b.action==="frota_painel";
        const ini=painel ? new Date(Date.now()-90*86400000).toISOString() : instante(b.inicio,"Retirada");
        const fim=painel ? new Date(Date.now()+180*86400000).toISOString() : instante(b.fim,"Devolução");
        if (fim<=ini) throw new Erro("A devolução deve ser depois da retirada.");
        const [vr,rr,br]=await Promise.all([
          supabase.from("gestao_veiculos").select("id,placa,modelo,tipo,intervalo_min,km_atual").eq("ativo",true).order("modelo"),
          supabase.from("gestao_veiculo_reservas").select("id,veiculo_id,pessoa_id,inicio,fim,motivo").eq("cancelada",false).lt("inicio",new Date(Date.parse(fim)+10800000).toISOString()).gt("fim",new Date(Date.parse(ini)-10800000).toISOString()).order("inicio"),
          supabase.from("gestao_veiculo_bloqueios").select("id,veiculo_id,inicio,fim,motivo").eq("cancelado",false).lt("inicio",new Date(Date.parse(fim)+10800000).toISOString()).gt("fim",new Date(Date.parse(ini)-10800000).toISOString()).order("inicio")
        ]);
        if(vr.error||rr.error||br.error) throw new Erro("Não foi possível carregar a frota.",500);
        const vs=vr.data??[], rs=rr.data??[], bs=br.data??[];
        if(!painel){
          const {data:con,error}=await supabase.from("gestao_veiculo_conferencias").select("veiculo_id").neq("status","liberado");
          if(error) throw new Erro("Não foi possível confirmar a disponibilidade.",500);
          const pendentes=new Set((con??[]).map(x=>x.veiculo_id));
          const livres=vs.filter(v=>!pendentes.has(v.id)&&![...rs,...bs].some(x=>x.veiculo_id===v.id && Date.parse(x.inicio)<Date.parse(fim)+v.intervalo_min*60000 && Date.parse(x.fim)>Date.parse(ini)-v.intervalo_min*60000));
          return ok({veiculos:livres.map(({id,placa,modelo,tipo})=>({id,placa,modelo,tipo}))},H);
        }
        const ids=rs.map(x=>x.id);
        const [ck,rv,rg]=ids.length ? await Promise.all([
          supabase.from("gestao_veiculo_checklists").select("id,reserva_id,tipo,km,nivel,sujeira,nova_avaria,obs").in("reserva_id",ids),
          supabase.from("gestao_veiculo_revisoes").select("reserva_id,observacao").in("reserva_id",ids),
          supabase.from("gestao_veiculo_registros").select("id,reserva_id,tipo,data,valor,descricao,nota_path,pago_por,posto,quantidade,odoo_situacao").eq("cancelado",false).in("reserva_id",ids)
        ]) : [{data:[],error:null},{data:[],error:null},{data:[],error:null}];
        if(ck.error||rv.error||rg.error) throw new Erro("Não foi possível carregar os registros da frota.",500);
        const gc=ids.length?await supabase.from("gestao_veiculo_conferencias").select("reserva_id,status,observacao,evidencia_path").in("reserva_id",ids):{data:[],error:null};
        if(gc.error) throw new Erro("Não foi possível consultar o status da devolução.",500);
        const nomesReserva=gerenteFrota ? await nomes(rs.map(r=>r.pessoa_id)) : new Map();
        const atrasos=rs.filter(r=>r.fim<agora && ck.data?.some(x=>x.reserva_id===r.id&&x.tipo==="retirada") && !ck.data?.some(x=>x.reserva_id===r.id&&x.tipo==="devolucao"));
        return ok({gestor:gerenteFrota,odoo_ativo:FROTA_ODOO_LIBERADO,agora,veiculos:vs,bloqueios:gerenteFrota?bs:[],andamento:motoristaFrota?[...bs.filter(x=>x.fim>agora).map(x=>({veiculo_id:x.veiculo_id,inicio:x.inicio,fim:x.fim,status:"Bloqueado"})),...rs.filter(r=>r.pessoa_id!==c.employeeId&&r.fim>=ini && (!ck.data?.some(x=>x.reserva_id===r.id&&x.tipo==="devolucao")||r.fim>=agora)).map(r=>({veiculo_id:r.veiculo_id,inicio:r.inicio,fim:r.fim,status:ck.data?.some(x=>x.reserva_id===r.id&&x.tipo==="devolucao")?"Devolvido":atrasos.some(x=>x.id===r.id)?"Devolução em atraso":ck.data?.some(x=>x.reserva_id===r.id&&x.tipo==="retirada")?"Em uso":r.fim<agora?"Sem retirada":"Reservado"}))]:[],reservas:rs.filter(r=>gerenteFrota||r.pessoa_id===c.employeeId).map(r=>{
          const retirada=ck.data?.find(x=>x.reserva_id===r.id&&x.tipo==="retirada");
          const devolucao=ck.data?.find(x=>x.reserva_id===r.id&&x.tipo==="devolucao");
          const conf=gc.data?.find(x=>x.reserva_id===r.id);
          const conferencia=conf?{status:conf.status,observacao:conf.observacao,tem_foto:gerenteFrota&&!!conf.evidencia_path}:null;
          const revisao=rv.data?.find(x=>x.reserva_id===r.id)?.observacao;
          const custos=(rg.data??[]).filter(x=>x.reserva_id===r.id).map(({nota_path,...x})=>({...x,tem_nota:!!nota_path}));
          const pendencias=[];
          if(retirada&&devolucao&&retirada.nivel!==devolucao.nivel) pendencias.push("Nível diferente na devolução");
          if(devolucao?.sujeira&&devolucao.sujeira!=="nao") pendencias.push("Limpeza");
          if(devolucao?.nova_avaria) pendencias.push("Nova avaria");
          return {...r,nome:nomesReserva.get(r.pessoa_id),retirada,devolucao,revisao,custos,pendencias,conferencia,
            atrasada:atrasos.some(a=>a.id===r.id),
            atraso_anterior:!retirada && r.fim>agora && atrasos.some(a=>a.veiculo_id===r.veiculo_id&&rs.find(y=>y.veiculo_id===a.veiculo_id&&y.fim>agora&&y.inicio>=a.fim)?.id===r.id)};
        })},H);
      }
      case "frota_historico": {
        frota();
        const limite=new Date(Date.now()-366*86400000).toISOString();
        const {data:rs,error}=await supabase.from("gestao_veiculo_reservas").select("id,veiculo_id,pessoa_id,inicio,fim,cancelada").gte("fim",limite).lte("inicio",new Date().toISOString()).order("inicio",{ascending:false}).limit(400);
        if(error)throw new Erro("Não foi possível carregar o histórico.",500);
        if(!rs?.length)return ok({historico:[]},H);
        const ids=rs.map(x=>x.id);
        const [ck,cf,ve,qg,ns]=await Promise.all([
          supabase.from("gestao_veiculo_checklists").select("id,reserva_id,tipo,km,nivel,sujeira,nova_avaria,obs").in("reserva_id",ids),
          supabase.from("gestao_veiculo_conferencias").select("reserva_id,status,observacao").in("reserva_id",ids),
          supabase.from("gestao_veiculos").select("id,placa,modelo").in("id",[...new Set(rs.map(x=>x.veiculo_id))]),
          supabase.from("gestao_veiculo_registros").select("reserva_id,data,quantidade,valor,pago_por,posto").eq("cancelado",false).eq("tipo","combustivel").in("reserva_id",ids),
          nomes(rs.map(x=>x.pessoa_id)),
        ]);
        if(ck.error||cf.error||ve.error||qg.error)throw new Erro("Não foi possível carregar as ocorrências.",500);
        return ok({historico:rs.map(r=>({inicio:r.inicio,fim:r.fim,cancelada:r.cancelada,veiculo:ve.data?.find(x=>x.id===r.veiculo_id),
          motorista:ns.get(r.pessoa_id)??"Sem nome",vistorias:(ck.data??[]).filter(x=>x.reserva_id===r.id),
          conferencia:cf.data?.find(x=>x.reserva_id===r.id),abastecimentos:(qg.data??[]).filter(x=>x.reserva_id===r.id)}))},H);
      }
      case "frota_combustivel_registrar": {
        frota();
        const ref=String(b.ref??""), reserva=String(b.reserva_id??""), pagador=String(b.pago_por??"");
        if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(ref))throw new Erro("Abra o formulário de novo para registrar.");
        if(!["proprio_bolso","cartao_corporativo"].includes(pagador))throw new Erro("Informe quem pagou.");
        const amount=valor(b.valor),litros=Math.round(Number(String(b.litros??'').replace(',','.'))*1000)/1000,dia=data(b.data,true);
        if(amount==null||amount<=0||amount>10000||!Number.isFinite(litros)||litros<=0||litros>1000||!b.comprovante)throw new Erro("Informe valor, litros e comprovante.");
        if(!dia||dia>hojeBR())throw new Erro("Informe uma data de abastecimento válida.");
        const {data:r,error:re}=await supabase.from("gestao_veiculo_reservas").select("id,veiculo_id,pessoa_id,inicio,fim").eq("id",reserva).eq("cancelada",false).maybeSingle();
        if(re||!r||(!gerenteFrota&&r.pessoa_id!==c.employeeId))throw new Erro("Reserva não disponível para lançamento.",403);
        const {data:v}=await supabase.from("gestao_veiculos").select("tipo").eq("id",r.veiculo_id).maybeSingle();
        if(!v||v.tipo==="eletrico")throw new Erro("Esta reserva não aceita abastecimento de combustível.");
        const inicioBR=new Date(Date.parse(r.inicio)-10800000).toISOString().slice(0,10),fimBR=new Date(Date.parse(r.fim)-10800000).toISOString().slice(0,10);
        if(dia<inicioBR||dia>fimBR)throw new Erro("O abastecimento precisa estar dentro do período da reserva.");
        const lookup=()=>supabase.from("gestao_veiculo_registros").select("id").eq("abastecimento_ref",ref).eq("reserva_id",reserva).maybeSingle();
        const registro=await lookup();if(registro.error)throw new Erro("Não foi possível validar o lançamento.",500);
        if(registro.data)return ok({id:registro.data.id},H);
        const comprovante=await guardarArquivo("notas/"+r.veiculo_id,b.comprovante,false,600000);
        const {data:x,error}=await supabase.from("gestao_veiculo_registros").insert({reserva_id:r.id,veiculo_id:r.veiculo_id,pessoa_id:r.pessoa_id,
          tipo:"combustivel",data:dia,valor:amount,quantidade:litros,descricao:orNull(b.descricao,200),posto:orNull(b.posto,100),nota_path:comprovante,
          criado_por:c.username,abastecimento_ref:ref,pago_por:pagador,odoo_situacao:pagador==="proprio_bolso"?"pendente":"sem_reembolso"}).select("id").single();
        if(error||!x){
          await supabase.storage.from(BUCKET).remove([comprovante]);
          if(error?.code==="23505"){const dup=await lookup();if(dup.data)return ok({id:dup.data.id},H);}
          throw new Erro("Não foi possível registrar o abastecimento.",500);
        }
        await audit("frota_combustivel","carro",x.id,{pago_por:pagador});return ok({id:x.id},H);
      }
      case "frota_combustivel_enviar": {
        frota();
        if (!FROTA_ODOO_LIBERADO) return ok({situacao:"aguardando_ativacao"},H);
        const id=String(b.id??"");
        const {data:r,error}=await supabase.from("gestao_veiculo_registros").select("id,reserva_id,pessoa_id,valor,quantidade,data,posto,nota_path,pago_por,abastecimento_ref,odoo_situacao,odoo_tentativa_em,odoo_despesa_id").eq("id",id).eq("cancelado",false).maybeSingle();
        if(error||!r?.abastecimento_ref||(!gerenteFrota&&r.pessoa_id!==c.employeeId))throw new Erro("Abastecimento não disponível.",403);
        if(r.pago_por!=="proprio_bolso")return ok({situacao:"sem_reembolso"},H);
        if(r.odoo_despesa_id)return ok({situacao:"rascunho"},H);
        if(r.odoo_situacao==="enviando"&&Date.now()-Date.parse(r.odoo_tentativa_em)<300000)return ok({situacao:"enviando"},H);
        const agora=new Date().toISOString();
        let q=supabase.from("gestao_veiculo_registros").update({odoo_situacao:"enviando",odoo_tentativa_em:agora}).eq("id",id).eq("odoo_situacao",r.odoo_situacao);
        if(r.odoo_tentativa_em)q=q.eq("odoo_tentativa_em",r.odoo_tentativa_em);
        const claim=await q.select("id").maybeSingle();
        if(claim.error||!claim.data)return ok({situacao:"enviando"},H);
        let despesa:number|null=null;
        try{despesa=await criarRascunhoFrota(r);}catch(e){await audit("frota_odoo_pendente","carro",id);}
        const situacao=despesa?"rascunho":"pendente";
        const final=await supabase.from("gestao_veiculo_registros").update({odoo_situacao:situacao,odoo_despesa_id:despesa}).eq("id",id).eq("odoo_tentativa_em",agora);
        if(final.error)throw new Erro("Registro salvo; a sincronização será conferida na próxima tentativa.",500);
        return ok({situacao},H);
      }
      case "frota_conferencias": {
        frota();
        const {data: rows,error}=await supabase.from("gestao_veiculo_conferencias").select("reserva_id,veiculo_id,devolucao_id,status,atualizado_em").neq("status","liberado").order("atualizado_em");
        if(error) throw new Erro("Não foi possível consultar as conferências.",500);
        if(!rows?.length) return ok({fila:[]},H);
        const [cr,qr]=await Promise.all([
          supabase.from("gestao_veiculo_checklists").select("id,km,nivel,sujeira,nova_avaria").in("id",rows.map(x=>x.devolucao_id)),
          supabase.from("gestao_veiculo_reservas").select("id,pessoa_id,fim").in("id",rows.map(x=>x.reserva_id)),
        ]);
        if(cr.error||qr.error) throw new Erro("Não foi possível consultar as devoluções.",500);
        return ok({fila:rows.map(({devolucao_id,...x})=>{
          const own=qr.data?.find(v=>v.id===x.reserva_id)?.pessoa_id===c.employeeId;
          const vistoria=cr.data?.find(v=>v.id===devolucao_id);
          return {...x,pode_conferir:!own,km:vistoria?.km,nivel:vistoria?.nivel,sujeira:vistoria?.sujeira,nova_avaria:vistoria?.nova_avaria};
        })},H);
      }
      case "frota_conferir": {
        frota();
        const id=String(b.reserva_id??""), status=String(b.status??"");
        if(!["liberado","aguardando_limpeza","pendencia"].includes(status)) throw new Erro("Escolha o resultado da conferência.");
        const nota=orNull(b.observacao,400);
        if(status==="liberado" && b.limpeza_confirmada!==true) throw new Erro("Confirme que o carro está limpo e pronto para sair.");
        if(status==="pendencia" && !nota) throw new Erro("Descreva a pendência.");
        const [r,g]=await Promise.all([
          supabase.from("gestao_veiculo_reservas").select("pessoa_id,veiculo_id").eq("id",id).maybeSingle(),
          supabase.from("gestao_veiculo_conferencias").select("status,evidencia_path,atualizado_em").eq("reserva_id",id).maybeSingle(),
        ]);
        if(r.error||g.error||!r.data||!g.data) throw new Erro("Conferência não encontrada.",404);
        if(r.data.pessoa_id===c.employeeId) throw new Erro("A conferência precisa ser feita por outra pessoa.",403);
        if(g.data.status==="liberado") throw new Erro("Este veículo já foi liberado.",409);
        const path=b.foto ? await guardarArquivo("conferencia/"+r.data.veiculo_id,b.foto,false,600000) : null;
        const {data:alterada,error}=await supabase.from("gestao_veiculo_conferencias")
          .update({status,observacao:nota,evidencia_path:path??g.data.evidencia_path,conferido_por:c.username,atualizado_em:new Date().toISOString()})
          .eq("reserva_id",id).eq("status",g.data.status).eq("atualizado_em",g.data.atualizado_em).select("reserva_id").maybeSingle();
        if(error||!alterada) {
          if(path) await supabase.storage.from(BUCKET).remove([path]);
          throw new Erro("A conferência mudou. Atualize e tente de novo.",409);
        }
        if(path&&g.data.evidencia_path) await supabase.storage.from(BUCKET).remove([g.data.evidencia_path]);
        await audit("frota_conferir_devolucao","carro",id,{status,observacao:nota});
        return ok({},H);
      }
      case "frota_conferencia_foto": {
        frotaGestor();
        const {data:g}=await supabase.from("gestao_veiculo_conferencias").select("evidencia_path").eq("reserva_id",String(b.reserva_id)).maybeSingle();
        if(!g?.evidencia_path) throw new Erro("Sem foto.",404);
        return ok({url:await urlAssinada(g.evidencia_path)},H);
      }
      case "frota_bloquear": {
        frota();frotaGestor();
        const inicio=instante(b.inicio,"Início"),fim=instante(b.fim,"Fim");
        if(fim<=inicio||!String(b.motivo??"").trim()) throw new Erro("Informe o período e o motivo.");
        const {error}=await supabase.from("gestao_veiculo_bloqueios").insert({veiculo_id:b.veiculo_id,inicio,fim,motivo:String(b.motivo).trim().slice(0,200),criado_por:c.username});
        if(error) throw new Erro(error.code==="23P01"?error.message:"Não foi possível bloquear o veículo.",409);
        return ok({},H);
      }
      case "frota_cancelar": {
        frota();
        const id=String(b.id);
        const {data:ck,error:ce}=await supabase.from("gestao_veiculo_checklists").select("id").eq("reserva_id",id).eq("tipo","retirada").maybeSingle();
        if(ce||ck) throw new Erro("Não é possível cancelar após a retirada.",409);
        let q=supabase.from("gestao_veiculo_reservas").update({cancelada:true}).eq("id",id).eq("cancelada",false);
        if(!gerenteFrota) q=q.eq("pessoa_id",c.employeeId??-1);
        const {data,error}=await q.select("id").maybeSingle();
        if(error||!data) throw new Erro("Não foi possível cancelar esta reserva.",409);
        await audit("frota_cancelar","carro",id);return ok({},H);
      }
      case "frota_liberar": {
        frota();frotaGestor();
        const {error}=await supabase.from("gestao_veiculo_bloqueios").update({cancelado:true}).eq("id",String(b.id));
        if(error) throw new Erro("Não foi possível liberar o veículo.",500);
        return ok({},H);
      }
      case "frota_configurar": {
        frota();frotaGestor();
        const intervalo_min=inteiro(b.intervalo_min,"Intervalo");
        if(intervalo_min<0||intervalo_min>180) throw new Erro("Use um intervalo entre 0 e 180 minutos.");
        const {error}=await supabase.from("gestao_veiculos").update({intervalo_min,avarias_conhecidas:orNull(b.obs,400)}).eq("id",String(b.veiculo_id));
        if(error) throw new Erro("Não foi possível salvar a configuração.",500);
        return ok({},H);
      }
      case "frota_avarias": {
        frota();
        const {data:v,error}=await supabase.from("gestao_veiculos").select("avarias_conhecidas").eq("id",String(b.veiculo_id)).eq("ativo",true).maybeSingle();
        if(error||!v) throw new Erro("Veículo indisponível.",404);
        return ok({observacao:v.avarias_conhecidas},H);
      }
      case "frota_revisar": {
        frota();frotaGestor();
        const observacao=String(b.observacao??"").trim().slice(0,400);
        if(!observacao) throw new Erro("Informe a tratativa.");
        const {data:v}=await supabase.from("gestao_veiculo_checklists").select("id").eq("reserva_id",String(b.reserva_id)).eq("tipo","devolucao").maybeSingle();
        if(!v) throw new Erro("A devolução ainda não foi registrada.",409);
        const {error}=await supabase.from("gestao_veiculo_revisoes").upsert({reserva_id:b.reserva_id,observacao,gestor:c.username,resolvido_em:new Date().toISOString()});
        if(error) throw new Erro("Não foi possível salvar a tratativa.",500);
        await audit("frota_revisar","carro",String(b.reserva_id));return ok({},H);
      }
      case "carro_listar": {
        area("gestao_carros");
        const de = new Date(Date.now() - 2 * 86400_000).toISOString();
        const meu = c.employeeId ?? -1;
        let qr = supabase.from("gestao_veiculo_registros").select("*").eq("cancelado", false).order("data", { ascending: false }).order("criado_em", { ascending: false }).limit(150);
        if (!gestor) qr = qr.eq("pessoa_id", meu);
        let qk = supabase.from("gestao_veiculo_checklists").select("id, veiculo_id, pessoa_id, tipo, km, obs, criado_em").order("criado_em", { ascending: false }).limit(60);
        if (!frotaAcesso) { qk=qk.is("reserva_id",null); qr=qr.is("reserva_id",null); }
        if (!gestor) qk = qk.eq("pessoa_id", meu);
        const [{ data: vs }, { data: rs }, { data: rg }, { data: ck }] = await Promise.all([
          supabase.from("gestao_veiculos").select("*").eq("ativo", true).order("modelo"),
          supabase.from("gestao_veiculo_reservas").select("*").eq("cancelada", false).gte("fim", de).order("inicio").limit(300),
          qr, qk,
        ]);
        const nm = await nomes([...(vs ?? []).map((v: any) => v.responsavel_pessoa_id), ...(rs ?? []).map((r: any) => r.pessoa_id), ...(rg ?? []).map((r: any) => r.pessoa_id), ...(ck ?? []).map((r: any) => r.pessoa_id)]);
        const nome = (id: number | null) => (id ? nm.get(id) ?? "—" : null);
        return ok({
          agora: new Date().toISOString(), hoje: hojeBR(), gestor, employeeId: c.employeeId,
          veiculos: (vs ?? []).map((v: any) => ({ ...v, responsavel: nome(v.responsavel_pessoa_id), tem_crlv: !!v.crlv_path, crlv_path: undefined })),
          reservas: (rs ?? []).map((r: any) => ({ ...r, nome: nome(r.pessoa_id) })),
          registros: (rg ?? []).map((r: any) => ({ ...r, nome: nome(r.pessoa_id), tem_nota: !!r.nota_path, nota_path: undefined })),
          checklists: (ck ?? []).map((r: any) => ({ ...r, nome: nome(r.pessoa_id) })),
        }, H);
      }
      case "carro_salvar": {
        area("gestao_carros"); soGestor();
        const cp = b.campos ?? {};
        const placa = txt(cp.placa, 10).toUpperCase().replace(/[^A-Z0-9-]/g, "");
        const modelo = txt(cp.modelo, 80);
        if (placa.length < 6) throw new Erro("Informe a placa.");
        if (modelo.length < 2) throw new Erro("Informe o modelo.");
        const tipo = ["combustao", "eletrico", "hibrido"].includes(cp.tipo) ? cp.tipo : "combustao";
        const ano = cp.ano_fabricacao === "" || cp.ano_fabricacao == null ? null : inteiro(cp.ano_fabricacao, "Ano de fabricação");
        if (ano !== null && (ano < 1990 || ano > new Date().getFullYear() + 1)) throw new Erro("Ano de fabricação inválido.");
        const renavam = txt(cp.renavam, 20).replace(/\D/g, "") || null;
        const km = cp.proxima_manutencao_km === "" || cp.proxima_manutencao_km == null ? null : inteiro(cp.proxima_manutencao_km, "Km da próxima manutenção");
        const row: Record<string, unknown> = { placa, modelo, tipo, obs: orNull(cp.obs), ano_fabricacao: ano, renavam, proxima_manutencao_data: data(cp.proxima_manutencao_data), proxima_manutencao_km: km };
        let crlv: string | null = null;
        if (cp.crlv_b64) { crlv = await guardarArquivo("crlv", cp.crlv_b64, true, 1_500_000); row.crlv_path = crlv; }
        const { error } = cp.id
          ? await supabase.from("gestao_veiculos").update(row).eq("id", String(cp.id))
          : await supabase.from("gestao_veiculos").insert(row);
        if (error) { if (crlv) await supabase.storage.from(BUCKET).remove([crlv]); throw new Erro((error as any).code === "23505" ? "Já existe um carro com esta placa." : error.message, (error as any).code === "23505" ? 409 : 500); }
        await audit(cp.id ? "editar_carro" : "criar_carro", "carro", String(cp.id ?? placa));
        return ok({}, H);
      }
      case "carro_crlv_url": {
        area("gestao_carros");
        const { data: r } = await supabase.from("gestao_veiculos").select("crlv_path").eq("id", String(b.id)).maybeSingle();
        if (!r?.crlv_path) throw new Erro("Sem documento enviado.", 404);
        return ok({ url: await urlAssinada(r.crlv_path) }, H);
      }
      case "carro_desativar": {
        area("gestao_carros"); soGestor();
        await supabase.from("gestao_veiculos").update({ ativo: false }).eq("id", String(b.id));
        await audit("desativar_carro", "carro", String(b.id));
        return ok({}, H);
      }
      case "carro_alocar": {
        area("gestao_carros"); soGestor();
        let p: number | null = null;
        if (b.pessoa_id !== null && b.pessoa_id !== "" && b.pessoa_id !== undefined) { p = inteiro(b.pessoa_id, "Pessoa"); await pessoaExiste(p); }
        await supabase.from("gestao_veiculos").update({ responsavel_pessoa_id: p }).eq("id", String(b.veiculo_id));
        await audit("alocar_carro", "carro", String(b.veiculo_id), { pessoa_id: p });
        return ok({}, H);
      }
      case "carro_reservar": {
        if (b.frota === true) frota(); else area("gestao_carros");
        const pessoa = (b.frota === true ? gerenteFrota : gestor) && b.pessoa_id ? inteiro(b.pessoa_id, "Pessoa") : c.employeeId;
        if (!pessoa) throw new Erro("Seu usuário não está ligado a um cadastro de pessoa.");
        await pessoaExiste(pessoa);
        const ini = instante(b.inicio, "Início"), fim = instante(b.fim, "Fim");
        if (fim <= ini) throw new Erro("O fim precisa ser depois do início.");
        if (b.frota && Date.parse(ini) < Date.now()-60000) throw new Erro("Escolha um horário de retirada futuro.");
        const { data: v } = await supabase.from("gestao_veiculos").select("id").eq("id", String(b.veiculo_id)).eq("ativo", true).maybeSingle();
        if (!v) throw new Erro("Carro não encontrado.", 404);
        const { data: choque } = await supabase.from("gestao_veiculo_reservas").select("id").eq("veiculo_id", v.id).eq("cancelada", false).lt("inicio", fim).gt("fim", ini).limit(1);
        if (choque && choque.length) throw new Erro("Este carro já está reservado nesse período.", 409);
        const { data: n, error } = await supabase.from("gestao_veiculo_reservas").insert({ veiculo_id: v.id, pessoa_id: pessoa, inicio: ini, fim, motivo: orNull(b.motivo), criado_por: c.username }).select("id").single();
        if (error) throw new Erro(error.message, error.code === "23P01" ? 409 : 500);
        await audit("reservar_carro", "carro", n.id);
        return ok({}, H);
      }
      case "carro_cancelar_reserva": {
        area("gestao_carros");
        let q = supabase.from("gestao_veiculo_reservas").update({ cancelada: true }).eq("id", String(b.id));
        if (!gestor) q = q.eq("pessoa_id", c.employeeId ?? -1);
        await q;
        await audit("cancelar_reserva_carro", "carro", String(b.id));
        return ok({}, H);
      }
      case "carro_registro_criar": {
        if (b.reserva_id) frota();
        else if (String(b.tipo) === "carregamento" && c.areas.has("gestao_carregadores")) { /* quem tem a aba Carregadores pode lançar carregamento */ } else area("gestao_carros");
        const { data: v } = await supabase.from("gestao_veiculos").select("id, tipo, km_atual").eq("id", String(b.veiculo_id)).eq("ativo", true).maybeSingle();
        if (!v) throw new Erro("Carro não encontrado.", 404);
        const tipo = String(b.tipo);
        if (!["manutencao", "carregamento", "combustivel", "pedagio"].includes(tipo)) throw new Erro("Tipo inválido.");
        if (tipo === "carregamento" && v.tipo === "combustao") throw new Erro("Este carro é a combustão; use combustível.");
        if (tipo === "combustivel" && v.tipo === "eletrico") throw new Erro("Este carro é elétrico; use carregamento.");
        const pessoa = (b.reserva_id ? gerenteFrota : gestor) && b.pessoa_id ? inteiro(b.pessoa_id, "Pessoa") : c.employeeId;
        if (pessoa) await pessoaExiste(pessoa);
        if (b.reserva_id) {
          frota();
          const {data:r}=await supabase.from("gestao_veiculo_reservas").select("veiculo_id,pessoa_id,cancelada").eq("id",String(b.reserva_id)).maybeSingle();
          if(!r||r.cancelada||r.veiculo_id!==v.id||r.pessoa_id!==pessoa) throw new Erro("Reserva inválida para este custo.",403);
        }
        const nota: string | null = b.nota_b64 ? await guardarArquivo(`notas/${v.id}`, b.nota_b64, false, 900_000) : null;
        const km = b.km === "" || b.km == null ? null : inteiro(b.km, "Km");
        const { data: n, error } = await supabase.from("gestao_veiculo_registros").insert({
          veiculo_id: v.id, pessoa_id: pessoa, tipo, data: data(b.data, true), valor: valor(b.valor), km,
          quantidade: valor(b.quantidade), descricao: orNull(b.descricao), nota_path: nota, criado_por: c.username,
          reserva_id: b.reserva_id ? String(b.reserva_id) : null,
          carregador_id: tipo === "carregamento" && b.carregador_id ? String(b.carregador_id) : null,
        }).select("id").single();
        if (error) { if (nota) await supabase.storage.from(BUCKET).remove([nota]); throw new Erro(error.message, 500); }
        const upd: Record<string, unknown> = {};
        if (km !== null && km > (v.km_atual ?? 0)) upd.km_atual = km;
        if (tipo === "manutencao") {
          // Ao lançar uma manutenção, informe a próxima: data e/ou km (limpa o alerta anterior)
          upd.proxima_manutencao_data = data(b.proxima_data);
          upd.proxima_manutencao_km = b.proxima_km === "" || b.proxima_km == null ? null : inteiro(b.proxima_km, "Km da próxima manutenção");
        }
        if (Object.keys(upd).length) await supabase.from("gestao_veiculos").update(upd).eq("id", v.id);
        await audit("lancar_carro_" + tipo, "carro", n.id);
        return ok({}, H);
      }
      case "carro_registro_cancelar": {
        area("gestao_carros");
        let q = supabase.from("gestao_veiculo_registros").update({ cancelado: true }).eq("id", String(b.id));
        if (!gestor) q = q.eq("pessoa_id", c.employeeId ?? -1);
        await q;
        await audit("cancelar_registro_carro", "carro", String(b.id));
        return ok({}, H);
      }
      case "carro_nota_url": {
        if (b.frota === true) frota(); else area("gestao_carros");
        let q = supabase.from("gestao_veiculo_registros").select("nota_path,reserva_id").eq("id", String(b.id));
        if (!(b.frota === true ? gerenteFrota : gestor)) q = q.eq("pessoa_id", c.employeeId ?? -1);
        const { data: r } = await q.maybeSingle();
        if (r?.reserva_id && !frotaAcesso) throw new Erro("Sem permissão.",403);
        if (!r?.nota_path) throw new Erro("Sem foto.", 404);
        return ok({ url: await urlAssinada(r.nota_path) }, H);
      }
      case "carro_checklist_criar": {
        if (b.reserva_id) frota(); else area("gestao_carros");
        const { data: v } = await supabase.from("gestao_veiculos").select("id, km_atual").eq("id", String(b.veiculo_id)).eq("ativo", true).maybeSingle();
        if (!v) throw new Erro("Carro não encontrado.", 404);
        const pessoa = (b.reserva_id ? gerenteFrota : gestor) && b.pessoa_id ? inteiro(b.pessoa_id, "Pessoa") : c.employeeId;
        if (!pessoa) throw new Erro("Seu usuário não está ligado a um cadastro de pessoa.");
        const km = inteiro(b.km, "Km do painel"); if (km < 0 || km > 2_000_000) throw new Erro("Km inválido.");
        const tipo = b.tipo === "devolucao" ? "devolucao" : "retirada";
        let vinculo: Record<string, unknown> = {};
        const extras: string[] = [];
        if (b.reserva_id) {
          const {data:r}=await supabase.from("gestao_veiculo_reservas").select("pessoa_id,veiculo_id,inicio,fim,cancelada").eq("id",String(b.reserva_id)).maybeSingle();
          if(!r||r.cancelada||r.pessoa_id!==pessoa||r.veiculo_id!==v.id) throw new Erro("Reserva inválida para esta vistoria.",403);
          const {data:a,error}=await supabase.from("gestao_veiculo_checklists").select("tipo,km").eq("reserva_id",String(b.reserva_id));
          if(error) throw new Erro("Não foi possível validar a vistoria.",500);
          if(a?.some(x=>x.tipo===tipo)) throw new Erro("Vistoria já registrada.",409);
          if(tipo==="retirada"&&Date.now()<Date.parse(r.inicio)-900000) throw new Erro("A retirada abre 15 minutos antes do horário.");
          if(tipo==="retirada"&&Date.now()>=Date.parse(r.fim)) throw new Erro("O período desta reserva terminou.");
          if(tipo==="retirada"){
            const {data:ant,error:ae}=await supabase.from("gestao_veiculo_reservas").select("id").eq("veiculo_id",v.id).eq("cancelada",false).lt("inicio",r.inicio);
            if(ae) throw new Erro("Não foi possível verificar a devolução anterior.",500);
            if(ant?.length){
              const {data:va,error:ve}=await supabase.from("gestao_veiculo_checklists").select("reserva_id,tipo").in("reserva_id",ant.map(x=>x.id));
              if(ve) throw new Erro("Não foi possível verificar a devolução anterior.",500);
              if(va?.some(x=>x.tipo==="retirada"&&!va?.some(y=>y.reserva_id===x.reserva_id&&y.tipo==="devolucao"))) throw new Erro("O veículo ainda não foi devolvido. Fale com o gestor.",409);
            }
          }
          if(tipo==="devolucao"&&!(a??[]).some(x=>x.tipo==="retirada"&&x.km<=km)) throw new Erro("Registre a retirada antes; o km de devolução não pode ser menor.");
          const nivel=inteiro(b.nivel,"Nível");
          if(b.nivel===""||b.nivel==null||nivel<0||nivel>4) throw new Erro("Informe o nível do marcador.");
          const sujeira=String(b.sujeira??"");
          if(!["nao","dentro","fora","ambos"].includes(sujeira)) throw new Erro("Informe a condição de limpeza.");
          if(sujeira==="dentro"||sujeira==="ambos") extras.push("dentro");
          if(sujeira==="fora"||sujeira==="ambos") extras.push("fora");
          if(b.nova_avaria===true) extras.push("avaria");
          vinculo={reserva_id:b.reserva_id,nivel,sujeira,nova_avaria:b.nova_avaria===true,conferencia_obrigatoria:tipo==="devolucao"};
        }
        const f = b.fotos ?? {};
        const lados = ["frente", "traseira", "esquerda", "direita", "painel", ...extras];
        for (const l of lados) if (!f[l]) throw new Erro("Faltou a foto: " + (({ frente: "frente", traseira: "traseira", esquerda: "lateral esquerda", direita: "lateral direita", painel: "painel central" } as any)[l] ?? l) + ".");
        const subidos: string[] = [];
        try {
          const row: Record<string, unknown> = { veiculo_id: v.id, pessoa_id: pessoa, tipo, km, obs: orNull(b.obs, 400), criado_por: c.username, ...vinculo };
          for (const l of lados) { const pth = await guardarArquivo(`checklist/${v.id}`, f[l], false, 600_000); subidos.push(pth); row["foto_" + l + "_path"] = pth; }
          const { data: n, error } = await supabase.from("gestao_veiculo_checklists").insert(row).select("id").single();
          if (error) throw new Erro(error.message, ["23P01","23505"].includes(error.code) ? 409 : 500);
          if (km > (v.km_atual ?? 0)) await supabase.from("gestao_veiculos").update({ km_atual: km }).eq("id", v.id);
          await audit("checklist_carro", "carro", n.id, { tipo, km });
        } catch (e) { if (subidos.length) await supabase.storage.from(BUCKET).remove(subidos); throw e; }
        return ok({}, H);
      }
      case "carro_checklist_foto_url": {
        if (b.frota === true) frota(); else area("gestao_carros");
        const lado = String(b.lado);
        if (!["frente", "traseira", "esquerda", "direita", "painel", "dentro", "fora", "avaria"].includes(lado)) throw new Erro("Foto inválida.");
        let q = supabase.from("gestao_veiculo_checklists").select("pessoa_id,reserva_id, foto_" + lado + "_path").eq("id", String(b.id));
        if (!(b.frota === true ? gerenteFrota || (motoristaFrota && b.historico===true) : gestor)) q = q.eq("pessoa_id", c.employeeId ?? -1);
        const { data: r } = await q.maybeSingle();
        if (b.historico===true && !r?.reserva_id) throw new Erro("Vistoria ainda não vinculada à frota.",404);
        if (r?.reserva_id && !frotaAcesso) throw new Erro("Sem permissão.",403);
        const pth = (r as any)?.["foto_" + lado + "_path"];
        if (!pth) throw new Erro("Sem foto.", 404);
        return ok({ url: await urlAssinada(pth) }, H);
      }

      // ── agenda comercial ──
      case "agenda_listar": {
        area("gestao_agenda");
        const todos = c.areas.has("gestao_agenda_todos");
        const de = instante(b.de, "Início"), ate = instante(b.ate, "Fim");
        let q = supabase.from("gestao_agenda_eventos").select("*").eq("cancelado", false).lt("inicio", ate).gte("fim", de).order("inicio").limit(800);
        if (!todos) { if (!c.employeeId) return ok({ todos, eventos: [] }, H); q = q.or(`pessoa_id.eq.${c.employeeId},participantes.cs.{${c.employeeId}}`); }
        else if (b.pessoa_id) q = q.eq("pessoa_id", inteiro(b.pessoa_id, "Pessoa"));
        const { data: es } = await q;
        const nm = await nomes((es ?? []).map((e: any) => e.pessoa_id));
        return ok({ todos, employeeId: c.employeeId, eventos: (es ?? []).map((e: any) => ({ ...e, nome: nm.get(e.pessoa_id) ?? "—" })) }, H);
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
        const parts = [...new Set((Array.isArray(cp.participantes) ? cp.participantes : []).map((x: unknown) => inteiro(x, "Participante")))].filter((x) => x !== pessoa).slice(0, 30) as number[];
        const row = { pessoa_id: pessoa, titulo, cliente: orNull(cp.cliente, 120), tipo, inicio: ini, fim, local: orNull(cp.local, 160), obs: orNull(cp.obs, 400), participantes: parts };
        let id: string;
        if (cp.id) {
          const { data: ex } = await supabase.from("gestao_agenda_eventos").select("pessoa_id, outlook_event_id").eq("id", String(cp.id)).eq("cancelado", false).maybeSingle();
          if (!ex) throw new Erro("Compromisso não encontrado.", 404);
          if (!todos && ex.pessoa_id !== c.employeeId) throw new Erro("Sem permissão", 403);
          const { error } = await supabase.from("gestao_agenda_eventos").update(row).eq("id", String(cp.id)); if (error) throw new Erro(error.message, 500);
          id = String(cp.id);
        } else {
          const { data: n, error } = await supabase.from("gestao_agenda_eventos").insert({ ...row, criado_por: c.username }).select("id").single();
          if (error) throw new Erro(error.message, 500);
          id = n.id;
        }
        // Agenda comercial é interna: não vai para o Outlook.
        const calendar = "none";
        return ok({ calendar }, H);
      }
      case "agenda_cancelar": {
        area("gestao_agenda");
        const { data: ex } = await supabase.from("gestao_agenda_eventos").select("pessoa_id, outlook_event_id").eq("id", String(b.id)).maybeSingle();
        if (!ex) throw new Erro("Compromisso não encontrado.", 404);
        if (!c.areas.has("gestao_agenda_todos") && ex.pessoa_id !== c.employeeId) throw new Erro("Sem permissão", 403);
        await supabase.from("gestao_agenda_eventos").update({ cancelado: true }).eq("id", String(b.id));
        if (ex.outlook_event_id) { const o = await emailDe(ex.pessoa_id); if (o) await apagarConvite(o.email, ex.outlook_event_id); }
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
        const online = cp.online === true || cp.online === "true";
        const { error } = cp.id
          ? await supabase.from("gestao_salas").update({ nome, capacidade: cap, online }).eq("id", String(cp.id))
          : await supabase.from("gestao_salas").insert({ nome, capacidade: cap, online });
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
        const descricao = orNull(b.descricao, 2000);
        let anexo: { nome: string; b64: string } | undefined;
        if (b.imagem_b64) {
          let bytes: Uint8Array;
          try { bytes = Uint8Array.from(atob(String(b.imagem_b64)), (x) => x.charCodeAt(0)); } catch { throw new Erro("Imagem inválida."); }
          if (bytes.length < 200 || bytes.length > 800_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Erro("Envie uma imagem JPEG de até 800 KB.");
          anexo = { nome: "anexo-reuniao.jpg", b64: String(b.imagem_b64) };
        }
        const { data: s } = await supabase.from("gestao_salas").select("id, nome, online").eq("id", String(b.sala_id)).eq("ativo", true).maybeSingle();
        if (!s) throw new Erro("Sala não encontrada.", 404);
        const { data: choque } = await supabase.from("gestao_sala_reservas").select("id").eq("sala_id", s.id).eq("cancelada", false).lt("inicio", fim).gt("fim", ini).limit(1);
        if (!s.online && choque && choque.length) throw new Erro("Esta sala já está reservada nesse horário.", 409);
        const { data: n, error } = await supabase.from("gestao_sala_reservas").insert({ sala_id: s.id, pessoa_id: pessoa, titulo, descricao, inicio: ini, fim, criado_por: c.username, participantes: parts }).select("id").single();
        if (error) throw new Erro(error.message, 500);
        await audit("reservar_sala", "sala", n.id);
        // Convite do Outlook (depois da reserva confirmada)
        let calendar = "skipped";
        try {
          const org = await emailDe(pessoa);
          const convidados = (await Promise.all(parts.map(emailDe))).filter((x): x is { email: string; nome: string } => !!x);
          if (org) {
            const corpoHtml = "<p><b>" + (s.online ? "Reunião online" : "Sala") + ":</b> " + escHtml(s.nome) + "</p>" + (descricao ? "<p>" + escHtml(descricao).replace(/\n/g, "<br>") + "</p>" : "")
              + (convidados.length ? "<p><b>Participantes:</b> " + convidados.map((x) => escHtml(x.nome)).join(", ") + "</p>" : "") + "<p style=\"color:#667\">Reserva feita pelo Portal BI MCPack.</p>";
            const ev = await criarConvite(org.email, titulo, s.nome, ini, fim, convidados, corpoHtml, anexo, !!s.online);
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

      // ── carregadores elétricos ──
      case "carregador_listar": {
        area("gestao_carregadores");
        const de = instante(b.de, "Início"), ate = instante(b.ate, "Fim");
        const mesIni = hojeBR().slice(0, 8) + "01";
        let qr = supabase.from("gestao_veiculo_registros").select("id, veiculo_id, pessoa_id, data, valor, quantidade, km, carregador_id").eq("tipo", "carregamento").eq("cancelado", false).gte("data", mesIni).order("data", { ascending: false }).limit(300);
        if (!gestor) qr = qr.eq("pessoa_id", c.employeeId ?? -1);
        const [{ data: cs }, { data: rs }, { data: rg }, { data: vs }] = await Promise.all([
          supabase.from("gestao_carregadores").select("*").eq("ativo", true).order("nome"),
          supabase.from("gestao_carregador_reservas").select("*").eq("cancelada", false).lt("inicio", ate).gte("fim", de).order("inicio").limit(300),
          qr,
          supabase.from("gestao_veiculos").select("id, placa, modelo, tipo").eq("ativo", true).in("tipo", ["eletrico", "hibrido"]).order("modelo"),
        ]);
        const agora = new Date().toISOString();
        const { data: emUso } = await supabase.from("gestao_carregador_reservas").select("carregador_id, pessoa_id, inicio, fim, veiculo_id").eq("cancelada", false).lte("inicio", agora).gte("fim", agora);
        const nm = await nomes([...(rs ?? []).map((r: any) => r.pessoa_id), ...(rg ?? []).map((r: any) => r.pessoa_id), ...(emUso ?? []).map((r: any) => r.pessoa_id)]);
        return ok({
          agora, hoje: hojeBR(), gestor, employeeId: c.employeeId,
          carregadores: cs ?? [], veiculos: vs ?? [],
          reservas: (rs ?? []).map((r: any) => ({ ...r, nome: nm.get(r.pessoa_id) ?? "—" })),
          em_uso: (emUso ?? []).map((r: any) => ({ ...r, nome: nm.get(r.pessoa_id) ?? "—" })),
          registros: (rg ?? []).map((r: any) => ({ ...r, nome: nm.get(r.pessoa_id) ?? "—" })),
        }, H);
      }
      case "carregador_salvar": {
        area("gestao_carregadores"); soGestor();
        const cp = b.campos ?? {};
        const nome = txt(cp.nome, 60); if (nome.length < 2) throw new Erro("Informe o nome do carregador.");
        const pot = cp.potencia_kw === "" || cp.potencia_kw == null ? null : valor(cp.potencia_kw);
        const corrente = cp.corrente === "dc" ? "dc" : "ac";
        const campos = { nome, local: orNull(cp.local, 120), potencia_kw: pot, corrente, conector: orNull(cp.conector, 40), manutencao_ate: data(cp.manutencao_ate) };
        const { error } = cp.id
          ? await supabase.from("gestao_carregadores").update(campos).eq("id", String(cp.id))
          : await supabase.from("gestao_carregadores").insert(campos);
        if (error) throw new Erro((error as any).code === "23505" ? "Já existe um carregador com este nome." : error.message, (error as any).code === "23505" ? 409 : 500);
        await audit(cp.id ? "editar_carregador" : "criar_carregador", "carregador", String(cp.id ?? nome));
        return ok({}, H);
      }
      case "carregador_desativar": {
        area("gestao_carregadores"); soGestor();
        await supabase.from("gestao_carregadores").update({ ativo: false }).eq("id", String(b.id));
        await audit("desativar_carregador", "carregador", String(b.id));
        return ok({}, H);
      }
      case "carregador_reservar": {
        area("gestao_carregadores");
        const pessoa = gestor && b.pessoa_id ? inteiro(b.pessoa_id, "Pessoa") : c.employeeId;
        if (!pessoa) throw new Erro("Seu usuário não está ligado a um cadastro de pessoa.");
        await pessoaExiste(pessoa);
        const ini = instante(b.inicio, "Início"), fim = instante(b.fim, "Fim");
        if (fim <= ini) throw new Erro("O fim precisa ser depois do início.");
        const { data: cg } = await supabase.from("gestao_carregadores").select("id, manutencao_ate").eq("id", String(b.carregador_id)).eq("ativo", true).maybeSingle();
        if (!cg) throw new Erro("Carregador não encontrado.", 404);
        if (cg.manutencao_ate && cg.manutencao_ate >= hojeBR()) throw new Erro("Este carregador está em manutenção até " + cg.manutencao_ate.split("-").reverse().join("/") + ".", 409);
        let veic: string | null = null;
        if (b.veiculo_id) {
          const { data: v } = await supabase.from("gestao_veiculos").select("id, tipo").eq("id", String(b.veiculo_id)).eq("ativo", true).maybeSingle();
          if (!v || v.tipo === "combustao") throw new Erro("Escolha um carro elétrico ou híbrido.");
          veic = v.id;
        }
        const { data: choque } = await supabase.from("gestao_carregador_reservas").select("id").eq("carregador_id", cg.id).eq("cancelada", false).lt("inicio", fim).gt("fim", ini).limit(1);
        if (choque && choque.length) throw new Erro("Este carregador já está reservado nesse horário.", 409);
        const { data: n, error } = await supabase.from("gestao_carregador_reservas").insert({ carregador_id: cg.id, pessoa_id: pessoa, veiculo_id: veic, inicio: ini, fim, criado_por: c.username }).select("id").single();
        if (error) throw new Erro(error.message, 500);
        await audit("reservar_carregador", "carregador", n.id);
        return ok({}, H);
      }
      case "carregador_cancelar_reserva": {
        area("gestao_carregadores");
        let q = supabase.from("gestao_carregador_reservas").update({ cancelada: true }).eq("id", String(b.id));
        if (!gestor) q = q.eq("pessoa_id", c.employeeId ?? -1);
        await q;
        await audit("cancelar_reserva_carregador", "carregador", String(b.id));
        return ok({}, H);
      }

      // ── água: reservatórios, leituras e pastilhas de cloro ──
      case "agua_listar": {
        area("gestao_consumo");
        const de = new Date(Date.now() - 8 * 86400_000).toISOString();
        const [{ data: rv }, { data: cf }, { data: ls }, { data: pa }, { data: av }] = await Promise.all([
          supabase.from("gestao_agua_reservatorios").select("*").eq("ativo", true).order("ordem"),
          supabase.from("gestao_agua_config").select("*").eq("id", 1).maybeSingle(),
          supabase.from("gestao_agua_leituras").select("id, reservatorio_id, nivel_pct, origem, pessoa_id, obs, lido_em, foto_path").eq("cancelada", false).gte("lido_em", de).order("lido_em", { ascending: false }).limit(500),
          supabase.from("gestao_agua_pastilhas").select("*").eq("cancelado", false).order("data", { ascending: false }).order("criado_em", { ascending: false }).limit(60),
          supabase.from("gestao_agua_avisos").select("data_troca, dias_antes, enviado_em, entregues").order("enviado_em", { ascending: false }).limit(30),
        ]);
        // última leitura de cada reservatório, mesmo fora dos 8 dias
        const ultimas: Record<string, any> = {};
        for (const r of rv ?? []) {
          const { data: u } = await supabase.from("gestao_agua_leituras").select("id, reservatorio_id, nivel_pct, origem, pessoa_id, obs, lido_em, foto_path").eq("reservatorio_id", r.id).eq("cancelada", false).order("lido_em", { ascending: false }).limit(1);
          if (u && u[0]) ultimas[r.id] = u[0];
        }
        const nm = await nomes([...(ls ?? []).map((x: any) => x.pessoa_id), ...(pa ?? []).map((x: any) => x.pessoa_id), ...Object.values(ultimas).map((x: any) => x.pessoa_id)]);
        const mk = (x: any) => ({ ...x, nome: x.pessoa_id ? nm.get(x.pessoa_id) ?? "—" : (x.origem === "sensor" ? "Sensor" : "—"), tem_foto: !!x.foto_path, foto_path: undefined });
        return ok({
          agora: new Date().toISOString(), hoje: hojeBR(), gestor, employeeId: c.employeeId,
          reservatorios: rv ?? [], config: cf, ultimas: Object.fromEntries(Object.entries(ultimas).map(([k, v]) => [k, mk(v)])),
          leituras: (ls ?? []).map(mk), pastilhas: (pa ?? []).map((x: any) => ({ ...x, nome: nm.get(x.pessoa_id) ?? "—" })), avisos: av ?? [],
        }, H);
      }
      case "agua_leitura_registrar": {
        area("gestao_consumo");
        const { data: r } = await supabase.from("gestao_agua_reservatorios").select("id, capacidade_l").eq("id", String(b.reservatorio_id)).eq("ativo", true).maybeSingle();
        if (!r) throw new Erro("Reservatório não encontrado.", 404);
        let nivel = valor(b.nivel_pct);
        if (nivel === null && b.litros !== "" && b.litros != null) {
          const l = valor(b.litros);
          if (l === null || !r.capacidade_l) throw new Erro("Sem capacidade cadastrada; informe o nível em %.");
          nivel = Math.round((l / r.capacidade_l) * 1000) / 10;
        }
        if (nivel === null || nivel < 0 || nivel > 100) throw new Erro("Informe o nível entre 0 e 100%.");
        const pessoa = gestor && b.pessoa_id ? inteiro(b.pessoa_id, "Pessoa") : c.employeeId;
        const foto: string | null = b.foto_b64 ? await guardarArquivo(`agua/${r.id}`, b.foto_b64, false, 900_000) : null;
        const { data: n, error } = await supabase.from("gestao_agua_leituras").insert({ reservatorio_id: r.id, nivel_pct: nivel, origem: "manual", pessoa_id: pessoa, foto_path: foto, obs: orNull(b.obs, 300), criado_por: c.username }).select("id").single();
        if (error) { if (foto) await supabase.storage.from(BUCKET).remove([foto]); throw new Erro(error.message, 500); }
        await audit("lancar_leitura_agua", "agua", n.id, { nivel });
        return ok({}, H);
      }
      case "agua_leitura_cancelar": {
        area("gestao_consumo");
        let q = supabase.from("gestao_agua_leituras").update({ cancelada: true }).eq("id", String(b.id));
        if (!gestor) q = q.eq("pessoa_id", c.employeeId ?? -1);
        await q;
        await audit("cancelar_leitura_agua", "agua", String(b.id));
        return ok({}, H);
      }
      case "agua_foto_url": {
        area("gestao_consumo");
        const { data: r } = await supabase.from("gestao_agua_leituras").select("foto_path").eq("id", String(b.id)).maybeSingle();
        if (!r?.foto_path) throw new Erro("Sem foto.", 404);
        return ok({ url: await urlAssinada(r.foto_path) }, H);
      }
      case "agua_pastilha_registrar": {
        area("gestao_consumo");
        const tipo = String(b.tipo);
        if (!["compra", "troca"].includes(tipo)) throw new Erro("Tipo inválido.");
        const pessoa = gestor && b.pessoa_id ? inteiro(b.pessoa_id, "Pessoa") : c.employeeId;
        const { data: n, error } = await supabase.from("gestao_agua_pastilhas").insert({ tipo, data: data(b.data, true), quantidade: orNull(b.quantidade, 60), lote: orNull(b.lote, 60), pessoa_id: pessoa, obs: orNull(b.obs, 300), criado_por: c.username }).select("id").single();
        if (error) throw new Erro(error.message, 500);
        await audit("pastilha_agua_" + tipo, "agua", n.id);
        return ok({}, H);
      }
      case "agua_pastilha_cancelar": {
        area("gestao_consumo");
        let q = supabase.from("gestao_agua_pastilhas").update({ cancelado: true }).eq("id", String(b.id));
        if (!gestor) q = q.eq("pessoa_id", c.employeeId ?? -1);
        await q;
        await audit("cancelar_pastilha_agua", "agua", String(b.id));
        return ok({}, H);
      }
      case "agua_config_salvar": {
        area("gestao_consumo"); soGestor();
        const ciclo = inteiro(b.ciclo_dias, "Ciclo"), am = inteiro(b.limite_amarelo, "Limite amarelo"), vm = inteiro(b.limite_vermelho, "Limite vermelho");
        if (ciclo < 1 || ciclo > 365) throw new Erro("Ciclo entre 1 e 365 dias.");
        if (vm < 1 || am > 99 || vm >= am) throw new Erro("O vermelho precisa ser menor que o amarelo.");
        const { error: e1 } = await supabase.from("gestao_agua_config").update({ ciclo_dias: ciclo, limite_amarelo: am, limite_vermelho: vm }).eq("id", 1);
        if (e1) throw new Erro(e1.message, 500);
        for (const r of Array.isArray(b.reservatorios) ? b.reservatorios : []) {
          const cap = r.capacidade_l === "" || r.capacidade_l == null ? null : inteiro(r.capacidade_l, "Capacidade");
          if (cap !== null && (cap < 1 || cap > 10_000_000)) throw new Erro("Capacidade inválida.");
          await supabase.from("gestao_agua_reservatorios").update({ capacidade_l: cap }).eq("id", String(r.id));
        }
        await audit("config_agua", "agua", "1");
        return ok({}, H);
      }

      // ── ponto (somente leitura; virá do sistema de ponto eletrônico) ──
      case "ponto_resumo": {
        area("gestao_ponto");
        let q = supabase.from("gestao_ponto_banco").select("*").eq("cancelado", false).order("data", { ascending: false }).order("criado_em", { ascending: false }).limit(1000);
        if (!gestor) q = q.eq("pessoa_id", c.employeeId ?? -1);
        const { data: ls } = await q;
        const nm = await nomes((ls ?? []).map((l: any) => l.pessoa_id));
        const saldo = new Map<number, number>();
        (ls ?? []).forEach((l: any) => saldo.set(l.pessoa_id, (saldo.get(l.pessoa_id) ?? 0) + l.minutos));
        return ok({
          gestor, conectado: false,
          saldos: [...saldo.entries()].map(([id, minutos]) => ({ pessoa_id: id, nome: nm.get(id) ?? "—", minutos })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
          lancamentos: (ls ?? []).slice(0, 150).map((l: any) => ({ ...l, nome: nm.get(l.pessoa_id) ?? "—" })),
        }, H);
      }

      // ── humor diário ("Como estou hoje") ──
      case "humor_meu": {
        area("gestao_humor");
        if (!c.employeeId) throw new Erro("Seu usuário não está ligado a um cadastro de pessoa.");
        const { data: hs } = await supabase.from("gestao_humor").select("data, nivel, comentario").eq("pessoa_id", c.employeeId).order("data", { ascending: false }).limit(30);
        return ok({ hoje: hojeBR(), historico: hs ?? [] }, H);
      }
      case "humor_registrar": {
        area("gestao_humor");
        const pessoa = gestor && b.pessoa_id ? inteiro(b.pessoa_id, "Pessoa") : c.employeeId;
        if (!pessoa) throw new Erro("Seu usuário não está ligado a um cadastro de pessoa.");
        await pessoaExiste(pessoa);
        const nivel = inteiro(b.nivel, "Nível"); if (nivel < 1 || nivel > 5) throw new Erro("Escolha uma carinha.");
        const { error } = await supabase.from("gestao_humor").upsert({ pessoa_id: pessoa, data: hojeBR(), nivel, comentario: orNull(b.comentario, 400), registrado_por: c.username }, { onConflict: "pessoa_id,data" });
        if (error) throw new Erro(error.message, 500);
        return ok({}, H);
      }
      case "humor_relatorio": {
        area("gestao_adm");
        const dia = data(b.dia) ?? hojeBR();
        const ini = new Date(dia + "T00:00:00Z"); ini.setUTCDate(ini.getUTCDate() - 29);
        const { data: hs } = await supabase.from("gestao_humor").select("pessoa_id, data, nivel, comentario").gte("data", ini.toISOString().slice(0, 10)).lte("data", dia).order("data", { ascending: false }).limit(3000);
        const nm = await nomes((hs ?? []).map((h: any) => h.pessoa_id));
        const { data: ps } = await supabase.from("odoo_hr_employee").select("id, department_name").in("id", [...new Set((hs ?? []).map((h: any) => h.pessoa_id))]);
        const dep = new Map((ps ?? []).map((x: any) => [x.id, x.department_name]));
        const reg = (hs ?? []).map((h: any) => ({ ...h, nome: nm.get(h.pessoa_id) ?? "—", dep: dep.get(h.pessoa_id) ?? null }));
        const { count: ativos } = await supabase.from("odoo_hr_employee").select("id", { count: "exact", head: true }).eq("active", true);
        return ok({ dia, ativos: ativos ?? 0, registros: reg }, H);
      }

      // ── documentos e certificados ──
      case "docs_listar": {
        area("gestao_docs");
        const { data: ds } = await supabase.from("gestao_pessoa_documentos").select("*").eq("cancelado", false).order("validade", { ascending: true, nullsFirst: false }).limit(2000);
        const nm = await nomes((ds ?? []).map((d: any) => d.pessoa_id));
        const { data: tec } = await supabase.from("odoo_hr_employee").select("id, name, department_name").eq("active", true).in("department_name", ["Team Service", "Engineering", "Engenharia", "Logistic", "After Sales"]).order("name");
        return ok({ hoje: hojeBR(), tecnicos: tec ?? [], docs: (ds ?? []).map((d: any) => ({ ...d, nome: nm.get(d.pessoa_id) ?? "—", tem_arquivo: !!d.arquivo_path, arquivo_path: undefined })) }, H);
      }
      case "docs_salvar": {
        area("gestao_docs");
        const pessoa = inteiro(b.pessoa_id, "Pessoa"); await pessoaExiste(pessoa);
        const tipo = txt(b.tipo, 30); if (!tipo) throw new Erro("Escolha o tipo do documento.");
        const arq = b.arquivo_b64 ? await guardarArquivo(`docs/${pessoa}`, b.arquivo_b64, true, 1_500_000) : null;
        const emissao = data(b.emissao), validade = data(b.validade);
        if (emissao && validade && validade < emissao) throw new Erro("A validade não pode ser antes da emissão.");
        const { data: n, error } = await supabase.from("gestao_pessoa_documentos").insert({ pessoa_id: pessoa, tipo, titulo: orNull(b.titulo, 120), emissao, validade, arquivo_path: arq, criado_por: c.username }).select("id").single();
        if (error) { if (arq) await supabase.storage.from(BUCKET).remove([arq]); throw new Erro(error.message, 500); }
        await audit("criar_documento_pessoa", "documento", n.id, { pessoa_id: pessoa, tipo });
        return ok({}, H);
      }
      case "docs_validar": {
        area("gestao_docs");
        const val = b.validado !== false;
        await supabase.from("gestao_pessoa_documentos").update({ validado: val, validado_por: val ? c.username : null, validado_em: val ? new Date().toISOString() : null }).eq("id", String(b.id));
        await audit(val ? "validar_documento_pessoa" : "desvalidar_documento_pessoa", "documento", String(b.id));
        return ok({}, H);
      }
      case "docs_cancelar": {
        area("gestao_docs");
        await supabase.from("gestao_pessoa_documentos").update({ cancelado: true }).eq("id", String(b.id));
        await audit("cancelar_documento_pessoa", "documento", String(b.id));
        return ok({}, H);
      }
      case "docs_url": {
        area("gestao_docs");
        const { data: r } = await supabase.from("gestao_pessoa_documentos").select("arquivo_path").eq("id", String(b.id)).maybeSingle();
        if (!r?.arquivo_path) throw new Erro("Sem arquivo.", 404);
        return ok({ url: await urlAssinada(r.arquivo_path) }, H);
      }

      // ── visão do gestor (ADM) ──
      case "adm_resumo": {
        area("gestao_adm");
        const hoje = hojeBR(), agora = new Date().toISOString();
        const em7 = new Date(Date.now() + 7 * 86400_000).toISOString();
        const [vi, ve, rs, ag, sa, ho, dc, tec] = await Promise.all([
          supabase.from("gestao_viagens").select("id, pessoa_id, destino, data_ida, passagem_comprada_em").eq("cancelada", false).gte("data_ida", hoje).limit(300),
          supabase.from("gestao_veiculos").select("id, placa, modelo, km_atual, proxima_manutencao_data, proxima_manutencao_km").eq("ativo", true),
          supabase.from("gestao_veiculo_reservas").select("id, veiculo_id, pessoa_id, inicio, fim").eq("cancelada", false).gte("fim", agora).lt("inicio", em7).limit(100),
          supabase.from("gestao_agenda_eventos").select("id, pessoa_id, titulo, inicio, fim").eq("cancelado", false).gte("fim", agora).lt("inicio", em7).limit(300),
          supabase.from("gestao_sala_reservas").select("id, sala_id, titulo, inicio, fim, pessoa_id").eq("cancelada", false).gte("fim", agora).lt("inicio", new Date(Date.now() + 86400_000).toISOString()).limit(100),
          supabase.from("gestao_humor").select("pessoa_id, nivel").eq("data", hoje),
          supabase.from("gestao_pessoa_documentos").select("id, pessoa_id, tipo, validade, validado").eq("cancelado", false),
          supabase.from("odoo_hr_employee").select("id", { count: "exact", head: true }).eq("active", true),
        ]);
        const viagens = (vi.data ?? []).map((v: any) => {
          const dias = diasEntre(hoje, v.data_ida);
          const estado = v.passagem_comprada_em ? (diasEntre(v.passagem_comprada_em, v.data_ida) >= 15 ? "ok" : "fora") : (dias < 15 ? "fora" : "sem");
          return { id: v.id, estado };
        });
        const carros = (ve.data ?? []).map((v: any) => {
          const d = v.proxima_manutencao_data ? diasEntre(hoje, v.proxima_manutencao_data) : null;
          const kmRest = v.proxima_manutencao_km != null && v.km_atual != null ? v.proxima_manutencao_km - v.km_atual : null;
          const alerta = (d !== null && d < 0) || (kmRest !== null && kmRest < 0) ? "vencida" : ((d !== null && d <= 30) || (kmRest !== null && kmRest <= 1000)) ? "perto" : null;
          return { id: v.id, placa: v.placa, modelo: v.modelo, alerta, dias: d, km_restante: kmRest };
        });
        const emUso = (rs.data ?? []).filter((r: any) => r.inicio <= agora && r.fim >= agora).length;
        const docs = (dc.data ?? []).map((d: any) => ({ estado: !d.validado ? "pendente" : "", venc: d.validade ? diasEntre(hoje, d.validade) : null }));
        const hum = ho.data ?? [];
        return ok({
          hoje,
          viagens: { total: viagens.length, fora: viagens.filter((x) => x.estado === "fora").length, sem: viagens.filter((x) => x.estado === "sem").length, ok: viagens.filter((x) => x.estado === "ok").length },
          carros: { total: carros.length, alertas: carros.filter((x) => x.alerta).length, vencidas: carros.filter((x) => x.alerta === "vencida").length, em_uso: emUso, lista: carros.filter((x) => x.alerta) },
          reservas_carro: (rs.data ?? []).length,
          agenda: { semana: (ag.data ?? []).length, hoje: (ag.data ?? []).filter((e: any) => e.inicio.slice(0, 10) <= hoje && e.fim.slice(0, 10) >= hoje).length },
          salas: { hoje: (sa.data ?? []).length },
          humor: { respostas: hum.length, ativos: tec.count ?? 0, media: hum.length ? Math.round((hum.reduce((s: number, h: any) => s + h.nivel, 0) / hum.length) * 10) / 10 : null, baixo: hum.filter((h: any) => h.nivel <= 2).length },
          docs: { total: docs.length, vencidos: docs.filter((d) => d.venc !== null && d.venc < 0).length, vencendo: docs.filter((d) => d.venc !== null && d.venc >= 0 && d.venc <= 30).length, pendentes: docs.filter((d) => d.estado === "pendente").length },
        }, H);
      }

      default:
        return err("Ação desconhecida", H, 400);
    }
  } catch (e: any) {
    if (e instanceof Erro) return err(e.message, H, e.status);
    return err("Erro interno: " + String(e.message ?? e).slice(0, 200), H, 500);
  }
});
