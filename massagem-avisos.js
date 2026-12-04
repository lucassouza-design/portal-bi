(function (root) {
  "use strict";
  const clock = new Intl.DateTimeFormat("en-US", {timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"});
  function sp(now) { return Object.fromEntries(clock.formatToParts(now).map(p => [p.type, p.value])); }
  function waiting(status, now = new Date()) {
    if (!status || status.week || status.phase !== "waiting") return false;
    const t = sp(now);
    return t.weekday === "Mon" && (+t.hour * 60 + +t.minute) >= 550;
  }
  function monitoring(now = new Date()) {
    const t = sp(now);
    const min = +t.hour * 60 + +t.minute;
    return t.weekday === "Mon" ? min >= 550 : t.weekday === "Tue" && min < 780;
  }
  function notice(status) {
    const w = status?.week;
    if (!w?.released || !status.can_book || w.declined || status.mine != null || typeof w.date !== "string") return null;
    if (w.priority_active && !w.eligible) return null;
    const fase = w.priority_active ? "prioridade" : "geral";
    return {tipo: "massagem", id: w.date + ":" + fase, fase, novo: true};
  }
  root.MassagemAvisos = { waiting, monitoring, notice };
})(globalThis);
