// Edge Function: rh-api  (Portal do Colaborador / Área do RH)
// Autenticação: JWT emitido pela portal-auth (mesmo JWT_SECRET). Autorização: usuario_areas.
// Acesso aos dados somente via service_role; tabelas rh_* têm RLS sem policies.
// O portal é independente do Odoo: esta função NÃO lê nem grava no Odoo.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://igsoruvlyvydocdfatde.supabase.co";
const SERVICE = Deno.env.get("SERVICE_ROLE") ?? "";
const JWT_SECRET = Deno.env.get("JWT_SECRET") ?? "";
const BUCKET = "rh-documentos";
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
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(JWT_SECRET),
      { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const sig = Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    if (!(await crypto.subtle.verify("HMAC", key, sig, new TextEncoder().encode(`${h}.${b}`)))) return null;
    const pl = JSON.parse(atob(b.replace(/-/g, "+").replace(/_/g, "/")));
    return pl.exp < Math.floor(Date.now() / 1000) ? null : pl;
  } catch { return null; }
}

type Ctx = { id: number; username: string; nome: string | null; employeeId: number | null; areas: Set<string> };
async function contexto(req: Request): Promise<Ctx | null> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
  const pl = token ? await verifyJWT(token) : null;
  if (!pl) return null;
  const { data: u } = await supabase.from("usuarios_portal")
    .select("id, username, nome, ativo, odoo_employee_id").eq("id", pl.uid).maybeSingle();
  if (!u || !u.ativo) return null;
  const { data: a } = await supabase.from("usuario_areas").select("area_key").eq("usuario_id", u.id);
  return { id: u.id, username: u.username, nome: u.nome, employeeId: u.odoo_employee_id, areas: new Set((a ?? []).map((x: any) => x.area_key)) };
}

const ok = (d: object, h: Record<string, string>) => new Response(JSON.stringify({ ok: true, ...d }), { headers: h });
const err = (m: string, h: Record<string, string>, s = 400) => new Response(JSON.stringify({ ok: false, error: m }), { status: s, headers: h });
const audit = (c: Ctx, acao: string, entidade: string, id?: string, detalhes?: object) =>
  supabase.from("rh_auditoria").insert({ usuario: c.username, acao, entidade, entidade_id: id ?? null, detalhes: detalhes ?? null });


const norm = (v: string | null | undefined) => (v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const normMat = (v: string | null | undefined) => (v ?? "").trim().replace(/^0+(?=\d)/, "");
async function sha256Hex(bytes: Uint8Array) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...h].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function pessoasBase() {
  const { data } = await supabase.from("odoo_hr_employee").select("id, name, matricula, active");
  return data ?? [];
}

async function fotoUrls(paths: (string | null)[]) {
  const ps = [...new Set(paths.filter(Boolean) as string[])];
  const m = new Map<string, string>();
  if (!ps.length) return m;
  const { data } = await supabase.storage.from("rh-fotos").createSignedUrls(ps, 3600);
  (data ?? []).forEach((x: any) => { if (x.signedUrl && x.path) m.set(x.path, x.signedUrl); });
  return m;
}

// Aniversário (dia/mês) vem de pessoas_dados_pessoais; devolve "dd/mm" ou null.
async function aniversarios(ids: number[]) {
  const m = new Map<number, string>();
  if (!ids.length) return m;
  const { data } = await supabase.from("pessoas_dados_pessoais").select("odoo_employee_id, aniversario_dia, aniversario_mes, data_nascimento").in("odoo_employee_id", ids);
  (data ?? []).forEach((x: any) => {
    if (x.aniversario_dia && x.aniversario_mes) m.set(x.odoo_employee_id, String(x.aniversario_dia).padStart(2, "0") + "/" + String(x.aniversario_mes).padStart(2, "0"));
  });
  return m;
}

async function nascimentos(ids: number[]) {
  const m = new Map<number,string>();
  if (!ids.length) return m;
  const {data,error}=await supabase.from("pessoas_dados_pessoais").select("odoo_employee_id,data_nascimento").in("odoo_employee_id",ids);
  if(error) throw error;
  (data??[]).forEach((x:any)=>{if(x.data_nascimento)m.set(x.odoo_employee_id,x.data_nascimento);});
  return m;
}

// ── Edição de pessoas (ADM do RH): grava só no portal ──
// Motivos de saída fixos (o portal não consulta o Odoo).
const MOTIVOS_SAIDA = [{ id: 1, label: "Demitido" }, { id: 2, label: "Pediu demissão" }, { id: 3, label: "Aposentado" }];
const motivosSaida = async (): Promise<{ id: number; label: string }[]> => MOTIVOS_SAIDA;
const dataValida = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T00:00:00Z").getTime()) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
const txt = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

// Dados completos de uma pessoa para o card (mesmos campos do "Meus dados" + status, acesso e aniversário).
async function carregarPessoa(id: number) {
  const { data: e } = await supabase.from("odoo_hr_employee")
    .select("id, name, matricula, department_name, job_title, cargo_oficial, gestor_nome, data_admissao, data_saida, motivo_saida, active, work_email, telefone_trabalho, celular, foto_path")
    .eq("id", id).maybeSingle();
  if (!e) return null;
  const fu = e.foto_path ? (await fotoUrls([e.foto_path])).get(e.foto_path) ?? null : null;
  delete (e as any).foto_path;
  const { data: u } = await supabase.from("usuarios_portal").select("username, ativo, is_admin").eq("odoo_employee_id", id).maybeSingle();
  const an = await aniversarios([id]);
  const nasc = await nascimentos([id]);
  return { ...e, data_nascimento: nasc.get(id) ?? null, foto_url: fu, aniversario: an.get(id) ?? null, portal: u ? { username: u.username, ativo: u.ativo, is_admin: !!u.is_admin } : null };
}

Deno.serve(async (req) => {
  const H = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: H });
  if (!JWT_SECRET || !SERVICE) return err("Serviço mal configurado.", H, 500);
  try {
    const c = await contexto(req);
    if (!c) return err("Não autenticado", H, 401);
    const b = await req.json();
    const need = (area: string) => c.areas.has(area);

    switch (b.action) {
      case "me": {
        let foto: string | null = null;
        if (c.employeeId) {
          const { data: e } = await supabase.from("odoo_hr_employee").select("foto_path").eq("id", c.employeeId).maybeSingle();
          foto = e?.foto_path ? (await fotoUrls([e.foto_path])).get(e.foto_path) ?? null : null;
        }
        return ok({ username: c.username, nome: c.nome, employeeId: c.employeeId, areas: [...c.areas], foto }, H);
      }

      case "tipos": {
        const { data } = await supabase.from("rh_tipos_documento").select("*").eq("ativo", true).order("ordem");
        return ok({ tipos: data ?? [] }, H);
      }

      case "pessoas_list": {
        if (!need("rh_pessoas")) return err("Sem permissão", H, 403);
        const { data: emps } = await supabase.from("odoo_hr_employee")
          .select("id, name, matricula, department_name, job_title, data_admissao, data_saida, active, work_email, foto_path").order("name");
        const fm = await fotoUrls((emps ?? []).map((e: any) => e.foto_path));
        const { data: us } = await supabase.from("usuarios_portal").select("odoo_employee_id, username, ativo").not("odoo_employee_id", "is", null);
        const m = new Map((us ?? []).map((u: any) => [u.odoo_employee_id, u]));
        const an = await aniversarios((emps ?? []).map((e: any) => e.id));
        const nasc = await nascimentos((emps ?? []).map((e: any) => e.id));
        return ok({ pessoas: (emps ?? []).map((e: any) => ({ ...e, data_nascimento: nasc.get(e.id) ?? null, foto_path: undefined, foto_url: e.foto_path ? fm.get(e.foto_path) ?? null : null, portal: m.get(e.id) ?? null, aniversario: an.get(e.id) ?? null })) }, H);
      }

      // Card de um funcionário para o RH: mesmos dados do "Meus dados" + status, acesso e documentos.
      case "pessoa_get": {
        if (!need("rh_pessoas")) return err("Sem permissão", H, 403);
        const id = Number(b.id);
        if (!Number.isInteger(id)) return err("Pessoa inválida", H);
        const dados = await carregarPessoa(id);
        if (!dados) return err("Pessoa não encontrada", H, 404);
        let documentos: any[] | null = null;
        if (need("rh_consolidado") || need("rh_documentos")) {
          const { data: ds } = await supabase.from("rh_documentos")
            .select("id, tipo_key, competencia, status, publicado_em, visto_em")
            .eq("odoo_employee_id", id).neq("status", "removido").order("created_at", { ascending: false });
          documentos = ds ?? [];
        }
        await audit(c, "ver_pessoa", "pessoa", String(id));
        return ok({ dados, documentos, pode_editar: need("rh_editar"), motivos: need("rh_editar") ? await motivosSaida() : [] }, H);
      }

      // Edita dados da pessoa (só no portal): nome, e-mail, telefone, celular, cargo, matrícula, aniversário (dia/mês) e admissão.
      case "pessoa_editar": {
        if (!need("rh_editar")) return err("Sem permissão para editar pessoas", H, 403);
        const id = Number(b.id), cp = b.campos ?? {};
        if (!Number.isInteger(id)) return err("Pessoa inválida", H);
        const antes = await carregarPessoa(id);
        if (!antes) return err("Pessoa não encontrada", H, 404);
        const esp: Record<string, unknown> = {}, pdp: Record<string, unknown> = {};
        const mudou: Record<string, { de: unknown; para: unknown }> = {};
        const nota = (k: string, de: unknown, para: unknown) => { if ((de ?? "") !== (para ?? "")) mudou[k] = { de: de ?? null, para: para ?? null }; };
        if ("name" in cp) {
          const v = txt(cp.name, 120).replace(/\s+/g, " ");
          if (v.length < 3) return err("Informe o nome completo", H);
          esp.name = v; nota("name", antes.name, v);
        }
        if ("work_email" in cp) {
          const v = txt(cp.work_email, 120).toLowerCase();
          if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return err("E-mail inválido", H);
          esp.work_email = v || null; nota("work_email", antes.work_email, v || null);
        }
        if ("telefone_trabalho" in cp) { const v = txt(cp.telefone_trabalho, 40); esp.telefone_trabalho = v || null; nota("telefone_trabalho", antes.telefone_trabalho, v || null); }
        if ("celular" in cp) { const v = txt(cp.celular, 40); esp.celular = v || null; nota("celular", antes.celular, v || null); }
        if ("job_title" in cp) { const v = txt(cp.job_title, 120); esp.job_title = v || null; nota("job_title", antes.job_title, v || null); }
        if ("matricula" in cp) {
          const v = txt(cp.matricula, 12);
          if (v && !/^\d+$/.test(v)) return err("A matrícula deve ter só números", H);
          if (v) {
            const { data: dup } = await supabase.from("odoo_hr_employee").select("id, name").eq("matricula", v).neq("id", id).limit(1);
            if (dup && dup.length) return err(`A matrícula ${v} já é de ${dup[0].name}.`, H, 409);
          }
          esp.matricula = v || null; nota("matricula", antes.matricula, v || null);
        }
        if ("aniversario" in cp) {
          const v = txt(cp.aniversario, 5), m = /^(\d{2})\/(\d{2})$/.exec(v);
          if (v && !m) return err("Aniversário no formato dd/mm", H);
          if (m) { const d = +m[1], mo = +m[2]; if (mo < 1 || mo > 12 || d < 1 || d > new Date(2024, mo, 0).getDate()) return err("Aniversário inválido", H); pdp.aniversario_dia = d; pdp.aniversario_mes = mo; }
          else { pdp.aniversario_dia = null; pdp.aniversario_mes = null; }
          nota("aniversario", antes.aniversario, v || null);
        }
        if ("data_admissao" in cp) {
          const v = txt(cp.data_admissao, 10);
          if (v && !dataValida(v)) return err("Data de admissão inválida", H);
          pdp.data_admissao = v || null; esp.data_admissao = v || null; nota("data_admissao", antes.data_admissao, v || null);
        }
        if (!Object.keys(mudou).length) return ok({ dados: antes, alterado: false }, H);
        if (Object.keys(esp).length) { const { error } = await supabase.from("odoo_hr_employee").update(esp).eq("id", id); if (error) return err(error.message, H, 500); }
        if (mudou.name) await supabase.from("usuarios_portal").update({ nome: mudou.name.para }).eq("odoo_employee_id", id);
        if (Object.keys(pdp).length) {
          const { data: ex } = await supabase.from("pessoas_dados_pessoais").select("odoo_employee_id").eq("odoo_employee_id", id).maybeSingle();
          const r = ex
            ? await supabase.from("pessoas_dados_pessoais").update({ ...pdp, atualizado_em: new Date().toISOString() }).eq("odoo_employee_id", id)
            : await supabase.from("pessoas_dados_pessoais").insert({ odoo_employee_id: id, nome_completo: antes.name, fonte: "portal", ...pdp });
          if (r.error) return err(r.error.message, H, 500);
        }
        await audit(c, "editar_pessoa", "pessoa", String(id), { campos: mudou });
        return ok({ dados: await carregarPessoa(id), alterado: true }, H);
      }

      // Inativa ou reativa o funcionário só no portal (inativar pede data de desligamento).
      case "pessoa_status": {
        if (!need("rh_editar")) return err("Sem permissão para editar pessoas", H, 403);
        const id = Number(b.id);
        if (!Number.isInteger(id)) return err("Pessoa inválida", H);
        const p = await carregarPessoa(id);
        if (!p) return err("Pessoa não encontrada", H, 404);
        if (b.ativo === false) {
          if (id === c.employeeId) return err("Você não pode inativar o seu próprio cadastro.", H, 400);
          if (!p.active) return err("Esta pessoa já está inativa.", H, 409);
          const dt = txt(b.data_saida, 10);
          if (!dataValida(dt)) return err("Informe a data de desligamento.", H);
          const motivo = b.motivo ? Number(b.motivo) : null;
          let motivoLabel: string | null = null;
          if (motivo) { const m = MOTIVOS_SAIDA.find((x) => x.id === motivo); if (!m) return err("Motivo de saída inválido", H); motivoLabel = m.label; }
          await supabase.from("odoo_hr_employee").update({ active: false, data_saida: dt, motivo_saida: motivoLabel }).eq("id", id);
          await supabase.from("usuarios_portal").update({ ativo: false }).eq("odoo_employee_id", id);
          await audit(c, "inativar_pessoa", "pessoa", String(id), { data_saida: dt, motivo: motivoLabel });
        } else {
          if (p.active) return err("Esta pessoa já está ativa.", H, 409);
          await supabase.from("odoo_hr_employee").update({ active: true, data_saida: null, motivo_saida: null }).eq("id", id);
          await audit(c, "reativar_pessoa", "pessoa", String(id));
        }
        return ok({ dados: await carregarPessoa(id) }, H);
      }

      // Liga ou desliga o acesso ao portal da pessoa. Nunca mexe em senha.
      case "pessoa_acesso": {
        if (!need("rh_editar")) return err("Sem permissão para editar pessoas", H, 403);
        const id = Number(b.id);
        if (!Number.isInteger(id)) return err("Pessoa inválida", H);
        const p = await carregarPessoa(id);
        if (!p) return err("Pessoa não encontrada", H, 404);
        if (!p.portal) return err("Esta pessoa ainda não tem usuário no portal.", H, 409);
        if (p.portal.is_admin) return err("Administradores são geridos em Usuários e acessos.", H, 403);
        if (id === c.employeeId) return err("Você não pode alterar o seu próprio acesso.", H, 400);
        const novo = b.ativo === true;
        if (novo && !p.active) return err("Reative o funcionário antes de ativar o acesso.", H, 409);
        await supabase.from("usuarios_portal").update({ ativo: novo }).eq("odoo_employee_id", id);
        await audit(c, novo ? "ativar_acesso" : "desativar_acesso", "pessoa", String(id));
        return ok({ dados: await carregarPessoa(id) }, H);
      }

      case "documentos_list": {
        if (!need("rh_consolidado")) return err("Sem permissão", H, 403);
        let q = supabase.from("rh_documentos")
          .select("id, tipo_key, competencia, nome_original, status, vinculo, publicado_em, visto_em, odoo_status, odoo_employee_id, matricula_lida, odoo_hr_employee(name, matricula)")
          .neq("status", "removido").order("created_at", { ascending: false }).limit(Math.min(b.limit ?? 200, 1000));
        if (b.tipo) q = q.eq("tipo_key", b.tipo);
        if (b.competencia) q = q.eq("competencia", b.competencia);
        const { data, error } = await q;
        if (error) return err(error.message, H, 500);
        return ok({ documentos: data ?? [] }, H);
      }

      case "meus_documentos": {
        if (!need("colaborador") || !c.employeeId) return err("Sem permissão", H, 403);
        const { data } = await supabase.from("rh_documentos")
          .select("id, tipo_key, competencia, publicado_em, visto_em, nome_original, rh_tipos_documento!inner(label, visivel_colaborador)")
          .eq("odoo_employee_id", c.employeeId).eq("status", "publicado")
          .eq("rh_tipos_documento.visivel_colaborador", true)
          .order("publicado_em", { ascending: false });
        return ok({ documentos: data ?? [] }, H);
      }

      case "meus_dados": {
        if (!need("colaborador") || !c.employeeId) return err("Sem permissão", H, 403);
        const { data } = await supabase.from("odoo_hr_employee")
          .select("name, matricula, department_name, job_title, cargo_oficial, gestor_nome, data_admissao, work_email, telefone_trabalho, celular, foto_path")
          .eq("id", c.employeeId).maybeSingle();
        const fu = data?.foto_path ? (await fotoUrls([data.foto_path])).get(data.foto_path) ?? null : null;
        if (data) delete (data as any).foto_path;
        const an = await aniversarios([c.employeeId]);
        const nasc = await nascimentos([c.employeeId]);
        return ok({ dados: data ? { ...data, data_nascimento: nasc.get(c.employeeId) ?? null, foto_url: fu, aniversario: an.get(c.employeeId) ?? null } : null }, H);
      }

      case "documento_url": {
        const { data: d } = await supabase.from("rh_documentos")
          .select("id, odoo_employee_id, status, storage_path, visto_em").eq("id", b.id).maybeSingle();
        if (!d || d.status === "removido") return err("Documento não encontrado", H, 404);
        const dono = c.employeeId !== null && d.odoo_employee_id === c.employeeId && need("colaborador") && d.status === "publicado";
        if (!dono && !need("rh_consolidado") && !need("rh_documentos")) return err("Sem permissão", H, 403);
        const { data: s, error } = await supabase.storage.from(BUCKET).createSignedUrl(d.storage_path, 60);
        if (error) return err(error.message, H, 500);
        if (dono && !d.visto_em) await supabase.from("rh_documentos").update({ visto_em: new Date().toISOString() }).eq("id", d.id);
        await audit(c, dono ? "abrir_proprio" : "abrir", "documento", d.id);
        return ok({ url: s.signedUrl }, H);
      }

      // URLs assinadas (5 min) de vários documentos, para baixar em ZIP. Cada documento passa pela mesma regra de permissão do documento_url.
      case "documentos_urls": {
        const ids = (Array.isArray(b.ids) ? b.ids : []).slice(0, 200).map(String);
        if (!ids.length) return err("Nenhum documento informado", H);
        const { data: ds } = await supabase.from("rh_documentos").select("id, odoo_employee_id, status, storage_path, visto_em").in("id", ids);
        const rh = need("rh_consolidado") || need("rh_documentos");
        const doDono = (d: any) => c.employeeId !== null && d.odoo_employee_id === c.employeeId && need("colaborador") && d.status === "publicado";
        const ok_ = (ds ?? []).filter((d: any) => d.status !== "removido" && (rh || doDono(d)));
        if (!ok_.length) return err("Sem permissão", H, 403);
        const { data: ss } = await supabase.storage.from(BUCKET).createSignedUrls(ok_.map((d: any) => d.storage_path), 300);
        const porPath = new Map((ss ?? []).map((s: any) => [s.path, s.signedUrl]));
        const novos = ok_.filter((d: any) => doDono(d) && !d.visto_em).map((d: any) => d.id);
        if (novos.length) await supabase.from("rh_documentos").update({ visto_em: new Date().toISOString() }).in("id", novos);
        await audit(c, "baixar_lote", "documento", undefined, { quantidade: ok_.length });
        return ok({ urls: ok_.map((d: any) => ({ id: d.id, url: porPath.get(d.storage_path) ?? null })).filter((u: any) => u.url) }, H);
      }

      case "pessoas_min": {
        if (!need("rh_documentos")) return err("Sem permissão", H, 403);
        const p = (await pessoasBase()).filter((x: any) => x.active).sort((a: any, b: any) => a.name.localeCompare(b.name, "pt-BR"));
        return ok({ pessoas: p }, H);
      }

      case "lote_criar": {
        if (!need("rh_documentos")) return err("Sem permissão", H, 403);
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(b.competencia ?? "")) return err("Competência inválida (use AAAA-MM)", H);
        const { data: t } = await supabase.from("rh_tipos_documento").select("key").eq("key", b.tipo_key).eq("ativo", true).maybeSingle();
        if (!t) return err("Tipo de documento inválido", H);
        const { data, error } = await supabase.from("rh_lotes").insert({
          tipo_key: b.tipo_key, competencia: b.competencia, nome_arquivo: String(b.nome_arquivo ?? "").slice(0, 200),
          enviado_por: c.username, status: "processando",
        }).select("id").single();
        if (error) return err(error.message, H, 500);
        await audit(c, "criar_lote", "lote", data.id, { tipo: b.tipo_key, competencia: b.competencia });
        return ok({ id: data.id }, H);
      }

      case "doc_enviar": {
        if (!need("rh_documentos")) return err("Sem permissão", H, 403);
        const { data: l } = await supabase.from("rh_lotes").select("id, tipo_key, competencia, status").eq("id", b.lote_id).maybeSingle();
        if (!l || !["processando", "conferencia"].includes(l.status)) return err("Lote não encontrado ou já encerrado", H, 404);
        let bytes: Uint8Array;
        try { bytes = Uint8Array.from(atob(String(b.pdf_b64 ?? "")), (x) => x.charCodeAt(0)); } catch { return err("PDF inválido", H); }
        if (bytes.length < 100 || bytes.length > 8_000_000 || String.fromCharCode(...bytes.slice(0, 4)) !== "%PDF") return err("PDF inválido ou grande demais", H);
        const sha = await sha256Hex(bytes);
        const mat = normMat(b.matricula_lida);
        const pes = await pessoasBase();
        const emp = mat ? pes.find((x: any) => normMat(x.matricula) === mat) : null;
        const path = `${l.tipo_key}/${l.competencia}/${l.id}/${crypto.randomUUID()}.pdf`;
        const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: "application/pdf" });
        if (up.error) return err(up.error.message, H, 500);
        const { data: d, error } = await supabase.from("rh_documentos").insert({
          lote_id: l.id, odoo_employee_id: emp?.id ?? null, matricula_lida: b.matricula_lida ? String(b.matricula_lida).slice(0, 30) : null,
          nome_lido: b.nome_lido ? String(b.nome_lido).slice(0, 120) : null, tipo_key: l.tipo_key, competencia: l.competencia,
          nome_original: `${String(b.nome_arquivo ?? "").slice(0, 150)} · pág. ${Number(b.pagina) || "?"}`, storage_path: path,
          tamanho_bytes: bytes.length, sha256: sha, status: "rascunho", vinculo: emp ? "automatico" : "pendente",
        }).select("id").single();
        if (error) {
          await supabase.storage.from(BUCKET).remove([path]);
          if ((error as any).code === "23505") return ok({ duplicado: true }, H);
          return err(error.message, H, 500);
        }
        return ok({ id: d.id, vinculado: !!emp }, H);
      }

      case "lote_concluir": {
        if (!need("rh_documentos")) return err("Sem permissão", H, 403);
        await supabase.from("rh_lotes").update({ status: "conferencia" }).eq("id", b.id).eq("status", "processando");
        return ok({}, H);
      }

      case "lotes_list": {
        if (!need("rh_documentos")) return err("Sem permissão", H, 403);
        const { data: ls } = await supabase.from("rh_lotes")
          .select("id, tipo_key, competencia, nome_arquivo, status, enviado_por, created_at, publicado_em").order("created_at", { ascending: false }).limit(30);
        const ids = (ls ?? []).map((x: any) => x.id);
        const { data: ds } = ids.length ? await supabase.from("rh_documentos").select("lote_id, status, odoo_employee_id").in("lote_id", ids).neq("status", "removido") : { data: [] };
        const lotes = (ls ?? []).map((x: any) => {
          const m = (ds ?? []).filter((d: any) => d.lote_id === x.id);
          return { ...x, total: m.length, sem_vinculo: m.filter((d: any) => !d.odoo_employee_id).length, publicados: m.filter((d: any) => d.status === "publicado").length };
        });
        return ok({ lotes }, H);
      }

      case "lote_get": {
        if (!need("rh_documentos")) return err("Sem permissão", H, 403);
        const { data: l } = await supabase.from("rh_lotes").select("id, tipo_key, competencia, nome_arquivo, status, created_at").eq("id", b.id).maybeSingle();
        if (!l) return err("Lote não encontrado", H, 404);
        const { data: ds } = await supabase.from("rh_documentos")
          .select("id, odoo_employee_id, matricula_lida, nome_lido, nome_original, status, vinculo, created_at").eq("lote_id", l.id).neq("status", "removido").order("created_at");
        const pes = await pessoasBase();
        const porId = new Map(pes.map((x: any) => [x.id, x]));
        const docs = (ds ?? []).map((d: any) => {
          const e: any = d.odoo_employee_id ? porId.get(d.odoo_employee_id) : null;
          let sugestao = null;
          if (!e && d.nome_lido) {
            const m = pes.filter((x: any) => x.active && norm(x.name) === norm(d.nome_lido));
            if (m.length === 1) sugestao = { id: m[0].id, name: m[0].name, matricula: m[0].matricula };
          }
          return { ...d, pessoa: e ? { id: e.id, name: e.name, matricula: e.matricula, active: e.active } : null, sugestao };
        });
        return ok({ lote: l, documentos: docs }, H);
      }

      case "doc_vincular": {
        if (!need("rh_documentos")) return err("Sem permissão", H, 403);
        const { data: e } = await supabase.from("odoo_hr_employee").select("id").eq("id", b.employee_id).maybeSingle();
        if (!e) return err("Pessoa não encontrada", H, 404);
        const { error } = await supabase.from("rh_documentos").update({ odoo_employee_id: e.id, vinculo: "manual" }).eq("id", b.id).eq("status", "rascunho");
        if (error) return err((error as any).code === "23505" ? "Esta pessoa já tem este mesmo documento." : error.message, H, (error as any).code === "23505" ? 409 : 500);
        await audit(c, "vincular", "documento", b.id, { employee_id: e.id });
        return ok({}, H);
      }

      case "doc_remover": {
        if (!need("rh_documentos")) return err("Sem permissão", H, 403);
        await supabase.from("rh_documentos").update({ status: "removido" }).eq("id", b.id).eq("status", "rascunho");
        await audit(c, "remover", "documento", b.id);
        return ok({}, H);
      }

      case "lote_publicar": {
        if (!need("rh_documentos")) return err("Sem permissão", H, 403);
        const agora = new Date().toISOString();
        const { data: pub, error } = await supabase.from("rh_documentos")
          .update({ status: "publicado", publicado_em: agora, publicado_por: c.username })
          .eq("lote_id", b.id).eq("status", "rascunho").not("odoo_employee_id", "is", null).select("id");
        if (error) return err(error.message, H, 500);
        const { count } = await supabase.from("rh_documentos").select("id", { count: "exact", head: true }).eq("lote_id", b.id).eq("status", "rascunho");
        const resta = count ?? 0;
        await supabase.from("rh_lotes").update(resta === 0 ? { status: "publicado", publicado_em: agora, publicado_por: c.username } : { status: "conferencia" }).eq("id", b.id);
        await audit(c, "publicar_lote", "lote", b.id, { publicados: pub?.length ?? 0, pendentes: resta });
        return ok({ publicados: pub?.length ?? 0, pendentes: resta }, H);
      }

      case "lote_cancelar": {
        if (!need("rh_documentos")) return err("Sem permissão", H, 403);
        await supabase.from("rh_documentos").update({ status: "removido" }).eq("lote_id", b.id).eq("status", "rascunho");
        await supabase.from("rh_lotes").update({ status: "cancelado" }).eq("id", b.id).neq("status", "publicado");
        await audit(c, "cancelar_lote", "lote", b.id);
        return ok({}, H);
      }

      case "foto_enviar": {
        const alvo = Number(b.employee_id ?? c.employeeId);
        if (!alvo) return err("Sem cadastro vinculado", H, 403);
        const propria = alvo === c.employeeId;
        if (propria ? !need("colaborador") && !need("rh_pessoas") : !need("rh_pessoas")) return err("Sem permissão", H, 403);
        let bytes: Uint8Array;
        try { bytes = Uint8Array.from(atob(String(b.jpg_b64 ?? "")), (x) => x.charCodeAt(0)); } catch { return err("Imagem inválida", H); }
        if (bytes.length < 200 || bytes.length > 600_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return err("Envie uma imagem JPEG de até 600 KB", H);
        const { data: e } = await supabase.from("odoo_hr_employee").select("id").eq("id", alvo).maybeSingle();
        if (!e) return err("Pessoa não encontrada", H, 404);
        const path = `fotos/${alvo}.jpg`;
        const up = await supabase.storage.from("rh-fotos").upload(path, bytes, { contentType: "image/jpeg", upsert: true });
        if (up.error) return err(up.error.message, H, 500);
        await supabase.from("odoo_hr_employee").update({ foto_path: path, foto_atualizada_em: new Date().toISOString() }).eq("id", alvo);
        await audit(c, propria ? "foto_propria" : "foto_outro", "pessoa", String(alvo));
        const url = (await fotoUrls([path])).get(path) ?? null;
        return ok({ foto_url: url }, H);
      }

      default:
        return err("Ação desconhecida", H, 400);
    }
  } catch (e: any) {
    return err("Erro interno: " + e.message, H, 500);
  }
});
