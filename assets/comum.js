/* Funções compartilhadas entre o formulário público e o painel */
(function(){
"use strict";

const CFG_PADRAO = {
  nome: "Convivência de Jovens 2027", data: "2027-01-29", dataFim: "2027-01-31",
  local: "Chácara Villas", valor: 250, entradaMin: 50,
  responsavel: "Ingrid", whatsapp: "(85) 99978-8391", inscricoesAbertas: true
};

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const brl = n => (Number(n)||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const r2 = n => Math.round((Number(n)||0)*100)/100;
const hojeISO = () => { const d=new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); };
const fmtData = iso => { if(!iso) return ""; const [y,m,d]=String(iso).slice(0,10).split("-"); return d+"/"+m+"/"+y; };
const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const soDig = s => String(s||"").replace(/\D/g,"");

function periodo(c){
  const a=c.data, b=c.dataFim;
  if(a&&b&&b!==a){ const ini = a.slice(0,4)===b.slice(0,4) ? fmtData(a).slice(0,5) : fmtData(a); return "De "+ini+" a "+fmtData(b); }
  if(a) return "Em "+fmtData(a); if(b) return "Até "+fmtData(b); return "";
}
const formaDe = i => i.forma || ((i.parcelas||[]).length>1 ? "parcelado" : "avista");
function nomeParcela(i,k){ if(formaDe(i)==="avista") return "À vista"; return k===0 ? "Entrada" : k+"ª parcela"; }
function rotuloPill(i,k){ if(formaDe(i)==="avista") return "Única"; return k===0 ? "Ent." : k+"ª"; }
const entradaMin = cfg => { const v=cfg.entradaMin; return (v===undefined||v===null||v==="")?50:r2(v); };

function mascaraCPF(v){ const d=soDig(v).slice(0,11); let o=d.slice(0,3); if(d.length>3)o+="."+d.slice(3,6); if(d.length>6)o+="."+d.slice(6,9); if(d.length>9)o+="-"+d.slice(9,11); return o; }
function mascaraTel(v){ const d=soDig(v).slice(0,11); if(d.length<=2) return d.length?"("+d:""; if(d.length<=6) return "("+d.slice(0,2)+") "+d.slice(2); if(d.length<=10) return "("+d.slice(0,2)+") "+d.slice(2,6)+"-"+d.slice(6); return "("+d.slice(0,2)+") "+d.slice(2,7)+"-"+d.slice(7); }
function cpfValido(v){
  const c=soDig(v); if(c.length!==11||/^(\d)\1{10}$/.test(c)) return false;
  let s=0; for(let i=0;i<9;i++) s+=+c[i]*(10-i); let d1=(s*10)%11; if(d1===10)d1=0; if(d1!==+c[9]) return false;
  s=0; for(let i=0;i<10;i++) s+=+c[i]*(11-i); let d2=(s*10)%11; if(d2===10)d2=0; return d2===+c[10];
}
function idade(nasc, ref){
  if(!nasc) return null; const [y,m,d]=nasc.split("-").map(Number);
  const r = (ref||hojeISO()).split("-").map(Number);
  let a=r[0]-y; if(r[1]<m||(r[1]===m&&r[2]<d)) a--; return a;
}
function dividir(total, n){
  const cents=Math.round((Number(total)||0)*100), base=Math.floor(cents/n), out=[];
  for(let i=0;i<n;i++) out.push((i===n-1? cents-base*(n-1) : base)/100);
  return out;
}
const novoId = () => "i"+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const protocolo = id => String(id||"").slice(-6).toUpperCase();
const normNome = s => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();

function calc(i){
  const parc = Array.isArray(i.parcelas)? i.parcelas : [];
  const hoje = hojeISO();
  const total = r2(parc.reduce((s,p)=>s+(+p.valor||0),0));
  const pago = r2(parc.filter(p=>p.pago).reduce((s,p)=>s+(+p.valor||0),0));
  const pagas = parc.filter(p=>p.pago).length;
  const vencidas = parc.filter(p=>!p.pago && p.vencimento && p.vencimento < hoje).length;
  const status = parc.length && pagas===parc.length ? "pago" : "aberto";
  return { total, pago, aReceber: r2(total-pago), pagas, n: parc.length, vencidas, status };
}

/* banco <-> tela */
function deBanco(r){
  return { id:r.id, nome:r.nome||"", nascimento:r.nascimento||"", cpf:r.cpf||"", telefone:r.telefone||"",
    obs:r.obs||"", forma:r.forma||"avista", parcelas:Array.isArray(r.parcelas)?r.parcelas:[],
    origem:r.origem||"admin", criadoEm:r.criado_em||"", atualizadoEm:r.atualizado_em||"" };
}
function paraBanco(i){
  const o={ id:i.id, nome:i.nome, nascimento:i.nascimento||null, cpf:i.cpf||"", telefone:i.telefone||"",
    obs:i.obs||"", forma:i.forma||"avista", origem:i.origem||"admin",
    parcelas:(i.parcelas||[]).map(p=>({valor:r2(p.valor),vencimento:p.vencimento||"",pago:!!p.pago,pagoEm:p.pago?(p.pagoEm||hojeISO()):""})) };
  if(i.criadoEm) o.criado_em=i.criadoEm;
  return o;
}

function cliente(){
  const c=window.CONV_CONFIG||{};
  if(!window.supabase || !c.SUPABASE_URL || /SEU-PROJETO/.test(c.SUPABASE_URL) || !c.SUPABASE_ANON_KEY || /COLE_AQUI/.test(c.SUPABASE_ANON_KEY)) return null;
  return window.supabase.createClient(c.SUPABASE_URL, c.SUPABASE_ANON_KEY);
}

let toastT=null;
function toast(msg){
  const t=$("#toast"); if(!t) return; t.textContent=msg; t.classList.add("show");
  clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("show"),3200);
}

function linkWhats(numero, texto){
  let d=soDig(numero); if(!d) return "";
  if(d.length<=11) d="55"+d;
  return "https://wa.me/"+d+"?text="+encodeURIComponent(texto);
}

window.Conv = { CFG_PADRAO, $, $$, brl, r2, hojeISO, fmtData, esc, soDig, periodo, formaDe, nomeParcela, rotuloPill,
  entradaMin, mascaraCPF, mascaraTel, cpfValido, idade, dividir, novoId, protocolo, normNome, calc,
  deBanco, paraBanco, cliente, toast, linkWhats };
})();
