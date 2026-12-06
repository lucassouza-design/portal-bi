/* Fluxo de Veículos compartilhado pelo Portal Web e pelo app. */
(() => {
  const h = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const dt = x => new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(new Date(x));
  const money = x => Number(x).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  const nomes = {frente:"Frente",traseira:"Traseira",esquerda:"Lateral esquerda",direita:"Lateral direita",painel:"Painel (km e marcador)",dentro:"Sujeira interna",fora:"Sujeira externa",avaria:"Nova avaria"};
  const nivel = ["Vazio","¼","½","¾","Cheio"];
  const conferencias={aguardando_conferencia:"Aguardando conferência",aguardando_limpeza:"Aguardando limpeza",pendencia:"Pendência na devolução",liberado:"Liberado"};
  const pago={proprio_bolso:"Do próprio bolso",cartao_corporativo:"Cartão corporativo"};
  const odoo={pendente:"Aguardando envio ao Odoo",enviando:"Enviando ao Odoo",rascunho:"Rascunho criado no Odoo",sem_reembolso:"Sem reembolso"};
  const tipos={pedagio:"Pedágio",combustivel:"Combustível",carregamento:"Carregamento",manutencao:"Manutenção"};
  const btn = (label,a,id="") => '<button type="button" data-f="'+h(a)+'" data-id="'+h(id)+'">'+h(label)+'</button>';
  const field=(label,input)=>'<label><span>'+h(label)+'</span>'+input+'</label>';
  const inp=(name,type,attrs="")=>'<input type="'+type+'" name="'+name+'" '+attrs+'>';
  const opt=(v,l)=>'<option value="'+h(v)+'">'+h(l)+'</option>';
  const sel=(n,opts)=>'<select required name="'+n+'">'+opts+'</select>';
  const place=opt("","Selecione");
  const asIso=x=>new Date(x+"-03:00").toISOString();
  const brToday=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date());
  const pic=(n,required=true)=>field(nomes[n],inp(n,"file",'accept="image/*" capture="environment" '+(required?"required":"")));
  const css=".fv{display:grid;gap:12px;color:inherit}.fv article,.fv form,.fv details{display:grid;gap:10px;padding:14px;border:1px solid #8191a04a;border-radius:14px}.fv h2,.fv h3,.fv p{margin:0}.fv label{display:grid;gap:4px;font-size:.93em}.fv input,.fv select,.fv textarea,.fv button{min-height:44px;padding:7px 10px;border:1px solid #8191a066;border-radius:8px;font:inherit;max-width:100%;color:inherit;background:transparent}.fv select option{color:#172234;background:#fff}.fv button{cursor:pointer;text-align:center}.fv button:disabled{opacity:.55}.fv .fv-row{display:flex;gap:8px;flex-wrap:wrap}.fv .fv-warn{border-inline-start:4px solid #df9221;padding-inline-start:8px}.fv [hidden]{display:none!important}.fv summary{cursor:pointer}.fv [role=status]{min-height:1.25em}";
  function foto(file) {
    return new Promise((res,rej)=>{
      const im=new Image(),url=URL.createObjectURL(file);
      im.onerror=()=>{URL.revokeObjectURL(url);rej(Error("Use uma foto JPG, PNG ou WebP."));};
      im.onload=()=>{URL.revokeObjectURL(url);try{
        const ratio=Math.min(1,1280/Math.max(im.width,im.height)),c=document.createElement("canvas");
        c.width=Math.max(1,Math.round(im.width*ratio)); c.height=Math.max(1,Math.round(im.height*ratio));
        const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);
        for(const q of [.85,.7,.55,.4]) {const s=c.toDataURL("image/jpeg",q).split(",")[1];if(s && s.length*3/4<500000){res(s);return;}}
        rej(Error("A foto excedeu o limite. Tire outra foto."));
      }catch(e){rej(e);}}; im.src=url;
    });
  }
  function lerComprovante(imagem) {
    return new Promise((resolve,reject)=>{
      const frame=document.createElement("iframe"), id=crypto.randomUUID();let timer;
      frame.hidden=true;frame.setAttribute("sandbox","allow-scripts");frame.src=new URL("/frota-ocr.html",location.origin).href;
      const done=(fn,result)=>{clearTimeout(timer);removeEventListener("message",rx);frame.remove();fn(result);};
      const rx=e=>{if(e.source!==frame.contentWindow||e.origin!=="null"||e.data?.kind!=="frota-ocr-result"||e.data.id!==id)return;
        if(e.data.erro)done(reject,Error("Não deu pra ler automaticamente. Preencha os dados à mão."));
        else done(resolve,e.data.text||"");};
      frame.onload=()=>frame.contentWindow.postMessage({kind:"frota-ocr",id,image:"data:image/jpeg;base64,"+imagem},"*");
      addEventListener("message",rx);timer=setTimeout(()=>done(reject,Error("A leitura demorou. Você pode preencher os dados à mão.")),45000);document.body.append(frame);
    });
  }
  function sugestoes(texto) {
    const lines=texto.split(/\r?\n/).map(x=>x.trim()).filter(Boolean), clean=x=>x.normalize("NFD").replace(/[\u0300-\u036f]/g,"");
    const total=[...lines].reverse().find(l=>/\b(?:valor (?:a pagar|total)|total(?: a pagar)?|valor pago)\b/i.test(clean(l))&&!/tribut|descont|subtotal|totais/i.test(l)&&/\d+[.,]\d{2}\s*$/.test(l));
    const totalRaw=total?.match(/([0-9.]+,\d{2}|\d+\.\d{2})\s*$/)?.[1];
    const qty=lines.find(l=>/\blitros?\b|\b\d+[.,]\d+\s*[lL]\s*$/i.test(l));
    const qtyRaw=qty?.match(/(\d+[.,]\d+)\s*(?:litros?|l)\b/i)?.[1]??qty?.match(/litros?\s*[:=]?\s*(\d+[.,]\d+)/i)?.[1];
    const ds=texto.match(/\b(\d{2})[\/-](\d{2})[\/-](20\d{2})\b/);
    const number=x=>x?(x.includes(",")?x.replace(/\./g,"").replace(",","."):x):"";
    return {valor:number(totalRaw),litros:number(qtyRaw),data:ds?ds[3]+"-"+ds[2]+"-"+ds[1]:"",posto:lines.find(x=>/\bposto\b|\bauto\s*posto\b/i.test(clean(x))&&!/\bendere[cç]o\b/i.test(x))?.slice(0,100)||""};
  }

  async function mount(root,call) {
    let p, editId, stage, busca, refAbastecimento;
    if(!document.getElementById("frota-estilo")){const s=document.createElement("style");s.id="frota-estilo";s.textContent=css;document.head.append(s);}
    const status=r=>r.conferencia&&r.conferencia.status!=="liberado"?conferencias[r.conferencia.status]:r.devolucao?(r.pendencias.length&&!r.revisao?"Com pendência":r.revisao?"Pendência tratada":"Devolvido em ordem"):r.atrasada?"Devolução em atraso":r.retirada?"Em uso":"Reservado";
    const view=(x)=>p.veiculos.find(v=>v.id===x);
    const get=(id)=>p.reservas.find(r=>r.id===id);
    const set=(html)=>{const m=root.querySelector(".fv-form");m.innerHTML=html;m.scrollIntoView({block:"nearest",behavior:"smooth"});};
    const form=(a,body,title)=>'<form data-act="'+a+'"><h3>'+h(title)+'</h3>'+body+'<div class="fv-row"><button type="submit">Confirmar</button>'+btn("Voltar","close")+'</div></form>';
    const times=(values={})=>field("Retirada (horário de Brasília)",inp("inicio","datetime-local",'required value="'+h(values.inicio||brToday()+"T08:00")+'"'))+field("Devolução (horário de Brasília)",inp("fim","datetime-local",'required value="'+h(values.fim||brToday()+"T18:00")+'"'));
    const photoBtns=(c)=>c ? [...Object.keys(nomes).slice(0,5),...(c.sujeira==="ambos"?["dentro","fora"]:["dentro","fora"].includes(c.sujeira)?[c.sujeira]:[]),...(c.nova_avaria?["avaria"]:[])].map(k=>btn(nomes[k],"foto",c.id+"|"+k)).join(""):"";
    function card(r){
      const v=view(r.veiculo_id), a=r.retirada,b=r.devolucao, delta=a&&b?b.km-a.km:null;
      const vist=(k,x)=>x?'<div><strong>'+k+':</strong> '+h(x.km)+' km · '+h(nivel[x.nivel]??"—")+' · '+h(x.sujeira==="nao"?"Limpo":x.sujeira==="ambos"?"Sujeira interna e externa":"Sujeira: "+x.sujeira)+(x.obs?'<p>'+h(x.obs)+'</p>':'')+'<div class="fv-row">'+photoBtns(x)+'</div></div>':"";
      return '<article><h3>'+h(v?.modelo)+" · "+h(v?.placa)+'</h3><p><strong>'+h(status(r))+'</strong> · '+h(dt(r.inicio))+' a '+h(dt(r.fim))+(r.nome?' · '+h(r.nome):"")+'</p>'+
        (r.atraso_anterior?'<p class="fv-warn">A reserva anterior está com a devolução atrasada. Fale com o gestor antes de retirar.</p>':"")+
        (r.motivo?'<p>'+h(r.motivo)+'</p>':"")+vist("Retirada",a)+vist("Devolução",b)+(delta!==null?'<p>Distância: '+h(delta)+' km · marcador '+h(nivel[a.nivel])+' → '+h(nivel[b.nivel])+'</p>':"")+
        (r.pendencias.length?'<p class="fv-warn">'+h(r.pendencias.join(" · "))+'</p>':"")+(r.conferencia?.observacao?'<p>Conferência: '+h(r.conferencia.observacao)+'</p>':"")+
        (r.conferencia?.tem_foto?'<div>'+btn("Ver foto da conferência","foto-conf",r.id)+'</div>':"")+(r.revisao?'<p>Tratativa: '+h(r.revisao)+'</p>':"")+
        (r.custos.length?'<p><strong>Custos: '+h(money(r.custos.reduce((s,x)=>s+Number(x.valor||0),0)))+'</strong></p>'+r.custos.map(x=>'<p>'+h(tipos[x.tipo]??x.tipo)+' · '+h(money(x.valor))+(x.descricao?' · '+h(x.descricao):'')+(x.tem_nota?" "+btn("Ver comprovante","nota",x.id):"")+(x.pago_por?" · "+h(pago[x.pago_por])+" · "+h(odoo[x.odoo_situacao]):"")+(p.odoo_ativo&&x.odoo_situacao==="pendente"?" "+btn("Tentar envio ao Odoo","enviar-odoo",x.id):"")+'</p>').join(""):"")+
        '<div class="fv-row">'+(!b?btn(a?"Registrar devolução":"Registrar retirada","vist",r.id):"")+(!a?btn("Cancelar reserva","cancel",r.id):"")+(v?.tipo&&v.tipo!=="eletrico"?btn("Registrar abastecimento","abastecer",r.id):"")+btn("Lançar outro custo","custo",r.id)+(p.gestor&&r.pendencias.length&&!r.revisao?btn("Resolver pendência","revisar",r.id):"")+'</div></article>';
    }
    function draw(){
      const blocks=p.gestor?'<details><summary>Bloqueios e configuração da frota</summary>'+p.veiculos.map(v=>'<article><strong>'+h(v.modelo)+" · "+h(v.placa)+'</strong><span>Intervalo: '+h(v.intervalo_min||0)+' min</span><div class="fv-row">'+btn("Bloquear período","bloq",v.id)+btn("Intervalo e avarias conhecidas","config",v.id)+'</div></article>').join("")+
        p.bloqueios.filter(x=>Date.parse(x.fim)>=Date.parse(p.agora)).map(x=>'<article>'+h(view(x.veiculo_id)?.placa)+' · '+h(dt(x.inicio))+' a '+h(dt(x.fim))+' · '+h(x.motivo)+btn("Liberar período","lib",x.id)+'</article>').join("")+'</details>':"";
      const andamento=(p.andamento??[]).length?'<details open><summary>Acompanhamento da frota</summary>'+p.andamento.map(x=>'<article><strong>'+h(view(x.veiculo_id)?.modelo)+' · '+h(view(x.veiculo_id)?.placa)+'</strong><p>'+h(x.status)+' · '+h(dt(x.inicio))+' a '+h(dt(x.fim))+'</p></article>').join("")+'</details>':"";
      const fila=p.fila?.length?'<details open><summary>Devoluções para conferir</summary>'+
       p.fila.map(x=>'<article><strong>'+h(view(x.veiculo_id)?.modelo)+' · '+h(view(x.veiculo_id)?.placa)+'</strong><p class="fv-warn">'+h(conferencias[x.status])+'</p><p>Vistoria de devolução: '+h(x.km??"—")+' km · marcador '+h(nivel[x.nivel]??"—")+' · '+h(x.sujeira==="nao"?"limpo":x.sujeira==="ambos"?"sujeira interna e externa":x.sujeira?"sujeira: "+x.sujeira:"sem informação")+(x.nova_avaria?' · avaria reportada':'')+'</p>'+
       (x.pode_conferir?btn("Conferir e decidir","conferir",x.reserva_id):'<p>Aguardando conferência da outra pessoa responsável pela frota.</p>')+'</article>').join("")+'</details>':"";
      const alertas=p.reservas.filter(r=>r.atrasada||r.atraso_anterior);
      const totais=p.gestor?'<details><summary>Custos e quilômetros por veículo (últimos 90 dias)</summary>'+p.veiculos.map(v=>{const rs=p.reservas.filter(r=>r.veiculo_id===v.id&&Date.parse(r.fim)<=Date.now());const km=rs.reduce((s,r)=>s+(r.retirada&&r.devolucao?r.devolucao.km-r.retirada.km:0),0);const total=rs.flatMap(r=>r.custos).reduce((s,c)=>s+Number(c.valor||0),0);return '<p>'+h(v.modelo)+' · '+h(v.placa)+' · '+h(km)+' km · '+h(money(total))+'</p>';}).join("")+'</details>':"";
      root.innerHTML='<section class="fv"><h2>Veículos</h2><div class="fv-row">'+btn("Buscar carros para reservar","buscar")+btn("Atualizar","reload")+btn("Histórico da frota","historico")+'</div><div class="fv-form"></div><p role="status" aria-live="polite"></p>'+(alertas.length?'<p class="fv-warn">'+h(alertas.length)+' aviso(s) de atraso. Veja os detalhes abaixo.</p>':"")+blocks+totais+fila+andamento+
        '<h3>'+(p.gestor?"Reservas da frota":"Minhas reservas")+'</h3>'+
        '<div class="fv-row"><label>Buscar <input data-frota-busca type="search" placeholder="Carro, placa ou status"></label><label>Ordem <select data-frota-ordem><option value="desc">Mais recentes</option><option value="asc">Mais antigas</option></select></label></div><div class="fv-list fv"></div></section>';
      const list=()=>{const q=root.querySelector("[data-frota-busca]").value.trim().toLocaleLowerCase(),asc=root.querySelector("[data-frota-ordem]").value==="asc"; const rows=p.reservas.filter(r=>[view(r.veiculo_id)?.placa,view(r.veiculo_id)?.modelo,r.nome,status(r)].join(" ").toLocaleLowerCase().includes(q)).sort((a,b)=>(asc?1:-1)*a.inicio.localeCompare(b.inicio));root.querySelector(".fv-list").innerHTML=rows.length?rows.map(card).join(""):"<p>Nenhuma reserva encontrada.</p>";};
      root.querySelector("[data-frota-busca]").oninput=list;root.querySelector("[data-frota-ordem]").onchange=list;list();
    }
    const info=(msg)=>{const el=root.querySelector("[role=status]");if(el)el.textContent=msg;};
    const load=async()=>{const [base,q]=await Promise.all([call("frota_painel",{}),call("frota_conferencias",{})]);p={...base,fila:q.fila};draw();};
    root.onclick=async e=>{
      const el=e.target.closest("[data-f]"); if(!el)return;
      const a=el.dataset.f,id=el.dataset.id;
      try{
        if(a==="reload")return await load();
        if(a==="close")return set("");
        if(a==="buscar")return set(form("buscar",times(busca),"Consultar disponibilidade"));
        if(a==="historico"){
          const res=await call("frota_historico",{}),rows=res.historico;
          set('<article><h3>Histórico da frota</h3><p>Até 400 reservas do último ano.</p><label>Placa ou motorista <input type="search" data-h-q></label><div class="fv-row"><label>De<input type="date" data-h-de></label><label>Até<input type="date" data-h-ate></label></div><div class="fv" data-h-list></div>'+btn("Fechar","close")+'</article>');
          const filtr=()=>{const q=root.querySelector("[data-h-q]").value.toLocaleLowerCase(),de=root.querySelector("[data-h-de]").value,ate=root.querySelector("[data-h-ate]").value;
           const body=rows.filter(r=>(!de||r.fim.slice(0,10)>=de)&&(!ate||r.inicio.slice(0,10)<=ate)&&[r.veiculo?.placa,r.veiculo?.modelo,r.motorista].join(" ").toLocaleLowerCase().includes(q));
           root.querySelector("[data-h-list]").innerHTML=body.length?body.map(r=>'<article><h3>'+h(r.veiculo?.placa)+' · '+h(r.motorista)+'</h3><p>'+h(dt(r.inicio))+' a '+h(dt(r.fim))+(r.cancelada?' · Cancelada':'')+'</p>'+
            r.vistorias.map(c=>'<div><p>'+h(c.tipo==="retirada"?"Retirada":"Devolução")+' · '+h(c.km)+' km · '+h(nivel[c.nivel]??"—")+(c.sujeira&&c.sujeira!=="nao"?' · Sujeira '+h(c.sujeira):'')+(c.nova_avaria?' · Nova avaria':'')+(c.obs?' · '+h(c.obs):'')+'</p><div class="fv-row">'+photoBtns(c).replaceAll('data-f="foto"','data-f="foto-hist"')+'</div></div>').join("")+
            (r.conferencia?'<p>'+h(conferencias[r.conferencia.status])+' '+h(r.conferencia.observacao)+'</p>':"")+
            r.abastecimentos.map(c=>'<p>'+h(c.data)+' · '+h(c.posto)+' · '+h(c.quantidade)+' L · '+h(money(c.valor))+(c.pago_por?' · '+h(pago[c.pago_por]):'')+'</p>').join("")+'</article>').join(""):"<p>Nenhuma reserva no filtro.</p>";};
          for(const key of ["q","de","ate"])root.querySelector("[data-h-"+key+"]").oninput=filtr;filtr();return;
        }
        if(a==="ler-nota"){
          const f=root.querySelector("form"), out=f.querySelector("[data-ocr-resultado]");
          const file=f.elements.camera.files[0]||f.elements.galeria.files[0];if(!file){out.textContent="Primeiro, escolha a foto.";return;}
          el.disabled=true;out.textContent="Lendo comprovante…";
          try{const sug=sugestoes(await lerComprovante(await foto(file)));for(const [k,value] of Object.entries(sug))if(value)f.elements[k].value=value;f.elements.conferi.checked=false;out.textContent=Object.values(sug).some(Boolean)?"Confira as sugestões antes de confirmar.":"Não encontrei dados legíveis. Preencha manualmente.";}
          catch(err){out.textContent=err.message;}finally{el.disabled=false;}return;
        }
        if(a==="enviar-odoo"){const r=await call("frota_combustivel_enviar",{id});await load();info(r.situacao==="rascunho"?"Rascunho criado no Odoo.":"Abastecimento salvo. Envio ainda pendente.");return;}
        if(a==="foto"||a==="foto-hist"||a==="nota"||a==="foto-conf"){
          const w=window.open("","_blank");
          try{const [cid,lado]=id.split("|");const r=await call(a==="foto-conf"?"frota_conferencia_foto":(a==="foto"||a==="foto-hist")?"carro_checklist_foto_url":"carro_nota_url",{id:cid,reserva_id:cid,lado,frota:true,historico:a==="foto-hist"});if(w)w.location=r.url;else location.assign(r.url);}catch(err){if(w)w.close();throw err;}return;
        }
        if(a==="cancel"||a==="lib"){if(confirm(a==="cancel"?"Cancelar esta reserva?":"Liberar o período bloqueado?")){await call(a==="cancel"?"frota_cancelar":"frota_liberar",{id});await load();info("Atualizado.");}return;}
        editId=id;
        if(a==="config"){
          const av=await call("frota_avarias",{veiculo_id:id});
          return set(form(a,field("Intervalo de limpeza (min)",inp("intervalo_min","number",'required min="0" max="180" value="'+h(view(id)?.intervalo_min||0)+'"'))+field("Avarias já conhecidas",'<textarea name="obs" maxlength="400">'+h(av.observacao)+'</textarea>'),"Configurar veículo"));
        }
        if(a==="bloq")return set(form(a,times()+field("Motivo",inp("motivo","text",'required maxlength="200"')),"Bloquear período"));
        if(a==="conferir"){
          set(form(a,field("Resultado",sel("status",place+opt("liberado","Liberar carro")+opt("aguardando_limpeza","Aguardando limpeza")+opt("pendencia","Registrar outra pendência")))+
          '<div data-conf-limpo hidden>'+field("Confirmo que o carro está limpo e pronto para a próxima retirada",inp("limpeza_confirmada","checkbox"))+'</div>'+
          field("Observação",'<textarea name="observacao" maxlength="400"></textarea>')+field("Foto do problema (se necessário)",inp("foto","file",'accept="image/*" capture="environment"')),"Conferência da devolução"));
          const f=root.querySelector("form");f.onchange=()=>{const libera=f.elements.status.value==="liberado";f.querySelector("[data-conf-limpo]").hidden=!libera;f.elements.limpeza_confirmada.required=libera;f.elements.observacao.required=f.elements.status.value==="pendencia";};
          return;
        }
        if(a==="revisar")return set(form(a,field("Como foi resolvido?",'<textarea name="observacao" required maxlength="400"></textarea>'),"Tratar pendência"));
        const r=get(id),v=view(r.veiculo_id),tipo=v?.tipo==="eletrico"?"Carga da bateria":"Nível de combustível";
        if(a==="abastecer"){
          refAbastecimento=crypto.randomUUID();
          set(form(a,'<p>'+h(v?.placa)+' · '+h(dt(r.inicio))+'</p>'+field("Quem pagou?",sel("pago_por",place+opt("proprio_bolso","Do próprio bolso")+opt("cartao_corporativo","Cartão corporativo")))+
            field("Tire uma foto do comprovante",inp("camera","file",'accept="image/*" capture="environment"'))+
            field("Ou escolha da galeria",inp("galeria","file",'accept="image/*"'))+
            btn("Ler comprovante","ler-nota")+'<p data-ocr-resultado aria-live="polite"></p>'+
            field("Posto",inp("posto","text",'maxlength="100"'))+field("Data",inp("data","date",'required value="'+h(brToday())+'"'))+
            field("Valor (R$)",inp("valor","number",'required min="0.01" max="10000" step="0.01"'))+
            field("Litros",inp("litros","number",'required min="0.001" max="1000" step="0.001"'))+
            field("Observação",inp("descricao","text",'maxlength="200"'))+field("Conferi os campos e o comprovante",inp("conferi","checkbox","required")),"Registrar abastecimento"));
          const f=root.querySelector("form");f.onchange=e=>{if(e.target.name==="camera"&&e.target.files.length)f.elements.galeria.value="";if(e.target.name==="galeria"&&e.target.files.length)f.elements.camera.value="";if(e.target.name!=="conferi")f.elements.conferi.checked=false;};
          return;
        }
        if(a==="custo")return set(form(a,field("Tipo",sel("tipo",Object.entries(tipos).filter(([k])=>k!=="manutencao"&&k!=="combustivel"&&!(k==="carregamento"&&v?.tipo==="combustao")).map(([k,x])=>opt(k,x)).join("")))+field("Valor (R$)",inp("valor","number",'required min="0.01" step="0.01"'))+field("Data",inp("data","date",'required value="'+h(brToday())+'"'))+field("Descrição",inp("descricao","text",'maxlength="200"'))+field("Comprovante (foto)",inp("comprovante","file",'accept="image/*"')),"Lançar custo da reserva"));
        if(a==="vist"){
          const av=await call("frota_avarias",{veiculo_id:r.veiculo_id});stage=r.retirada?"devolucao":"retirada";
          set(form(a,'<p>Avarias já conhecidas: '+h(av.observacao||"nenhuma anotada pelo gestor.")+'</p>'+field("Quilometragem",inp("km","number",'required min="'+h(r.retirada?.km??0)+'" max="2000000" inputmode="numeric"'))+
            field(tipo,sel("nivel",place+nivel.map((x,i)=>opt(i,x)).join("")))+field("O carro está muito sujo?",sel("sujeira",place+opt("nao","Não")+opt("dentro","Sim, dentro")+opt("fora","Sim, fora")+opt("ambos","Sim, dentro e fora")))+
            field("Encontrou avaria nova?",sel("avaria",place+opt("0","Não")+opt("1","Sim")))+Object.keys(nomes).slice(0,5).map(k=>pic(k)).join("")+
            ["dentro","fora","avaria"].map(k=>'<div data-f-extra="'+k+'" hidden>'+pic(k,false)+'</div>').join("")+field("Observações",'<textarea name="obs" maxlength="400"></textarea>'),stage==="retirada"?"Vistoria de retirada":"Vistoria de devolução"));
          const f=root.querySelector("form"); f.onchange=()=>{for(const [k,on] of [["dentro",["dentro","ambos"].includes(f.elements.sujeira.value)],["fora",["fora","ambos"].includes(f.elements.sujeira.value)],["avaria",f.elements.avaria.value==="1"]]){const x=f.querySelector('[data-f-extra="'+k+'"]');x.hidden=!on;x.querySelector("input").required=on;}};
        }
      }catch(err){info(err.message);}
    };
    root.onsubmit=async e=>{
      const f=e.target,a=f.dataset.act;if(!a)return;e.preventDefault();const d=Object.fromEntries(new FormData(f));const submit=f.querySelector("[type=submit]");submit.disabled=true;info("");
      try{
        if(a==="buscar"||a==="bloq"){busca={inicio:d.inicio,fim:d.fim};d.inicio=asIso(d.inicio);d.fim=asIso(d.fim);if(d.fim<=d.inicio)throw Error("A devolução precisa ser depois da retirada.");}
        if(a==="buscar"){
          const r=await call("frota_disponibilidade",d);
          if(!r.veiculos.length){info("Nenhum carro disponível nesse horário.");return;}
          return set(form("reservar",'<p>'+h(dt(d.inicio))+' a '+h(dt(d.fim))+'</p>'+field("Carro disponível",sel("veiculo_id",r.veiculos.map(v=>opt(v.id,v.modelo+" · "+v.placa)).join("")))+field("Motivo",inp("motivo","text",'maxlength="200"')),"Confirmar reserva"));
        }
        if(a==="reservar")await call("carro_reservar",{...d,inicio:asIso(busca.inicio),fim:asIso(busca.fim),frota:true});
        if(a==="bloq")await call("frota_bloquear",{...d,veiculo_id:editId});
        if(a==="config")await call("frota_configurar",{...d,veiculo_id:editId});
        if(a==="conferir")await call("frota_conferir",{reserva_id:editId,status:d.status,observacao:d.observacao,limpeza_confirmada:d.limpeza_confirmada==="on",foto:d.foto?.size?await foto(d.foto):null});
        if(a==="revisar")await call("frota_revisar",{...d,reserva_id:editId});
        if(a==="abastecer"){
          const file=d.camera?.size?d.camera:d.galeria;
          if(!file?.size)throw Error("Anexe o comprovante antes de confirmar.");
          const r=await call("frota_combustivel_registrar",{ref:refAbastecimento,reserva_id:editId,pago_por:d.pago_por,data:d.data,valor:d.valor,litros:d.litros,posto:d.posto,descricao:d.descricao,comprovante:await foto(file)});
          let msg="Abastecimento registrado. Sem reembolso.";
          if(d.pago_por==="proprio_bolso"&&!p.odoo_ativo)msg="Abastecimento salvo. Aguardando ativação do envio ao Odoo.";
          if(d.pago_por==="proprio_bolso"&&p.odoo_ativo){const sync=await call("frota_combustivel_enviar",{id:r.id}).catch(()=>({situacao:"pendente"}));msg=sync.situacao==="rascunho"?"Rascunho criado no Odoo.":"Abastecimento salvo. Envio ao Odoo pendente.";}
          await load();info(msg);return;
        }
        if(a==="custo"){const r=get(editId);await call("carro_registro_criar",{veiculo_id:r.veiculo_id,pessoa_id:r.pessoa_id,reserva_id:r.id,tipo:d.tipo,valor:d.valor,data:d.data,descricao:d.descricao,nota_b64:d.comprovante?.size?await foto(d.comprovante):null});}
        if(a==="vist"){
          const r=get(editId),fotos={};
          for(const k of Object.keys(nomes)){const el=f.querySelector('input[name="'+k+'"]');if(el?.required)fotos[k]=await foto(el.files[0]);}
          await call("carro_checklist_criar",{veiculo_id:r.veiculo_id,pessoa_id:r.pessoa_id,reserva_id:r.id,tipo:stage,km:d.km,nivel:d.nivel,sujeira:d.sujeira,nova_avaria:d.avaria==="1",obs:d.obs,fotos});
        }
        await load();info("Alteração registrada.");
      }catch(err){info(err.message);}finally{submit.disabled=false;}
    };
    root.innerHTML='<p role="status">Carregando Veículos…</p>';
    try{await load();}catch(e){info(e.message);}
  }
  window.PortalFrota={mount};
})();