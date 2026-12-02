// Edge Function: odoo-vinculo-api  (Usuários e acessos > Acesso Odoo)
// Só admin do portal. Liga usuário do portal <-> funcionário/usuário do Odoo e ativa/desativa a licença (res.users.active).
// Não copia dados cadastrais entre os sistemas. Acesso a dados só via service_role.
// Deploy: supabase functions deploy odoo-vinculo-api --no-verify-jwt
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://igsoruvlyvydocdfatde.supabase.co";
const SERVICE = Deno.env.get("SERVICE_ROLE") ?? "";
const JWT_SECRET = Deno.env.get("JWT_SECRET") ?? "";
const ODOO_URL = Deno.env.get("ODOO_URL") ?? "";
const ODOO_DB = Deno.env.get("ODOO_DB") ?? "";
const ODOO_USER = Deno.env.get("ODOO_USER") ?? "";
const ODOO_PASSWORD = Deno.env.get("ODOO_PASSWORD") ?? "";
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
const ok = (d: object, h: Record<string, string>) => new Response(JSON.stringify({ ok: true, ...d }), { headers: h });
const err = (m: string, h: Record<string, string>, s = 400) => new Response(JSON.stringify({ ok: false, error: m }), { status: s, headers: h });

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
async function requireAdmin(req: Request) {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
  const pl = token ? await verifyJWT(token) : null;
  if (!pl) return null;
  const { data: u } = await supabase.from("usuarios_portal").select("id, username, ativo, is_admin").eq("id", pl.uid).maybeSingle();
  return u && u.ativo && u.is_admin ? { id: u.id as number, username: u.username as string } : null;
}

// ── Odoo ──
async function rpc(service: string, method: string, args: unknown[]) {
  const r = await fetch(ODOO_URL, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "call", params: { service, method, args }, id: 1 }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.data?.message ?? j.error.message ?? "Erro no Odoo");
  return j.result;
}
let _uid: number | null = null;
async function odoo(model: string, method: string, args: unknown[], kw: Record<string, unknown> = {}) {
  if (!ODOO_URL || !ODOO_DB || !ODOO_USER || !ODOO_PASSWORD) throw new Error("Odoo não configurado.");
  if (!_uid) _uid = await rpc("common", "authenticate", [ODOO_DB, ODOO_USER, ODOO_PASSWORD, {}]);
  if (!_uid) throw new Error("Login no Odoo falhou.");
  return rpc("object", "execute_kw", [ODOO_DB, _uid, ODOO_PASSWORD, model, method, args, { context: { active_test: false }, ...kw }]);
}
const EMP_FIELDS = ["id", "name", "work_email", "x_matricula_mcpack", "user_id", "active", "department_id"];
const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const normMat = (v: unknown) => String(v ?? "").trim().replace(/^0+(?=\d)/, "");
const emp = (e: any) => e ? {
  id: e.id, name: e.name, email: e.work_email || null, matricula: e.x_matricula_mcpack || null, ativo: e.active !== false,
  departamento: Array.isArray(e.department_id) ? e.department_id[1] : null,
  user_id: Array.isArray(e.user_id) ? e.user_id[0] : null,
} : null;

Deno.serve(async (req) => {
  const H = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: H });
  if (!JWT_SECRET || !SERVICE) return err("Serviço mal configurado.", H, 500);
  try {
    const admin = await requireAdmin(req);
    if (!admin) return err("Sem permissão", H, 403);
    const b = await req.json();
    const audit = (acao: string, id: number, detalhes: object) =>
      supabase.from("rh_auditoria").insert({ usuario: admin.username, acao, entidade: "odoo_vinculo", entidade_id: String(id), detalhes });

    switch (b.action) {
      // Situação de todos os usuários do portal: vínculo + dados atuais lidos do Odoo.
      case "list": {
        const { data: us } = await supabase.from("usuarios_portal").select("id, username, nome, ativo, odoo_employee_id");
        const { data: vs } = await supabase.from("portal_odoo_vinculo").select("usuario_id, odoo_employee_id, odoo_user_id");
        const vmap = new Map((vs ?? []).map((v: any) => [v.usuario_id, v]));
        const empIds = (vs ?? []).map((v: any) => v.odoo_employee_id);
        const emps = empIds.length ? await odoo("hr.employee", "read", [empIds], { fields: EMP_FIELDS }) : [];
        const em = new Map(emps.map((e: any) => [e.id, emp(e)]));
        const userIds = [...new Set(emps.map((e: any) => (Array.isArray(e.user_id) ? e.user_id[0] : null)).filter(Boolean))] as number[];
        const users = userIds.length ? await odoo("res.users", "read", [userIds], { fields: ["id", "login", "active", "share"] }) : [];
        const um = new Map(users.map((x: any) => [x.id, x]));

        // Sugestão para quem ainda não tem vínculo: e-mail (usuário do portal ou e-mail de trabalho) ou matrícula.
        const semVinculo = (us ?? []).filter((u: any) => !vmap.has(u.id));
        let sugestoes = new Map<number, any>();
        if (semVinculo.length) {
          const todos = await odoo("hr.employee", "search_read", [[]], { fields: EMP_FIELDS, limit: 1000 });
          const jaLigados = new Set(empIds);
          const livres = todos.filter((e: any) => !jaLigados.has(e.id));
          const { data: pes } = await supabase.from("odoo_hr_employee").select("id, matricula, work_email").in("id", semVinculo.map((u: any) => u.odoo_employee_id).filter(Boolean));
          const pmap = new Map((pes ?? []).map((p: any) => [p.id, p]));
          for (const u of semVinculo) {
            const p: any = pmap.get(u.odoo_employee_id) ?? {};
            const emails = [u.username, p.work_email].map(norm).filter(Boolean);
            const mat = normMat(p.matricula);
            const hit = livres.find((e: any) => emails.includes(norm(e.work_email))) ?? (mat ? livres.find((e: any) => normMat(e.x_matricula_mcpack) === mat) : null);
            if (hit) sugestoes.set(u.id, emp(hit));
          }
        }
        const linhas = (us ?? []).map((u: any) => {
          const v: any = vmap.get(u.id);
          const e: any = v ? em.get(v.odoo_employee_id) : null;
          const usr: any = e?.user_id ? um.get(e.user_id) : null;
          return {
            usuario_id: u.id, vinculado: !!v, funcionario: e,
            acesso: !!(usr && usr.active), login: usr?.login ?? null, user_id: usr?.id ?? null,
            tipo: usr ? (usr.share ? "portal" : "interno") : null, nome: u.nome ?? null,
            sugestao: sugestoes.get(u.id) ?? null,
          };
        });
        return ok({ linhas }, H);
      }

      // Busca funcionários do Odoo por nome, e-mail, matrícula ou ID, para vincular.
      case "buscar": {
        const q = String(b.q ?? "").trim().slice(0, 80);
        if (q.length < 2) return ok({ funcionarios: [] }, H);
        const dom: unknown[] = /^\d+$/.test(q)
          ? ["|", "|", ["id", "=", Number(q)], ["x_matricula_mcpack", "=", q], ["name", "ilike", q]]
          : ["|", "|", ["name", "ilike", q], ["work_email", "ilike", q], ["x_matricula_mcpack", "ilike", q]];
        const rs = await odoo("hr.employee", "search_read", [dom], { fields: EMP_FIELDS, limit: 15, order: "name asc" });
        const { data: vs } = await supabase.from("portal_odoo_vinculo").select("usuario_id, odoo_employee_id").in("odoo_employee_id", rs.map((r: any) => r.id));
        const ocupado = new Map((vs ?? []).map((v: any) => [v.odoo_employee_id, v.usuario_id]));
        return ok({ funcionarios: rs.map((r: any) => ({ ...emp(r), ligado_a: ocupado.get(r.id) ?? null })) }, H);
      }

      case "vincular": {
        const uid = Number(b.usuario_id), eid = Number(b.odoo_employee_id);
        if (!Number.isInteger(uid) || !Number.isInteger(eid)) return err("Dados inválidos", H);
        const { data: u } = await supabase.from("usuarios_portal").select("id, username").eq("id", uid).maybeSingle();
        if (!u) return err("Usuário não encontrado", H, 404);
        const rs = await odoo("hr.employee", "read", [[eid]], { fields: EMP_FIELDS });
        if (!rs.length) return err("Funcionário não encontrado no Odoo", H, 404);
        const { data: outro } = await supabase.from("portal_odoo_vinculo").select("usuario_id").eq("odoo_employee_id", eid).neq("usuario_id", uid).maybeSingle();
        if (outro) return err("Este funcionário do Odoo já está ligado a outro usuário do portal.", H, 409);
        const e = emp(rs[0])!;
        const { error } = await supabase.from("portal_odoo_vinculo").upsert({ usuario_id: uid, odoo_employee_id: eid, odoo_user_id: e.user_id, vinculado_em: new Date().toISOString(), vinculado_por: admin.username });
        if (error) return err(error.message, H, 500);
        await audit("vincular_odoo", uid, { odoo_employee_id: eid, odoo_user_id: e.user_id });
        return ok({}, H);
      }

      case "desvincular": {
        const uid = Number(b.usuario_id);
        if (!Number.isInteger(uid)) return err("Dados inválidos", H);
        await supabase.from("portal_odoo_vinculo").delete().eq("usuario_id", uid);
        await audit("desvincular_odoo", uid, {});
        return ok({}, H);
      }

      // Liga/desliga o usuário no Odoo (res.users.active). Não cria usuário novo.
      case "acesso": {
        const uid = Number(b.usuario_id);
        if (!Number.isInteger(uid) || typeof b.ativo !== "boolean") return err("Dados inválidos", H);
        if (uid === admin.id) return err("Você não pode alterar o seu próprio acesso ao Odoo por aqui.", H);
        const { data: v } = await supabase.from("portal_odoo_vinculo").select("odoo_employee_id").eq("usuario_id", uid).maybeSingle();
        if (!v) return err("Vincule o funcionário do Odoo primeiro.", H, 409);
        const rs = await odoo("hr.employee", "read", [[v.odoo_employee_id]], { fields: EMP_FIELDS });
        const e = emp(rs[0]);
        if (!e?.user_id) return err("Este funcionário não tem usuário no Odoo. Crie o usuário no Odoo e depois atualize aqui.", H, 409);
        const [usr] = await odoo("res.users", "read", [[e.user_id]], { fields: ["id", "login", "active"] });
        if (!usr) return err("Usuário do Odoo não encontrado", H, 404);
        if (usr.login === ODOO_USER) return err("Este é o usuário da integração; não pode ser alterado por aqui.", H, 403);
        if (usr.id <= 2) return err("Usuário de sistema do Odoo; não pode ser alterado por aqui.", H, 403);
        if (usr.active !== b.ativo) await odoo("res.users", "write", [[usr.id], { active: b.ativo }]);
        await supabase.from("portal_odoo_vinculo").update({ odoo_user_id: usr.id }).eq("usuario_id", uid);
        await audit(b.ativo ? "ativar_odoo" : "desativar_odoo", uid, { odoo_user_id: usr.id, login: usr.login });
        return ok({ acesso: b.ativo }, H);
      }

      default:
        return err("Ação desconhecida", H);
    }
  } catch (e: any) {
    return err("Erro interno: " + String(e.message ?? e).slice(0, 200), H, 500);
  }
});
