const BASE="https://igsoruvlyvydocdfatde.supabase.co";
Deno.serve(async(req)=>{
const origin=req.headers.get("origin")??"";
const headers={"Access-Control-Allow-Origin":["https://portal.bi.mcpack.com.br","https://lucassouza-design.github.io"].includes(origin)?origin:"https://portal.bi.mcpack.com.br","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
const out=(data:unknown,status=200)=>Response.json(data,{status,headers});
if(req.method==="OPTIONS")return new Response(null,{headers});
if(req.method!=="POST")return out({ok:false},405);
try{
// Aceita o token longo (64 hex) ou o código curto (12 caracteres); em ambos só o SHA-256 fica no banco.
const token=req.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64}|[a-hjkmnp-z2-9]{12})$/)?.[1];
if(!token)return out({ok:false,error:"Acesso privado necessário."},401);
const key=Deno.env.get("SERVICE_ROLE");if(!key)return out({ok:false},500);
const db=async(path:string)=>{const r=await fetch(BASE+"/rest/v1/"+path,{headers:{apikey:key,Authorization:"Bearer "+key}});if(!r.ok)throw Error("db");return r.json();};
const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,"0")).join("");
const access=await db("massagem_acessos_consulta?token_hash=eq."+hash+"&ativo=eq.true&expira_em=gt."+encodeURIComponent(new Date().toISOString())+"&select=id");
if(access.length!==1)return out({ok:false,error:"Acesso inválido ou expirado."},401);
const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const weeks=await db("massagem_semanas?data_atendimento=gte."+today+"&liberado=eq.true&order=data_atendimento.asc&limit=1&select=data_atendimento");
const w=weeks[0];if(!w||Date.now()>=Date.parse(w.data_atendimento+"T13:00:00-03:00"))return out({ok:true,date:null,bookings:[]});
const rows=await db("massagem_reservas?data_atendimento=eq."+w.data_atendimento+"&select=slot,odoo_hr_employee(name)&order=slot");
return out({ok:true,date:w.data_atendimento,bookings:rows.map((r:any)=>({slot:r.slot,name:r.odoo_hr_employee?.name??"Colaborador"}))});
}catch{return out({ok:false,error:"Não foi possível consultar a agenda."},500);}
});
