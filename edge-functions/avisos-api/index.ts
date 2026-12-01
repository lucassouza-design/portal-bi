// Edge Function: avisos-api (popups de parabéns do portal)
// Autenticação: JWT da portal-auth (mesmo JWT_SECRET). Dados só via service_role.
// Ações: aviso_hoje (o que mostrar agora para quem entrou) e aviso_visto (marca como visto no dia).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://igsoruvlyvydocdfatde.supabase.co";
const SERVICE = Deno.env.get("SERVICE_ROLE") ?? "";
const JWT_SECRET = Deno.env.get("JWT_SECRET") ?? "";
const supabase = createClient(SUPABASE_URL, SERVICE);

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

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
// Dia de hoje no fuso de São Paulo (AAAA-MM-DD).
const hojeSP = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
function primeiroNome(n: string | null | undefined) {
  const p = String(n ?? "").trim().split(/\s+/)[0] ?? "";
  return p === p.toUpperCase() ? p.charAt(0) + p.slice(1).toLowerCase() : p;
}

Deno.serve(async (req) => {
  const H = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: H });
  if (!JWT_SECRET || !SERVICE) return err("Serviço mal configurado.", H, 500);
  try {
    const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    const pl = token ? await verifyJWT(token) : null;
    if (!pl) return err("Não autenticado", H, 401);
    const { data: u } = await supabase.from("usuarios_portal").select("id, nome, ativo, odoo_employee_id").eq("id", pl.uid).maybeSingle();
    if (!u || !u.ativo) return err("Não autenticado", H, 401);
    const b = await req.json();
    const hoje = hojeSP();

    if (b.action === "aviso_hoje") {
      if (!u.odoo_employee_id) return ok({ avisos: [] }, H);
      const { data: e } = await supabase.from("odoo_hr_employee").select("name, data_admissao, department_name, active").eq("id", u.odoo_employee_id).maybeSingle();
      if (!e || !e.active) return ok({ avisos: [] }, H);
      const { data: p } = await supabase.from("pessoas_dados_pessoais").select("aniversario_dia, aniversario_mes").eq("odoo_employee_id", u.odoo_employee_id).maybeSingle();
      const { data: vistos } = await supabase.from("portal_avisos_vistos").select("tipo").eq("usuario_id", u.id).eq("referencia", hoje);
      const jaVistos = new Set((vistos ?? []).map((x: any) => x.tipo));
      const mes = Number(hoje.slice(5, 7)), dia = Number(hoje.slice(8, 10));
      const nome = primeiroNome(u.nome || e.name);
      const avisos: object[] = [];
      if (p?.aniversario_dia === dia && p?.aniversario_mes === mes && !jaVistos.has("aniversario")) {
        avisos.push({ tipo: "aniversario", nome, dia, mes_nome: MESES[mes - 1], setor: e.department_name ?? null });
      }
      if (e.data_admissao) {
        const ad = String(e.data_admissao);
        const anos = Number(hoje.slice(0, 4)) - Number(ad.slice(0, 4));
        if (Number(ad.slice(5, 7)) === mes && Number(ad.slice(8, 10)) === dia && anos >= 1 && !jaVistos.has("tempo_empresa")) {
          avisos.push({ tipo: "tempo_empresa", nome, anos, admissao: `${MESES[Number(ad.slice(5, 7)) - 1]} de ${ad.slice(0, 4)}`, setor: e.department_name ?? null });
        }
      }
      return ok({ avisos, hoje }, H);
    }

    if (b.action === "aviso_visto") {
      if (!["aniversario", "tempo_empresa"].includes(b.tipo)) return err("Tipo inválido", H);
      const { error } = await supabase.from("portal_avisos_vistos").upsert({ usuario_id: u.id, tipo: b.tipo, referencia: hoje }, { onConflict: "usuario_id,tipo,referencia", ignoreDuplicates: true });
      if (error) return err(error.message, H, 500);
      return ok({}, H);
    }

    return err("Ação desconhecida", H, 400);
  } catch (e: any) {
    return err("Erro interno: " + e.message, H, 500);
  }
});
