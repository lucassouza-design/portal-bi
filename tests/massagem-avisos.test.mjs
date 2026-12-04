import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext, Script } from "node:vm";
import { test } from "node:test";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const ctx = {};
runInNewContext(read("massagem-avisos.js"), ctx);
const { waiting, monitoring, notice } = ctx.MassagemAvisos;
const date = "2026-12-08";
const sample = (week = {}, status = {}) => ({can_book:true,mine:null,week:{released:true,date,priority_active:true,eligible:true,...week},...status});

test("mostra espera pelo relatório a partir das 09h10, em Brasília", () => {
  const pending = {week:null,phase:"waiting"};
  assert.equal(waiting(pending,new Date("2026-12-07T12:09:59Z")),false);
  assert.equal(waiting(pending,new Date("2026-12-07T12:10:00Z")),true);
  assert.equal(waiting({...pending,phase:"closed"},new Date("2026-12-07T12:10:00Z")),false);
  assert.equal(waiting(sample(),new Date("2026-12-07T12:10:00Z")),false);
});
test("o sininho respeita a fase, a prioridade e a possibilidade de reservar", () => {
  assert.equal(notice(sample())?.id,date+":prioridade");
  assert.equal(notice(sample({eligible:false})),null);
  assert.equal(notice(sample({priority_active:false,eligible:false}))?.id,date+":geral");
  assert.equal(notice(sample({released:false})),null);
  assert.equal(notice(sample({declined:true})),null);
  assert.equal(notice(sample({}, {can_book:false})),null);
  assert.equal(notice(sample({}, {mine:0})),null);
});
test("as consultas do sininho ficam na janela semanal da agenda", () => {
  assert.equal(monitoring(new Date("2026-12-07T12:09:59Z")),false);
  assert.equal(monitoring(new Date("2026-12-07T12:10:00Z")),true);
  assert.equal(monitoring(new Date("2026-12-08T15:59:59Z")),true);
  assert.equal(monitoring(new Date("2026-12-08T16:00:00Z")),false);
});
test("os dois portais carregam a regra compartilhada e os scripts são válidos", () => {
  for (const f of ["index.html","app/index.html"]) {
    const html = read(f);
    assert.match(html, /<script src="(?:\.\.\/)?massagem-avisos\.js"><\/script>/);
    for (const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
      if (m[1].trim()) new Script(m[1], {filename:f});
    }
  }
  new Script(read("app/sw.js"), {filename:"app/sw.js"});
  assert.match(read("app/sw.js"), /\.\.\/massagem-avisos\.js/);
});