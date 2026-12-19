/* Painel da organização – Convivência de Jovens 2027 */
(function(){
"use strict";
const C = window.Conv;
const { $, $$, brl, r2, hojeISO, fmtData, esc, soDig, toast } = C;
const LS_LIST = "cj2027-inscricoes";   // chave usada pela versão antiga (Netlify)
const LS_MIGRADO = "cj2027-migrado-supabase";

const sb = C.cliente();
const state = { list: [], config: Object.assign({}, C.CFG_PADRAO), filtro: "todos", busca: "" };
let canal = null;

const cfgMin = () => C.entradaMin(state.config);
const setSync = t => { $("#sync").textContent = t; };
function telas(qual){
  ["telaSemConfig","telaLogin","telaNegado","telaPainel"].forEach(id => $("#"+id).hidden = id!==qual);
  $("#heroAcoes").hidden = qual!=="telaPainel";
}

/* ---------- autenticação ---------- */
async function verificarSessao(){
  if(!sb){ telas("telaSemConfig"); setSync("Supabase não configurado"); return; }
  const { data:{ session } } = await sb.auth.getSession();
  if(!session){ telas("telaLogin"); setSync("Faça login para ver as inscrições"); return; }
  const { data:ehAdmin, error } = await sb.rpc("sou_admin");
  if(error || !ehAdmin){ $("#negEmail").textContent = session.user.email; telas("telaNegado"); setSync("Sem permissão"); return; }
  telas("telaPainel");
  await carregarTudo();
  assinarTempoReal();
}

$("#telaLogin").addEventListener("submit", async e=>{
  e.preventDefault();
  const email=$("#lEmail").value.trim(), senha=$("#lSenha").value;
  if(!email||!senha){ $("#eLogin").textContent="Preencha e-mail e senha."; return; }
  const b=$("#btnEntrar"); b.disabled=true; b.textContent="Entrando…";
  const { error } = await sb.auth.signInWithPassword({ email, password: senha });
  b.disabled=false; b.textContent="Entrar";
  if(error){ $("#eLogin").textContent = /confirm/i.test(error.message) ? "Confirme seu e-mail antes de entrar." : "E-mail ou senha incorretos."; return; }
  $("#eLogin").textContent=""; $("#lSenha").value="";
  verificarSessao();
});
$("#btnEsqueci").addEventListener("click", async ()=>{
  const email=$("#lEmail").value.trim();
  if(!email){ $("#eLogin").textContent="Digite seu e-mail acima e toque de novo em “Esqueci minha senha”."; return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  $("#eLogin").textContent = error ? "Não foi possível enviar agora." : "Enviamos um link para redefinir a senha no seu e-mail.";
});
async function sair(){ if(canal) sb.removeChannel(canal); canal=null; await sb.auth.signOut(); state.list=[]; verificarSessao(); }
$("#btnSair").addEventListener("click", sair);
$("#btnSair2").addEventListener("click", sair);

/* ---------- dados ---------- */
async function carregarTudo(){
  setSync("Carregando…");
  const [ins, cfg] = await Promise.all([
    sb.from("inscricoes").select("*").order("nome"),
    sb.from("config").select("dados").eq("id",1).maybeSingle()
  ]);
  if(ins.error){ setSync("Não foi possível carregar as inscrições"); console.error(ins.error); return; }
  state.list = (ins.data||[]).map(C.deBanco);
  if(!cfg.error && cfg.data && cfg.data.dados) state.config = Object.assign({}, C.CFG_PADRAO, cfg.data.dados);
  setSync("Dados na nuvem, atualizados em tempo real");
  render();
}
let recarregarT=null;
function assinarTempoReal(){
  if(canal) return;
  canal = sb.channel("conv2027")
    .on("postgres_changes", { event:"*", schema:"public", table:"inscricoes" }, ev=>{
      if(ev.eventType==="DELETE"){ state.list = state.list.filter(x=>x.id!==ev.old.id); }
      else {
        const novo=C.deBanco(ev.new), i=state.list.findIndex(x=>x.id===novo.id);
        if(i>=0) state.list[i]=novo; else { state.list.push(novo); if(novo.origem==="online") toast("Nova inscrição pelo link: "+novo.nome); }
      }
      render();
    })
    .on("postgres_changes", { event:"*", schema:"public", table:"config" }, ev=>{
      if(ev.new && ev.new.dados){ state.config = Object.assign({}, C.CFG_PADRAO, ev.new.dados); render(); }
    })
    .subscribe(st=>{
      if(st==="CHANNEL_ERROR"||st==="TIMED_OUT"){ setSync("Sem tempo real. Recarregue a página para atualizar."); }
    });
  document.addEventListener("visibilitychange", ()=>{
    if(document.visibilityState==="visible"){ clearTimeout(recarregarT); recarregarT=setTimeout(carregarTudo, 300); }
  });
}

async function salvarInscricao(i){
  const { error } = await sb.from("inscricoes").upsert(C.paraBanco(i));
  if(error){ console.error(error); toast("Não foi possível salvar. Tente de novo."); return false; }
  const idx=state.list.findIndex(x=>x.id===i.id); if(idx>=0) state.list[idx]=i; else state.list.push(i);
  render(); return true;
}
async function excluirInscricao(id){
  const { error } = await sb.from("inscricoes").delete().eq("id",id);
  if(error){ console.error(error); toast("Não foi possível excluir."); return false; }
  state.list=state.list.filter(x=>x.id!==id); render(); return true;
}
async function salvarConfig(cfg){
  const { error } = await sb.from("config").upsert({ id:1, dados:cfg });
  if(error){ console.error(error); toast("Não foi possível salvar a configuração."); return false; }
  state.config=Object.assign({}, C.CFG_PADRAO, cfg); render(); return true;
}

/* ---------- cálculos e filtros ---------- */
function ordenadas(){ return state.list.slice().sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR")); }
function duplicados(){
  const porChave={}, dup=new Set();
  state.list.forEach(i=>{
    const ks=[]; if(C.cpfValido(i.cpf)) ks.push("c"+soDig(i.cpf)); if(i.nascimento) ks.push("n"+C.normNome(i.nome)+i.nascimento);
    ks.forEach(k=>{ if(porChave[k]){ dup.add(porChave[k]); dup.add(i.id); } else porChave[k]=i.id; });
  });
  return dup;
}
function filtradas(){
  const q=state.busca.trim().toLowerCase(), qd=soDig(q);
  return ordenadas().filter(i=>{
    const c=C.calc(i);
    if(state.filtro==="pago" && c.status!=="pago") return false;
    if(state.filtro==="aberto" && c.status!=="aberto") return false;
    if(state.filtro==="vencida" && !c.vencidas) return false;
    if(state.filtro==="online" && i.origem!=="online") return false;
    if(!q) return true;
    return (i.nome||"").toLowerCase().includes(q) || (qd.length>=3 && (soDig(i.cpf).includes(qd) || soDig(i.telefone).includes(qd)));
  });
}
const nomeFiltro = () => ({todos:"Todos",pago:"Pagos",aberto:"Em aberto",vencida:"Com parcela vencida",online:"Inscritos pelo link"})[state.filtro];

/* ---------- tela ---------- */
function render(){
  const cfg=state.config;
  $("#evNome").textContent = cfg.nome || "Convivência de Jovens 2027";
  const info=[]; const per=C.periodo(cfg); if(per) info.push(per); if(cfg.local) info.push(cfg.local); if(cfg.valor) info.push("Inscrição "+brl(cfg.valor));
  $("#evInfo").textContent = info.length? info.join(" – ") : "Controle de inscrições e pagamentos";

  let pagos=0, abertos=0, venc=0, rec=0, arec=0, onl=0;
  state.list.forEach(i=>{ const c=C.calc(i); c.status==="pago"?pagos++:abertos++; if(c.vencidas)venc++; if(i.origem==="online")onl++; rec+=c.pago; arec+=c.aReceber; });
  $("#sTotal").textContent=state.list.length; $("#sPagos").textContent=pagos; $("#sAbertos").textContent=abertos;
  $("#sRecebido").textContent=brl(rec); $("#sReceber").textContent=brl(arec);
  $("#sBar").style.width=(rec+arec>0?Math.round(rec/(rec+arec)*100):0)+"%";
  $("#cTodos").textContent=state.list.length; $("#cPago").textContent=pagos; $("#cAberto").textContent=abertos; $("#cVencida").textContent=venc; $("#cOnline").textContent=onl;

  const rows=filtradas(), hoje=hojeISO(), dup=duplicados();
  $("#tbody").innerHTML = rows.map(i=>{
    const c=C.calc(i), id=C.idade(i.nascimento, cfg.data);
    const tCpf = !soDig(i.cpf) ? ' <span class="tag tag-cpf">sem CPF</span>' : (C.cpfValido(i.cpf)? "" : ' <span class="tag tag-cpf">a confirmar</span>');
    const tags = (i.origem==="online"?' <span class="tag tag-online">pelo link</span>':"") + (dup.has(i.id)?' <span class="tag tag-dup">possível duplicado</span>':"");
    const pills=(i.parcelas||[]).map((p,k)=>{
      const cls=p.pago?"paga":(p.vencimento&&p.vencimento<hoje?"vencida":"");
      const tip=C.nomeParcela(i,k)+": "+brl(p.valor)+(p.vencimento?" – vence "+fmtData(p.vencimento):"")+(p.pago?" – paga"+(p.pagoEm?" em "+fmtData(p.pagoEm):""):cls?" – vencida":" – em aberto")+". Toque para "+(p.pago?"marcar em aberto":"marcar como paga")+".";
      return `<button class="pill ${cls}" data-act="toggle" data-id="${esc(i.id)}" data-k="${k}" title="${esc(tip)}" aria-label="${esc(tip)}">${C.rotuloPill(i,k)}<small>${p.pago?"paga":(cls?"vencida":(p.vencimento?fmtData(p.vencimento).slice(0,5):"aberta"))}</small></button>`;
    }).join("");
    return `<tr>
      <td class="c-nome"><span class="nome">${esc(i.nome)}</span>${id!==null?` <span class="idade">${id} anos</span>`:""}${tags}
        <span class="meta">${fmtData(i.nascimento)}${i.cpf?" – CPF "+esc(i.cpf):""}${tCpf}${i.telefone?" – "+esc(i.telefone):""}</span></td>
      <td class="c-nasc mono">${fmtData(i.nascimento)}</td>
      <td class="c-cpf mono">${esc(i.cpf)}${tCpf}</td>
      <td class="c-parc"><div class="pills">${pills}</div></td>
      <td class="c-valor num">${brl(c.total)}</td>
      <td class="c-receb num">${brl(c.pago)}</td>
      <td class="c-status"><span class="status ${c.status}">${c.status==="pago"?"Pago":"Em aberto"}</span></td>
      <td class="c-acoes"><div class="acoes"><button class="btn btn-line btn-sm" data-act="edit" data-id="${esc(i.id)}">Abrir</button></div></td>
    </tr>`;
  }).join("");
  const em=$("#empty");
  if(!rows.length){
    em.hidden=false;
    em.innerHTML = state.list.length
      ? `<strong>Nenhuma inscrição encontrada</strong>Mude o filtro ou a busca.`
      : `<strong>Nenhuma inscrição ainda</strong>Compartilhe o link de inscrição ou toque em “Nova inscrição”.`;
  } else em.hidden=true;
}

/* ---------- formulário ---------- */
let editando=null, formaForm="avista", nRest=3, parcelasForm=[], entradaDigitada=false;
const dlg=$("#dlg");
function linhaParcela(p,k){
  const rot = formaForm==="avista" ? "Valor" : (k===0 ? "Entrada" : k+"ª");
  const nome = formaForm==="avista" ? "pagamento à vista" : (k===0 ? "entrada" : k+"ª parcela");
  return `<div class="parc-row" data-k="${k}">
      <span class="n">${rot}</span>
      <input type="number" min="0" step="0.01" inputmode="decimal" data-f="valor" value="${p.valor}" aria-label="Valor da ${nome}">
      <input type="date" data-f="vencimento" value="${p.vencimento||""}" aria-label="Vencimento da ${nome}">
      <label class="pg"><input type="checkbox" data-f="pago" ${p.pago?"checked":""}> Paga</label>
      <div class="pago-em ${p.pago?"show":""}">Pago em <input type="date" data-f="pagoEm" value="${p.pagoEm||""}" aria-label="Data do pagamento da ${nome}"></div>
    </div>`;
}
function desenharParcelas(){
  let h=`<div class="parc-label"><span></span><span>Valor (R$)</span><span>Vencimento</span><span></span></div>`;
  h+=linhaParcela(parcelasForm[0],0);
  if(formaForm==="parcelado"){
    h+=`<div class="rest-line"><span>Restante de <b id="restVal"></b> em</span>
      <div class="seg seg-sm" role="group" aria-label="Parcelas do restante">${[1,2,3].map(n=>`<button type="button" data-rest="${n}" aria-pressed="${n===nRest}">${n}x</button>`).join("")}</div></div>`;
    for(let k=1;k<parcelasForm.length;k++) h+=linhaParcela(parcelasForm[k],k);
  }
  h+=`<div class="soma" id="soma"></div>`;
  $("#parcelas").innerHTML=h; conferirSoma();
}
function conferirSoma(){
  const tot=r2(parcelasForm.reduce((s,p)=>s+(+p.valor||0),0)), alvo=r2($("#fValor").value), el=$("#soma"); if(!el) return;
  const msg=(t,c)=>{ el.textContent=t; el.className="soma "+(c||""); };
  if(formaForm==="avista"){ tot!==alvo ? msg("O valor à vista ("+brl(tot)+") é diferente do valor da inscrição ("+brl(alvo)+").","bad") : msg(""); return; }
  const min=cfgMin(), ent=r2(parcelasForm[0].valor), resto=r2(alvo-ent), falta=r2(alvo-tot), rv=$("#restVal");
  if(rv) rv.textContent=brl(Math.max(0,resto));
  if(ent<min) msg("A entrada deve ser de pelo menos "+brl(min)+".","bad");
  else if(ent>=alvo) msg("A entrada cobre o valor total. Nesse caso, escolha À vista.","bad");
  else if(falta>0) msg("Falta distribuir "+brl(falta)+" nas parcelas.","bad");
  else if(falta<0) msg("As parcelas passam "+brl(-falta)+" do valor da inscrição.","bad");
  else msg("Total confere: "+brl(alvo)+". Ao mudar um valor, as parcelas seguintes se ajustam.","ok");
}
function recalcularDepois(k){
  const total=r2($("#fValor").value), ja=r2(parcelasForm.slice(0,k+1).reduce((s,p)=>s+(+p.valor||0),0)), n=parcelasForm.length-k-1;
  if(n<=0) return;
  C.dividir(Math.max(0,r2(total-ja)),n).forEach((v,j)=>{ parcelasForm[k+1+j].valor=v; });
}
function atualizarValoresParcelas(k){
  $$("#parcelas .parc-row").forEach(row=>{ const j=+row.dataset.k; if(j>k) row.querySelector('[data-f="valor"]').value=parcelasForm[j].valor; });
}
function redistribuir(){
  const total=r2($("#fValor").value), antigo=parcelasForm, len=formaForm==="avista"?1:1+nRest;
  parcelasForm=Array.from({length:len},(_,k)=>Object.assign({valor:0,vencimento:"",pago:false,pagoEm:""}, antigo[k]||{}));
  if(formaForm==="avista"){ parcelasForm[0].valor=total; entradaDigitada=false; }
  else { if(!entradaDigitada) parcelasForm[0].valor=Math.min(total,cfgMin()); recalcularDepois(0); }
  desenharParcelas();
}
function marcarSeg(){ $$("#segForma button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.forma===formaForm))); }
function mostrarIdade(){
  const id=C.idade($("#fNasc").value, state.config.data);
  $("#hIdade").textContent = id===null? "" : id+" anos no primeiro dia do evento";
}
function abrirForm(i){
  editando=i||null;
  $("#dlgTitulo").textContent = i? "Inscrição de "+i.nome.split(" ")[0] : "Nova inscrição";
  $("#btnSalvar").textContent = i? "Salvar alterações" : "Salvar inscrição";
  $("#btnExcluir").hidden=!i;
  $("#fNome").value=i?i.nome:""; $("#fNasc").value=i?i.nascimento:""; $("#fCpf").value=i?i.cpf:""; $("#fTel").value=i?i.telefone:""; $("#fObs").value=i?(i.obs||""):"";
  ["eNome","eNasc","eCpf"].forEach(k=>$("#"+k).textContent="");
  const av=$("#avisoOnline");
  if(i && i.origem==="online"){ av.hidden=false; av.textContent="Inscrição feita pelo link em "+fmtData((i.criadoEm||"").slice(0,10))+" – nº "+C.protocolo(i.id)+". Confira as parcelas e os vencimentos."; } else av.hidden=true;
  const z=$("#btnZap"), lz=i&&soDig(i.telefone).length>=10 ? C.linkWhats(i.telefone, "Olá, "+i.nome.split(" ")[0]+"! Sua inscrição na "+(state.config.nome||"Convivência")+" está confirmada (nº "+C.protocolo(i.id)+").") : "";
  z.hidden=!lz; if(lz) z.href=lz;
  if(i){
    parcelasForm=(i.parcelas||[]).map(p=>Object.assign({},p));
    if(!parcelasForm.length) parcelasForm=[{valor:0,vencimento:"",pago:false,pagoEm:""}];
    formaForm=C.formaDe(i); nRest=Math.max(1,Math.min(3,parcelasForm.length-1)); entradaDigitada=formaForm==="parcelado";
    $("#fValor").value=r2(parcelasForm.reduce((s,p)=>s+(+p.valor||0),0));
  } else {
    formaForm="avista"; nRest=3; entradaDigitada=false; $("#fValor").value=state.config.valor||"";
    parcelasForm=[{valor:r2(state.config.valor||0),vencimento:"",pago:false,pagoEm:""}];
  }
  marcarSeg(); desenharParcelas(); mostrarIdade();
  dlg.showModal(); setTimeout(()=>$("#fNome").focus(),30);
}
$("#fCpf").addEventListener("input",e=>{ e.target.value=C.mascaraCPF(e.target.value); $("#eCpf").textContent=""; });
$("#fTel").addEventListener("input",e=>{ e.target.value=C.mascaraTel(e.target.value); });
$("#fNasc").addEventListener("input",mostrarIdade);
$("#fValor").addEventListener("input",redistribuir);
$$("#segForma button").forEach(b=>b.addEventListener("click",()=>{ formaForm=b.dataset.forma; marcarSeg(); redistribuir(); }));
$("#parcelas").addEventListener("click",e=>{ const b=e.target.closest("button[data-rest]"); if(!b) return; nRest=+b.dataset.rest; redistribuir(); });
$("#parcelas").addEventListener("input",e=>{
  const row=e.target.closest(".parc-row"); if(!row) return; const k=+row.dataset.k, f=e.target.dataset.f, p=parcelasForm[k];
  if(f==="valor"){ p.valor=r2(e.target.value); if(k===0) entradaDigitada=true; recalcularDepois(k); atualizarValoresParcelas(k); conferirSoma(); }
  else if(f==="vencimento") p.vencimento=e.target.value;
  else if(f==="pagoEm") p.pagoEm=e.target.value;
  else if(f==="pago"){ p.pago=e.target.checked; if(p.pago&&!p.pagoEm) p.pagoEm=hojeISO(); if(!p.pago) p.pagoEm=""; desenharParcelas(); }
});
$("#form").addEventListener("submit", async e=>{
  e.preventDefault();
  const nome=$("#fNome").value.trim().replace(/\s+/g," "), nasc=$("#fNasc").value, cpf=C.mascaraCPF($("#fCpf").value);
  let ok=true;
  $("#eNome").textContent = nome.split(" ").length<2 ? (ok=false,"Informe o nome completo (nome e sobrenome).") : "";
  $("#eNasc").textContent = nasc && nasc>hojeISO() ? (ok=false,"A data de nascimento não pode ser no futuro.") : "";
  $("#eCpf").textContent="";
  if(C.cpfValido(cpf)){
    const dup=state.list.find(x=>soDig(x.cpf)===soDig(cpf) && (!editando||x.id!==editando.id));
    if(dup){ ok=false; $("#eCpf").textContent="Este CPF já está inscrito: "+dup.nome+"."; }
  }
  const alvo=r2($("#fValor").value), tot=r2(parcelasForm.reduce((s,p)=>s+(+p.valor||0),0)), ent=r2(parcelasForm[0].valor);
  if(formaForm==="avista"){ if(tot!==alvo){ ok=false; toast("O valor à vista precisa ser igual ao valor da inscrição."); } }
  else if(ent<cfgMin()){ ok=false; toast("A entrada deve ser de pelo menos "+brl(cfgMin())+"."); }
  else if(ent>=alvo){ ok=false; toast("A entrada cobre o valor total. Escolha À vista."); }
  else if(tot!==alvo){ ok=false; toast("Ajuste as parcelas: a soma precisa ser igual ao valor da inscrição."); }
  else if(parcelasForm.slice(1).some(p=>!(+p.valor>0))){ ok=false; toast("Há parcela com valor zero. Diminua a quantidade de parcelas."); }
  if(!ok) return;
  const reg={ id:editando?editando.id:C.novoId(), nome, nascimento:nasc, cpf:soDig(cpf)?cpf:"", telefone:$("#fTel").value.trim(),
    obs:$("#fObs").value.trim(), forma:formaForm, origem:editando?editando.origem:"admin",
    parcelas:parcelasForm.map(p=>({valor:r2(p.valor),vencimento:p.vencimento||"",pago:!!p.pago,pagoEm:p.pago?(p.pagoEm||hojeISO()):""})),
    criadoEm:editando?editando.criadoEm:"" };
  const b=$("#btnSalvar"); b.disabled=true;
  const res=await salvarInscricao(reg); b.disabled=false;
  if(res){ dlg.close(); toast(editando?"Inscrição atualizada.":"Inscrição salva."); }
});

/* exclusão */
let aExcluir=null;
$("#btnExcluir").addEventListener("click",()=>{ aExcluir=editando; $("#delTxt").textContent="A inscrição de "+editando.nome+" e o histórico de pagamentos serão apagados."; $("#dlgDel").showModal(); });
$("#btnDelOk").addEventListener("click",async()=>{ if(!aExcluir) return; const ok=await excluirInscricao(aExcluir.id); $("#dlgDel").close(); if(ok){ dlg.close(); toast("Inscrição excluída."); } });
$$("[data-close]").forEach(b=>b.addEventListener("click",()=>b.closest("dialog").close()));

/* lista */
$("#tbody").addEventListener("click", async e=>{
  const b=e.target.closest("button[data-act]"); if(!b) return;
  const i=state.list.find(x=>x.id===b.dataset.id); if(!i) return;
  if(b.dataset.act==="edit") return abrirForm(i);
  if(b.dataset.act==="toggle"){
    const novo=JSON.parse(JSON.stringify(i)), p=novo.parcelas[+b.dataset.k];
    p.pago=!p.pago; p.pagoEm=p.pago?hojeISO():"";
    if(await salvarInscricao(novo)) toast(C.nomeParcela(i,+b.dataset.k)+" de "+i.nome.split(" ")[0]+(p.pago?" marcada como paga.":" marcada em aberto."));
  }
});

/* configuração */
$("#btnConfig").addEventListener("click",()=>{
  const c=state.config;
  $("#cNome").value=c.nome||""; $("#cLocal").value=c.local||""; $("#cData").value=c.data||""; $("#cDataFim").value=c.dataFim||"";
  $("#cValor").value=c.valor||""; $("#cMin").value=cfgMin(); $("#cResp").value=c.responsavel||""; $("#cZap").value=c.whatsapp||"";
  $("#cAbertas").checked=c.inscricoesAbertas!==false; $("#eDataFim").textContent="";
  $("#dlgCfg").showModal();
});
$("#cZap").addEventListener("input",e=>{ e.target.value=C.mascaraTel(e.target.value); });
$("#formCfg").addEventListener("submit",async e=>{
  e.preventDefault();
  const ini=$("#cData").value, fim=$("#cDataFim").value;
  if(ini&&fim&&fim<ini){ $("#eDataFim").textContent="O último dia não pode ser antes do primeiro."; return; }
  const cfg={ nome:$("#cNome").value.trim()||"Convivência de Jovens 2027", local:$("#cLocal").value.trim(), data:ini, dataFim:fim,
    valor:r2($("#cValor").value), entradaMin:$("#cMin").value===""?50:r2($("#cMin").value),
    responsavel:$("#cResp").value.trim(), whatsapp:$("#cZap").value.trim(), inscricoesAbertas:$("#cAbertas").checked };
  if(await salvarConfig(cfg)){ $("#dlgCfg").close(); toast("Configuração salva."); }
});

$("#btnNova").addEventListener("click",()=>abrirForm(null));
$("#btnPoster").addEventListener("click",()=>$("#dlgBanner").showModal());
$("#busca").addEventListener("input",e=>{ state.busca=e.target.value; render(); });
$$(".chip").forEach(c=>c.addEventListener("click",()=>{ state.filtro=c.dataset.f; $$(".chip").forEach(x=>x.setAttribute("aria-pressed",String(x===c))); render(); }));

/* menu */
const menu=$("#menu"), bMenu=$("#btnMenu");
bMenu.addEventListener("click",e=>{ e.stopPropagation(); const o=!menu.classList.contains("open"); menu.classList.toggle("open",o); bMenu.setAttribute("aria-expanded",String(o)); });
document.addEventListener("click",e=>{ if(!e.target.closest(".menu-wrap")){ menu.classList.remove("open"); bMenu.setAttribute("aria-expanded","false"); } });
menu.addEventListener("click", async e=>{
  const b=e.target.closest("button[data-acao]"); if(!b) return;
  menu.classList.remove("open"); bMenu.setAttribute("aria-expanded","false");
  const a=b.dataset.acao;
  try{
    if(a==="copiar"){
      const link=new URL("./", location.href).href;
      try{ await navigator.clipboard.writeText(link); toast("Link copiado: "+link); } catch(err){ prompt("Copie o link de inscrição:", link); }
      return;
    }
    if(a==="migrar") return prepararMigracao();
    if(a==="excel") return $("#arqExcel").click();
    if(!state.list.length) return toast("Ainda não há inscrições para o relatório.");
    if(a==="xlsx") exportarExcel(); else if(a==="pdf") await exportarPDF(); else await exportarCobranca();
  }catch(err){ console.error(err); toast("Algo deu errado. Recarregue a página e tente de novo."); }
});

/* ---------- importar da versão antiga ---------- */
let importarFn=null;
function abrirImport(tit, txt, fn, rotulo){
  $("#impTit").textContent=tit; $("#impTxt").innerHTML=txt; importarFn=fn;
  const b=$("#btnImpOk"); b.hidden=!fn; b.textContent=rotulo||"Importar"; $("#dlgImp").showModal();
}
$("#btnImpOk").addEventListener("click", async ()=>{
  if(!importarFn) return; const b=$("#btnImpOk"); b.disabled=true; b.textContent="Importando…";
  try{ await importarFn(); } finally { b.disabled=false; $("#dlgImp").close(); }
});
async function enviarEmLotes(regs){
  for(let k=0;k<regs.length;k+=200){
    const { error } = await sb.from("inscricoes").upsert(regs.slice(k,k+200).map(C.paraBanco));
    if(error) throw error;
  }
}
function prepararMigracao(){
  let antigos=[];
  try{ antigos=JSON.parse(localStorage.getItem(LS_LIST)||"[]"); }catch(e){ antigos=[]; }
  if(!Array.isArray(antigos)||!antigos.length){
    return abrirImport("Nada para importar neste navegador",
      "Não encontrei inscrições da versão antiga aqui. Abra este painel <b>no mesmo aparelho e no mesmo navegador</b> onde as inscrições foram feitas (o celular ou computador da Ingrid), pelo <b>mesmo endereço do site no Netlify</b>.<br><br>Se não der certo, gere o <b>Excel completo</b> na versão antiga e use “Importar do Excel completo”.", null);
  }
  const ids=new Set(state.list.map(x=>x.id));
  const novos=antigos.filter(x=>x&&x.id&&x.nome&&!ids.has(x.id));
  const ja=localStorage.getItem(LS_MIGRADO);
  abrirImport("Importar deste navegador",
    `Encontrei <b>${antigos.length}</b> inscrições salvas neste navegador. <b>${novos.length}</b> ainda não estão na nuvem${novos.length<antigos.length?` (as outras ${antigos.length-novos.length} já foram enviadas)`:""}.`+(ja?`<br><br>Uma importação já foi feita daqui em ${esc(ja)}.`:"")+`<br><br>Nada é apagado deste navegador.`,
    novos.length ? async ()=>{
      const regs=novos.map(x=>({ id:x.id, nome:x.nome, nascimento:x.nascimento||"", cpf:x.cpf&&soDig(x.cpf).replace(/0/g,"")?x.cpf:"",
        telefone:x.telefone||"", obs:x.obs||"", forma:C.formaDe(x), origem:"migrado", parcelas:Array.isArray(x.parcelas)&&x.parcelas.length?x.parcelas:[{valor:0,vencimento:"",pago:false,pagoEm:""}],
        criadoEm:x.criadoEm||"" }));
      try{ await enviarEmLotes(regs); localStorage.setItem(LS_MIGRADO, new Date().toLocaleString("pt-BR")); toast(regs.length+" inscrições enviadas para a nuvem."); await carregarTudo(); }
      catch(err){ console.error(err); toast("A importação falhou. Nada foi duplicado; tente de novo."); }
    } : null, "Enviar "+novos.length+" para a nuvem");
}

/* Excel completo gerado pela versão antiga */
function dataDeCelula(v){
  if(v===undefined||v===null||v==="") return "";
  if(typeof v==="number"){ const d=window.XLSX.SSF.parse_date_code(v); if(d) return d.y+"-"+String(d.m).padStart(2,"0")+"-"+String(d.d).padStart(2,"0"); }
  const m=String(v).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if(m) return m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0");
  const n=String(v).trim().match(/^(\d{4})-(\d{2})-(\d{2})/); return n? n[0] : "";
}
const numCelula = v => typeof v==="number" ? v : r2(String(v||"").replace(/[R$\s.]/g,"").replace(",","."));
$("#arqExcel").addEventListener("change", async e=>{
  const f=e.target.files[0]; e.target.value=""; if(!f) return;
  try{
    const wb=window.XLSX.read(await f.arrayBuffer(), {type:"array"});
    const ws=wb.Sheets["Inscrições"]||wb.Sheets[wb.SheetNames[0]];
    const linhas=window.XLSX.utils.sheet_to_json(ws,{defval:""});
    const grupos=["Entrada / à vista","1ª parcela","2ª parcela","3ª parcela"];
    const existentes=new Set(state.list.map(i=>C.normNome(i.nome)+"|"+(i.nascimento||"")));
    const regs=[];
    linhas.forEach(l=>{
      const nome=String(l["Nome completo"]||"").trim(); if(!nome) return;
      const nasc=dataDeCelula(l["Data de nascimento"]);
      const chave=C.normNome(nome)+"|"+nasc; if(existentes.has(chave)) return; existentes.add(chave);
      const parcelas=[];
      grupos.forEach(g=>{
        const val=l[g+" – valor"]; if(val===""||val===undefined) return;
        const sit=String(l[g+" – situação"]||""), pagoEm=dataDeCelula(l[g+" – pago em"]);
        parcelas.push({ valor:numCelula(val), vencimento:dataDeCelula(l[g+" – vencimento"]), pago:/paga/i.test(sit), pagoEm:/paga/i.test(sit)?(pagoEm||hojeISO()):"" });
      });
      if(!parcelas.length) parcelas.push({valor:numCelula(l["Valor total"]),vencimento:"",pago:/pago/i.test(String(l["Status"]||"")),pagoEm:""});
      const cpf=String(l["CPF"]||"").trim();
      regs.push({ id:C.novoId()+regs.length, nome, nascimento:nasc, cpf:soDig(cpf).replace(/0/g,"")?C.mascaraCPF(cpf):"", telefone:"",
        obs:String(l["Observações"]||"").trim(), forma:parcelas.length>1?"parcelado":"avista", origem:"migrado", parcelas });
    });
    if(!regs.length) return abrirImport("Nada novo no arquivo","Todas as inscrições desse Excel já estão na nuvem (mesmo nome e data de nascimento), ou o arquivo não é o “Excel completo” da versão antiga.",null);
    abrirImport("Importar do Excel",`Encontrei <b>${regs.length}</b> inscrições novas em <b>${esc(f.name)}</b>. As que já estão na nuvem (mesmo nome e nascimento) foram ignoradas.`,
      async ()=>{ try{ await enviarEmLotes(regs); toast(regs.length+" inscrições importadas."); await carregarTudo(); }catch(err){ console.error(err); toast("A importação falhou. Tente de novo."); } },
      "Importar "+regs.length);
  }catch(err){ console.error(err); toast("Não consegui ler esse arquivo. Use o Excel completo gerado pela versão antiga."); }
});

/* ---------- relatórios ---------- */
function baixar(nome, blob){
  const url=URL.createObjectURL(blob), a=document.createElement("a");
  a.href=url; a.download=nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),2000);
  toast("Relatório pronto: "+nome);
}
const carimbo=()=>{ const d=new Date(); return fmtData(hojeISO())+" às "+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0"); };
const slug=()=>(state.config.nome||"convivencia-2027").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
function situacaoParcela(p){ if(p.pago) return "Paga"; if(p.vencimento&&p.vencimento<hojeISO()) return "Vencida"; return "Em aberto"; }
const origemTxt = o => ({online:"Pelo link",migrado:"Versão antiga",admin:"Organização"})[o]||"Organização";

function exportarExcel(){
  const X=window.XLSX, lista=ordenadas(), moeda="R$ #,##0.00";
  const cab=["Nº","Nome completo","Data de nascimento","Idade","CPF","WhatsApp","Valor total","Forma"];
  ["Entrada / à vista","1ª parcela","2ª parcela","3ª parcela"].forEach(t=>cab.push(t+" – valor",t+" – vencimento",t+" – situação",t+" – pago em"));
  cab.push("Total pago","A receber","Status","Origem","Protocolo","Observações");
  const linhas=[cab];
  lista.forEach((i,n)=>{
    const c=C.calc(i), l=[n+1,i.nome,fmtData(i.nascimento),C.idade(i.nascimento,state.config.data)??"",i.cpf,i.telefone,c.total,C.formaDe(i)==="avista"?"À vista":"Entrada + "+(c.n-1)+"x"];
    for(let k=0;k<4;k++){ const p=(i.parcelas||[])[k]; if(p) l.push(p.valor,fmtData(p.vencimento),situacaoParcela(p),fmtData(p.pagoEm)); else l.push("","","",""); }
    l.push(c.pago,c.aReceber,c.status==="pago"?"Pago":"Em aberto",origemTxt(i.origem),C.protocolo(i.id),i.obs||"");
    linhas.push(l);
  });
  const ws1=X.utils.aoa_to_sheet(linhas), colMoeda=[6,8,12,16,20,24,25];
  for(let r=1;r<linhas.length;r++) colMoeda.forEach(cn=>{ const ref=X.utils.encode_cell({r,c:cn}); if(ws1[ref]&&ws1[ref].t==="n") ws1[ref].z=moeda; });
  ws1["!cols"]=[{wch:5},{wch:34},{wch:14},{wch:7},{wch:16},{wch:16},{wch:12},{wch:13}].concat(Array(16).fill(0).map((_,j)=>({wch:j%4===0?14:13}))).concat([{wch:12},{wch:12},{wch:11},{wch:14},{wch:10},{wch:30}]);
  ws1["!autofilter"]={ref:X.utils.encode_range({s:{r:0,c:0},e:{r:linhas.length-1,c:cab.length-1}})};

  const lp=[["Nome completo","WhatsApp","Parcela","Valor","Vencimento","Situação","Pago em"]];
  lista.forEach(i=>(i.parcelas||[]).forEach((p,k)=>lp.push([i.nome,i.telefone,C.nomeParcela(i,k),p.valor,fmtData(p.vencimento),situacaoParcela(p),fmtData(p.pagoEm)])));
  const ws2=X.utils.aoa_to_sheet(lp);
  for(let r=1;r<lp.length;r++){ const ref=X.utils.encode_cell({r,c:3}); if(ws2[ref]) ws2[ref].z=moeda; }
  ws2["!cols"]=[{wch:34},{wch:16},{wch:13},{wch:12},{wch:13},{wch:11},{wch:13}];

  let pagos=0,ab=0,venc=0,rec=0,arec=0,onl=0;
  lista.forEach(i=>{ const c=C.calc(i); c.status==="pago"?pagos++:ab++; if(c.vencidas)venc++; if(i.origem==="online")onl++; rec+=c.pago; arec+=c.aReceber; });
  const res=[["Resumo – "+(state.config.nome||"")+(C.periodo(state.config)?" ("+C.periodo(state.config)+")":"")],["Gerado em",carimbo()],[],
    ["Total de inscritos",lista.length],["Pagos",pagos],["Em aberto",ab],["Com parcela vencida",venc],["Inscritos pelo link",onl],[],
    ["Total previsto",r2(rec+arec)],["Total recebido",r2(rec)],["A receber",r2(arec)]];
  const ws3=X.utils.aoa_to_sheet(res); ["B10","B11","B12"].forEach(r=>{ if(ws3[r]) ws3[r].z=moeda; }); ws3["!cols"]=[{wch:26},{wch:20}];

  const wb=X.utils.book_new();
  X.utils.book_append_sheet(wb,ws1,"Inscrições"); X.utils.book_append_sheet(wb,ws2,"Parcelas"); X.utils.book_append_sheet(wb,ws3,"Resumo");
  baixar("inscricoes-"+slug()+"-"+hojeISO()+".xlsx", new Blob([X.write(wb,{bookType:"xlsx",type:"array"})],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
}

let bannerData=null;
async function carregarBanner(){
  if(bannerData!==null) return bannerData;
  try{
    const r=await fetch("banner.jpg"); if(!r.ok) throw 0; const b=await r.blob();
    bannerData=await new Promise(ok=>{ const fr=new FileReader(); fr.onload=()=>ok(fr.result); fr.onerror=()=>ok(""); fr.readAsDataURL(b); });
  }catch(e){ bannerData=""; }
  return bannerData;
}
const LARANJA=[255,116,21], PRETO=[17,17,17];
async function cabecalhoPDF(doc, titulo, sub){
  const w=doc.internal.pageSize.getWidth(), ban=await carregarBanner();
  doc.setFillColor(...LARANJA); doc.rect(0,0,w,24,"F"); doc.setFillColor(...PRETO); doc.rect(0,24,w,1.4,"F");
  if(ban){ try{ doc.addImage(ban,"JPEG",w-12-17.6,1.5,17.6,22); }catch(e){} }
  doc.setTextColor(...PRETO); doc.setFont("helvetica","bold"); doc.setFontSize(15); doc.text(state.config.nome||"Convivência de Jovens 2027",12,11);
  doc.setFont("helvetica","normal"); doc.setFontSize(10);
  const per=C.periodo(state.config); doc.text(titulo+(per?"  –  "+per:"")+(state.config.local?"  –  "+state.config.local:""),12,18);
  doc.setTextColor(90,90,90); doc.setFontSize(9); doc.text(sub+"   |   Gerado em "+carimbo(),12,31);
}
function rodapePDF(doc){
  const n=doc.getNumberOfPages(), w=doc.internal.pageSize.getWidth(), h=doc.internal.pageSize.getHeight();
  for(let p=1;p<=n;p++){ doc.setPage(p); doc.setFontSize(8); doc.setTextColor(120,120,120); doc.text("Página "+p+" de "+n,w-12,h-6,{align:"right"}); }
}
async function exportarPDF(){
  const { jsPDF }=window.jspdf, doc=new jsPDF({orientation:"landscape",unit:"mm",format:"a4"}), lista=filtradas();
  let tot=0,rec=0; lista.forEach(i=>{ const c=C.calc(i); tot+=c.total; rec+=c.pago; });
  await cabecalhoPDF(doc,"Lista de inscrições",nomeFiltro()+(state.busca?" – busca: “"+state.busca+"”":"")+" – "+lista.length+" inscrito(s)");
  doc.autoTable({ startY:35, margin:{left:12,right:12},
    head:[["Nº","Nome","Nasc.","Idade","CPF","WhatsApp","Parcelas","Valor","Recebido","Status"]],
    body:lista.map((i,n)=>{ const c=C.calc(i); return [n+1,i.nome,fmtData(i.nascimento),C.idade(i.nascimento,state.config.data)??"",i.cpf||"—",i.telefone||"—",
      (i.parcelas||[]).map((p,k)=>C.rotuloPill(i,k)+" "+(p.pago?"pg":situacaoParcela(p)==="Vencida"?"venc":"ab")).join("  "),brl(c.total),brl(c.pago),c.status==="pago"?"Pago":"Em aberto"]; }),
    foot:[["","Total","","","","","",brl(tot),brl(rec),""]],
    styles:{fontSize:8.5,cellPadding:1.8}, headStyles:{fillColor:[255,234,219],textColor:[17,17,17],fontStyle:"bold"},
    footStyles:{fillColor:[255,234,219],textColor:[17,17,17],fontStyle:"bold"}, alternateRowStyles:{fillColor:[252,250,248]},
    columnStyles:{0:{cellWidth:9},7:{halign:"right"},8:{halign:"right"}},
    didParseCell:d=>{ if(d.section==="body"&&d.column.index===9){ d.cell.styles.textColor=d.cell.raw==="Pago"?[28,122,75]:[180,55,43]; d.cell.styles.fontStyle="bold"; } }
  });
  doc.setFontSize(8); doc.setTextColor(110,110,110); doc.text("Parcelas: pg = paga   venc = vencida   ab = em aberto",12,doc.lastAutoTable.finalY+6);
  rodapePDF(doc);
  baixar("lista-"+slug()+"-"+hojeISO()+".pdf", doc.output("blob"));
}
async function exportarCobranca(){
  const { jsPDF }=window.jspdf, doc=new jsPDF({unit:"mm",format:"a4"}), hoje=hojeISO();
  const pend=[]; ordenadas().forEach(i=>(i.parcelas||[]).forEach((p,k)=>{ if(!p.pago) pend.push({i,p,k}); }));
  pend.sort((a,b)=>(a.p.vencimento||"9999").localeCompare(b.p.vencimento||"9999")||a.i.nome.localeCompare(b.i.nome,"pt-BR"));
  if(!pend.length) return toast("Nenhuma parcela pendente. Tudo pago!");
  const total=pend.reduce((s,x)=>s+(+x.p.valor||0),0);
  await cabecalhoPDF(doc,"Cobrança",pend.length+" parcela(s) pendente(s) – "+brl(total));
  doc.autoTable({ startY:35, margin:{left:12,right:12},
    head:[["Vencimento","Nome","WhatsApp","Parcela","Valor","Situação"]],
    body:pend.map(x=>[x.p.vencimento?fmtData(x.p.vencimento):"Sem data",x.i.nome,x.i.telefone||"—",C.nomeParcela(x.i,x.k),brl(x.p.valor),situacaoParcela(x.p)]),
    foot:[["","Total pendente","","",brl(total),""]],
    styles:{fontSize:9,cellPadding:2}, headStyles:{fillColor:[255,234,219],textColor:[17,17,17],fontStyle:"bold"},
    footStyles:{fillColor:[255,234,219],textColor:[17,17,17],fontStyle:"bold"}, columnStyles:{4:{halign:"right"}},
    didParseCell:d=>{ if(d.section==="body"&&d.column.index===5&&d.cell.raw==="Vencida"){ d.cell.styles.textColor=[180,55,43]; d.cell.styles.fontStyle="bold"; } }
  });
  rodapePDF(doc);
  baixar("cobranca-"+slug()+"-"+hoje+".pdf", doc.output("blob"));
}

/* ---------- início ---------- */
const veioDeLink = /type=(invite|recovery)/.test(location.hash);
function pedirSenha(){ if(!$("#dlgSenha").open) $("#dlgSenha").showModal(); }
$("#formSenha").addEventListener("submit", async e=>{
  e.preventDefault();
  const a=$("#nSenha").value, b=$("#nSenha2").value;
  if(a.length<6){ $("#eSenha").textContent="Use pelo menos 6 caracteres."; return; }
  if(a!==b){ $("#eSenha").textContent="As duas senhas não são iguais."; return; }
  const { error } = await sb.auth.updateUser({ password:a });
  if(error){ $("#eSenha").textContent="Não foi possível salvar a senha. Peça um novo link."; return; }
  $("#nSenha").value=$("#nSenha2").value=""; $("#dlgSenha").close();
  history.replaceState(null,"",location.pathname); toast("Senha criada. Da próxima vez, entre com e-mail e senha.");
});
if(sb){
  sb.auth.onAuthStateChange((ev)=>{
    if(ev==="PASSWORD_RECOVERY") pedirSenha();
    if(ev==="SIGNED_IN" && veioDeLink) { pedirSenha(); verificarSessao(); }
  });
}
verificarSessao().then(async ()=>{
  if(veioDeLink && sb){ const { data:{ session } } = await sb.auth.getSession(); if(session) pedirSenha(); }
});
})();
