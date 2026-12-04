import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';

const patch = readFileSync(new URL('../edge-functions/portal-auth/definir-senha-inicial.patch', import.meta.url), 'utf8');
const added = patch.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).map(l => l.slice(1)).join('\n');
const run = new Function('body','rawToken','requireAdmin','hashSenha','supabase','ok','err','corsHeaders',
  'return (async()=>{const action=body.action;' + added + '})()');

const pw = 'Teste!42';
const fixtures = [
  { id: 1, ativo: true, is_admin: true, senha_hash: 'antes' },
  { id: 2, ativo: true, is_admin: false, senha_hash: 'antes' },
  { id: 3, ativo: false, is_admin: false, senha_hash: 'antes' },
  { id: 4, ativo: true, is_admin: true, senha_hash: 'antes' },
];
function tryIt(token, targetId, newPassword, fail = false) {
  const rows = structuredClone(fixtures);
  const grants = [{ userId: 2, dashboardId: 19 }];
  const operations = [];
  const supabase = { from(table) {
    assert.equal(table, 'usuarios_portal');
    return { update(values) {
      assert.deepEqual(Object.keys(values), ['senha_hash']);
      operations.push({ table, values });
      const filters = [];
      const chain = {
        eq(k, v) { filters.push([k, v]); return chain; },
        select(k) { assert.equal(k,'id'); return chain; },
        async maybeSingle() {
          if (fail) return { data:null,error:{message:'fictício'} };
          const match = rows.find(r => filters.every(([k,v]) => r[k]===v));
          if (!match) return {data:null,error:null};
          Object.assign(match, values);
          return {data:{id:match.id},error:null};
        },
      };
      return chain;
    } };
  } };
  const body = { action:'admin_set_initial_password', targetId, newPassword, paginas: [] };
  const check = run(body, token, async t => t==='ficticio-admin' ? {id:1} : null,
    async p => 'HMAC:'+createHmac('sha256','chave-ficticia').update(p).digest('base64'),
    supabase, d=>({status:200,...d}), (message,_,status)=>({status,message}), {});
  return { check, rows, grants, operations };
}
test('bloqueia sessão sem autorização sem tocar no banco', async () => {
  for (const token of ['', 'ficticio-colaborador']) {
    const x=tryIt(token,2,pw); assert.equal((await x.check).status,403); assert.equal(x.operations.length,0);
  }
});
test('não aceita PIN, senha curta, senha vazia nem alteração do próprio administrador', async () => {
  for (const [id,p] of [[2,'1234'],[2,''],[2,'Teste!4'],[2,'123456789012'],[1,pw]]) {
    const x=tryIt('ficticio-admin',id,p); assert.equal((await x.check).status,400); assert.equal(x.operations.length,0);
  }
});
test('não altera alvo ausente, inativo ou administrador', async () => {
  for (const id of [3,4,100]) {
    const x=tryIt('ficticio-admin',id,pw); assert.equal((await x.check).status,404); assert.deepEqual(x.rows,fixtures);
  }
});
test('grava só o hash e preserva as permissões de Dashboards', async () => {
  const x=tryIt('ficticio-admin',2,pw); assert.equal((await x.check).status,200);
  assert.match(x.rows[1].senha_hash,/^HMAC:[a-zA-Z0-9+/]{43}=$/);
  assert.equal(x.operations.length,1);
  assert.deepEqual(x.grants,[{userId:2,dashboardId:19}]);
  assert.deepEqual(x.rows.filter(r=>r.id!==2),fixtures.filter(r=>r.id!==2));
});
test('falha de gravação não retorna sucesso', async () => {
  const x=tryIt('ficticio-admin',2,pw,true); assert.equal((await x.check).status,500); assert.deepEqual(x.rows,fixtures);
});
