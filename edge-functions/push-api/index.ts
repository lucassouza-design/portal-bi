// Edge Function: push-api (avisos push do app do colaborador /app)
// Autenticação: JWT da portal-auth (usuário) ou service_role (cron, ação "disparar").
// Ações do usuário: chave (chave pública VAPID), inscrever, cancelar, status, teste (só admin, envia para os próprios aparelhos).
// Ações do cron: disparar (regra da agenda de massagem; ver docs/app-colaborador.md) e agua_pastilhas (aviso diário da troca de pastilhas de cloro).
// Secrets: SERVICE_ROLE, JWT_SECRET (já usados pela avisos-api), VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT (mailto:...).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = "https://igsoruvlyvydocdfatde.supabase.co";
const SERVICE = Deno.env.get("SERVICE_ROLE") ?? "";
const JWT_SECRET = Deno.env.get("JWT_SECRET") ?? "";
const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC") ?? "";
const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE") ?? "";
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:ti@mcpack.com.br";
const supabase = createClient(SUPABASE_URL, SERVICE);
if (VAPID_PUBLIC && VAPID_PRIVATE) webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);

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
const ok = (d: object, h: Record<string, string>) => new Response(JSON.stringify({ ok: true, ...d }), { headers: h });
const err = (m: string, h: Record<string, string>, s = 400) => new Response(JSON.stringify({ ok: false, error: m }), { status: s, headers: h });
const hojeSP = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());

type Sub = { id: string; usuario_id: number; endpoint: string; p256dh: string; auth: string };

// Envia o mesmo aviso para uma lista de inscrições; desativa as expiradas (404/410).
async function enviar(subs: Sub[], payload: object) {
  let entregues = 0, falhas = 0;
  const body = JSON.stringify(payload);
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 3600, urgency: "high" });
      entregues++;
      await supabase.from("portal_push_inscricoes").update({ ultimo_envio_em: new Date().toISOString(), ultimo_erro: null }).eq("id", s.id);
    } catch (e: any) {
      falhas++;
      const gone = e?.statusCode === 404 || e?.statusCode === 410;
      await supabase.from("portal_push_inscricoes").update({ ativo: gone ? false : true, ultimo_erro: String(e?.statusCode ?? e?.message ?? e).slice(0, 200) }).eq("id", s.id);
    }
  }));
  return { entregues, falhas };
}

// Reserva o envio (um por semana e tipo). Devolve true só para quem conseguiu reservar.
async function reservar(data: string, tipo: string): Promise<boolean> {
  const { data: r } = await supabase.from("massagem_push_envios").upsert({ data_atendimento: data, tipo }, { onConflict: "data_atendimento,tipo", ignoreDuplicates: true }).select();
  return (r ?? []).length > 0;
}

async function inscricoesDe(usuarios: number[]): Promise<Sub[]> {
  if (!usuarios.length) return [];
  const { data } = await supabase.from("portal_push_inscricoes").select("id, usuario_id, endpoint, p256dh, auth").eq("ativo", true).in("usuario_id", usuarios);
  return (data ?? []) as Sub[];
}

// Regra da agenda: a semana da reunião de hoje (segunda) abre para os prioritários; quando acabam os 30 min
// ou todos os prioritários responderam, abre para todos.
async function disparar() {
  const hoje = hojeSP();
  const { data: w } = await supabase.from("massagem_semanas").select("data_atendimento, prioridade_ate, liberado").eq("data_reuniao", hoje).eq("liberado", true).maybeSingle();
  if (!w) return { acao: "sem semana liberada hoje" };
  const dia = w.data_atendimento as string;
  const limite = Date.parse(dia + "T16:00:00Z"); // terça 13:00 em São Paulo (UTC-3)
  if (Date.now() >= limite) return { acao: "prazo encerrado" };
  const [{ data: pr }, { data: rs }] = await Promise.all([
    supabase.from("massagem_prioridades").select("employee_id, recusou").eq("data_atendimento", dia),
    supabase.from("massagem_reservas").select("employee_id").eq("data_atendimento", dia),
  ]);
  const reservados = new Set((rs ?? []).map((x: any) => x.employee_id));
  const prioritarios = (pr ?? []).filter((x: any) => !x.recusou).map((x: any) => x.employee_id as number);
  const respondeu = new Set([...(pr ?? []).filter((x: any) => x.recusou).map((x: any) => x.employee_id), ...reservados]);
  const pendentes = prioritarios.filter((e) => !reservados.has(e));
  const out: Record<string, unknown> = { semana: dia };

  // 1) lista abriu: avisa os prioritários
  if (await reservar(dia, "prioritarios")) {
    const { data: us } = await supabase.from("usuarios_portal").select("id").eq("ativo", true).in("odoo_employee_id", prioritarios.length ? prioritarios : [-1]);
    const subs = await inscricoesDe((us ?? []).map((u: any) => u.id));
    const r = await enviar(subs, { tipo: "prioritarios", title: "Sua vez de agendar a massagem", body: "A agenda abriu para quem esteve na reunião. Toque para agendar.", url: "./#massagem", tag: "massagem-prioritarios-" + dia });
    await supabase.from("massagem_push_envios").update({ destinatarios: subs.length, ...r }).eq("data_atendimento", dia).eq("tipo", "prioritarios");
    out.prioritarios = { destinatarios: subs.length, ...r };
  }

  // 2) prioridade acabou ou todos os prioritários responderam: avisa todo mundo que ainda não respondeu
  const aberta = Date.now() >= Date.parse(w.prioridade_ate as string) || pendentes.length === 0;
  if (aberta && await reservar(dia, "todos")) {
    const { data: us } = await supabase.from("usuarios_portal").select("id, odoo_employee_id").eq("ativo", true);
    const alvo = (us ?? []).filter((u: any) => !respondeu.has(u.odoo_employee_id)).map((u: any) => u.id as number);
    const subs = await inscricoesDe(alvo);
    const r = await enviar(subs, { tipo: "todos", title: "Horários de massagem liberados", body: "A agenda está aberta para todos. Toque para agendar.", url: "./#massagem", tag: "massagem-todos-" + dia });
    await supabase.from("massagem_push_envios").update({ destinatarios: subs.length, ...r }).eq("data_atendimento", dia).eq("tipo", "todos");
    out.todos = { destinatarios: subs.length, ...r };
  }
  return out;
}


// Aviso das pastilhas de cloro: próxima troca = última troca + ciclo; avisa nos dias de antecedência configurados (padrão 3, 2 e 1),
// uma vez por data de troca e antecedência, para os usuários da tabela gestao_agua_destinatarios (independe de terem a aba Água).
async function aguaPastilhas() {
  const hoje = hojeSP();
  const { data: cf } = await supabase.from("gestao_agua_config").select("ciclo_dias, avisos_dias").eq("id", 1).maybeSingle();
  const { data: tr } = await supabase.from("gestao_agua_pastilhas").select("data").eq("tipo", "troca").eq("cancelado", false).order("data", { ascending: false }).limit(1);
  if (!cf || !tr || !tr[0]) return { acao: "sem troca registrada" };
  const prox = new Date(Date.parse((tr[0].data as string) + "T12:00:00Z") + (cf.ciclo_dias as number) * 86400000).toISOString().slice(0, 10);
  const dias = Math.round((Date.parse(prox + "T12:00:00Z") - Date.parse(hoje + "T12:00:00Z")) / 86400000);
  if (!(cf.avisos_dias as number[]).includes(dias)) return { acao: "nenhum aviso hoje", proxima_troca: prox, dias };
  const { data: r } = await supabase.from("gestao_agua_avisos").upsert({ data_troca: prox, dias_antes: dias }, { onConflict: "data_troca,dias_antes", ignoreDuplicates: true }).select();
  if (!(r ?? []).length) return { acao: "aviso já enviado", proxima_troca: prox, dias };
  const { data: ar } = await supabase.from("gestao_agua_destinatarios").select("usuario_id");
  const { data: us } = await supabase.from("usuarios_portal").select("id").eq("ativo", true).in("id", (ar ?? []).map((x: any) => x.usuario_id).concat([-1]));
  const subs = await inscricoesDe((us ?? []).map((u: any) => u.id));
  const quando = dias === 1 ? "amanhã" : "em " + dias + " dias";
  const out = await enviar(subs, { tipo: "agua", title: "Trocar a pastilha de cloro", body: "Trocar a pastilha da caixa de reuso " + quando + " (" + prox.split("-").reverse().join("/") + ").", url: "./#agua", tag: "agua-pastilha-" + prox + "-" + dias });
  await supabase.from("gestao_agua_avisos").update({ destinatarios: subs.length, entregues: out.entregues }).eq("data_troca", prox).eq("dias_antes", dias);
  return { acao: "aviso enviado", proxima_troca: prox, dias, destinatarios: subs.length, ...out };
}

Deno.serve(async (req) => {
  const H = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: H });
  if (!JWT_SECRET || !SERVICE) return err("Serviço mal configurado.", H, 500);
  try {
    const b = await req.json().catch(() => ({}));
    const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    // Cron: service_role
    if (b.action === "disparar") {
      if (token !== SERVICE) return err("Não autorizado", H, 401);
      if (!VAPID_PUBLIC || !VAPID_PRIVATE) return err("VAPID não configurado", H, 500);
      return ok(await disparar(), H);
    }
    if (b.action === "agua_pastilhas") {
      if (token !== SERVICE) return err("Não autorizado", H, 401);
      if (!VAPID_PUBLIC || !VAPID_PRIVATE) return err("VAPID não configurado", H, 500);
      return ok(await aguaPastilhas(), H);
    }
    const pl = token ? await verifyJWT(token) : null;
    if (!pl) return err("Não autenticado", H, 401);
    const { data: u } = await supabase.from("usuarios_portal").select("id, ativo, is_admin").eq("id", pl.uid).maybeSingle();
    if (!u || !u.ativo) return err("Não autenticado", H, 401);

    if (b.action === "chave") {
      if (!VAPID_PUBLIC || !VAPID_PRIVATE) return err("Avisos indisponíveis", H, 503);
      return ok({ publicKey: VAPID_PUBLIC }, H);
    }
    if (b.action === "inscrever") {
      const s = b.subscription ?? {};
      const endpoint = String(s.endpoint ?? ""), p256dh = String(s.keys?.p256dh ?? ""), auth = String(s.keys?.auth ?? "");
      if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth) return err("Inscrição inválida", H);
      const { error } = await supabase.from("portal_push_inscricoes").upsert({ usuario_id: u.id, endpoint, p256dh, auth, user_agent: String(b.ua ?? req.headers.get("User-Agent") ?? "").slice(0, 300), ativo: true, ultimo_erro: null }, { onConflict: "endpoint" });
      if (error) return err(error.message, H, 500);
      return ok({}, H);
    }
    if (b.action === "cancelar") {
      await supabase.from("portal_push_inscricoes").update({ ativo: false }).eq("usuario_id", u.id).eq("endpoint", String(b.endpoint ?? ""));
      return ok({}, H);
    }
    if (b.action === "status") {
      const { data } = await supabase.from("portal_push_inscricoes").select("id").eq("usuario_id", u.id).eq("endpoint", String(b.endpoint ?? "")).eq("ativo", true).maybeSingle();
      return ok({ ativo: !!data }, H);
    }
    if (b.action === "teste") {
      if (!u.is_admin) return err("Só administrador", H, 403);
      const subs = await inscricoesDe([u.id]);
      const r = await enviar(subs, { tipo: "teste", title: "Teste de aviso", body: "Os avisos do app MCPack estão funcionando.", url: "./#massagem", tag: "teste" });
      return ok({ aparelhos: subs.length, ...r }, H);
    }
    return err("Ação inválida", H);
  } catch (e: any) {
    return err(String(e?.message ?? e).slice(0, 200), H, 500);
  }
});
