(function(){
"use strict";
/* Tudo que depende dos dados vive em renderPainel(D): a página chama de novo
   quando baixa um arquivo mais novo que o cache, sem recarregar. Os botões
   fixos são ligados uma vez e chamam sempre a renderização corrente (S). */

var nf0=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:0});
var nf1=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
var nf2=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
var nf3=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:3,maximumFractionDigits:3});
function pct(v){ if(!isFinite(v)) v=0; return (v>0?'+':'')+nf1.format(v)+'%'; }
function sgn(v){ return v>0.05?'up':(v<-0.05?'dn':'fl'); }
function esc(s){ return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
function brl(v){ return 'R$ '+nf0.format(Math.round(v)); }
function brlCurto(v){
  if(v>=1e6) return 'R$ '+nf2.format(v/1e6)+' mi';
  if(v>=1e3) return 'R$ '+nf0.format(v/1e3)+' mil';
  return brl(v);
}
function mais(v){ return (v>=0?'+':'−'); }
function byId(id){ return document.getElementById(id); }
function SVG(t,a){ var e=document.createElementNS('http://www.w3.org/2000/svg',t);
  for(var k in a) e.setAttribute(k,a[k]); return e; }

var COMB = ['GC','DS','DC','GA','ET','GNV','ARL'];
var MERC = ['LOJA','AUTO','LAV','ARLAV'];
var FTREE = {cod:'FTOT', filhos:[
  {cod:'FCOMB', filhos:[
    {cod:'FOTTO',   filhos:[{cod:'GC'},{cod:'GA'},{cod:'GNV'},{cod:'ET'}]},
    {cod:'FDIESEL', filhos:[{cod:'DS'},{cod:'DC'},{cod:'ARL'}]}
  ]},
  {cod:'FMERC', filhos:[{cod:'LOJA'},{cod:'AUTO'},{cod:'LAV'},{cod:'ARLAV'}]}
]};
var CODES={FOTTO:'OTTO',FDIESEL:'DIESEL'};

/* ---------- rótulos de período, a partir de meta.*_ref ---------- */
var MES_ABR=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
var MES_NOME=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
function partesRef(ref){
  var m=/^(\d{4})-(\d{2})/.exec(ref||''); if(m) return {a:+m[1], m:+m[2]-1};
  /* "Setembro 2026" / "set/26" */
  var s=String(ref||'').toLowerCase(), i=-1, k;
  for(k=0;k<12;k++){ if(s.indexOf(MES_ABR[k])===0){ i=k; break; } }
  var y=/(\d{4})|\/(\d{2})/.exec(s);
  return i<0?null:{a:y?(y[1]?+y[1]:2000+ +y[2]):NaN, m:i};
}
function rotulos(meta){
  var cur=partesRef(meta.mes_ref)||partesRef(meta.mes_rotulo);
  var ant=partesRef(meta.ant_ref)||partesRef(meta.ant_rotulo);
  var ano=partesRef(meta.ano_ref)||partesRef(meta.ano_rotulo);
  function curto(p,fb){ return p?MES_ABR[p.m]+'/'+String(p.a).slice(-2):(fb||'—'); }
  function longo(p,fb){ if(!p) return fb||'—'; var c=curto(p); return c.charAt(0).toUpperCase()+MES_ABR[p.m].slice(1)+'/'+p.a; }
  function nome(p){ return p?MES_NOME[p.m]:'o mês'; }
  return {
    cur:curto(cur), ant:curto(ant,meta.ant_rotulo), ano:curto(ano,meta.ano_rotulo),
    antMes:ant?MES_ABR[ant.m]:curto(ant,meta.ant_rotulo).split('/')[0],
    curL:longo(cur), antL:longo(ant), anoL:longo(ano),
    curN:nome(cur), antN:nome(ant), anoN:nome(ano)+(ano?' de '+ano.a:''),
    curAno:cur?cur.a:''
  };
}

/* ---------- estado da interface (sobrevive à re-renderização) ---------- */
var UI={ fatAberto:{FTOT:true,FCOMB:false,FOTTO:false,FDIESEL:false,FMERC:false,FGRUPO:false}, fatBase:'ano', modoDia:false, ordem:'vol', kAberto:{0:false,1:false,2:false,3:false,4:false} };
var SIGLA={'3':'Un3','4':'Un4','5':'Un5','6':'Un6','7':'Un7'}; /* unidades pelo código do Argo (19/12/2026; eram SF, PS, AS, F6) */
function nomeUn(u){ return SIGLA[u.cod]||u.nome||('Unidade '+u.cod); }
var S={}; /* funções da renderização corrente */

/* ---------- tooltip ---------- */
var tip=byId('tip');
function showTip(e,html){ tip.innerHTML=html; tip.hidden=false; moveTip(e); }
function moveTip(e){
  /* sob zoom CSS (telas largas) o mouse vem em px da tela e left/top do
     tooltip ficam em px da página: k converte um no outro */
  tip.style.left='100px'; var k=tip.getBoundingClientRect().left/100||1;
  var r=tip.getBoundingClientRect(), x=e.clientX+14, y=e.clientY+14;
  if(x+r.width>innerWidth-8) x=e.clientX-r.width-14;
  if(y+r.height>innerHeight-8) y=e.clientY-r.height-14;
  tip.style.left=Math.max(8,x)/k+'px'; tip.style.top=Math.max(8,y)/k+'px';
}
function hideTip(){ tip.hidden=true; }
function bind(el,html){
  el.addEventListener('mouseenter',function(e){showTip(e,html);});
  el.addEventListener('mousemove',moveTip);
  el.addEventListener('mouseleave',hideTip);
}
function ttRows(title,rows){
  return '<div class="tt">'+esc(title)+'</div>'+rows.map(function(r){
    return '<div class="tr"><span>'+esc(r[0])+'</span><b>'+r[1]+'</b></div>';}).join('');
}
function niceMax(v){
  if(!(v>0)) return 1;
  var p=Math.pow(10,Math.floor(Math.log10(v))), n=v/p;
  var s=n<=1?1:n<=1.2?1.2:n<=1.5?1.5:n<=2?2:n<=2.5?2.5:n<=3?3:n<=4?4:n<=5?5:n<=6?6:n<=8?8:10;
  return s*p;
}

/* ---------- modo Grupo (botão Postos / Grupo) ----------
   Soma Transportadora e Holding (histórico cifrado, bloco `empresas`) ao faturamento dos
   postos do mês exibido — só quando as empresas têm esse mês lançado; os três períodos
   (atual, mês anterior, ano passado) recebem o mesmo acréscimo, para comparar igual com igual.
   Entra como a linha "Outras empresas do grupo" na árvore do faturamento (sem quantidade),
   no cartão e no painel de faturamento. Volumes, margens e metas seguem sendo dos postos. */
var EMPRESA_INFO={ holding:{sig:'SE', nome:'Siss Empreendimentos', papel:'holding'}, transportadora:{sig:'ST', nome:'Sapatão Transportes', papel:'transportadora'} };
function infoEmpresa(e,x){ var i=EMPRESA_INFO[e]||{}; return {key:e, sig:i.sig||e.slice(0,2).toUpperCase(), nome:i.nome||(x&&x.nome)||e, papel:i.papel||''}; }
function grupoDoMes(D){
  if(!window.AA_GRUPO) return null;
  var H=window.DADOS_HIST, EMP=H&&H.empresas; if(!EMP||!D||!D.meta) return null;
  var m=D.meta, G={A:0,B:0,C:0,nomes:[],semMes:[],emp:[],incompletos:[]};
  Object.keys(EMP).forEach(function(e){ var x=EMP[e]; if(!x||!x.meses) return;
    var inf=infoEmpresa(e,x), rot=inf.nome+' ('+inf.sig+')';
    var a=x.meses[m.mes_ref]; if(!a||a.lacuna){ G.semMes.push(rot); return; }
    if(a.incompleto) G.incompletos.push(inf.sig+' dias '+a.diasDe+' a '+a.diasAte); /* faltam dias: entra o lançado, sem projeção */
    /* mês ainda parcial na empresa (rotina diária): projeta pelo ritmo, como o recA dos postos */
    var mB=x.meses[m.ant_ref], mC=x.meses[m.ano_ref];
    var A=(a.parcial&&!a.incompleto&&a.dia>0)?(a.fat||0)/a.dia*m.dias_mes:(a.fat||0), B=(mB&&!mB.lacuna)?mB.fat||0:0, C=(mC&&!mC.lacuna)?mC.fat||0:0;
    G.nomes.push(rot); G.emp.push({key:e,sig:inf.sig,nome:inf.nome,papel:inf.papel,A:A,B:B,C:C}); G.A+=A; G.B+=B; G.C+=C; });
  G.emp.sort(function(a,b){ return a.sig<b.sig?-1:1; }); /* SE antes de ST */
  return G;
}
function aplicaGrupo(D,G){
  var F=D.fat, T=F.FTOT, semAno=!(T.recC>0);
  var pc=function(a,b){ return b>0?(a/b-1)*100:null; };
  D.meta.grupo={nomes:G.nomes, postos:{recA:T.recA,recB:T.recB,recC:T.recC}};
  var g=F.FGRUPO={nome:'Outras empresas do grupo', un:'R$', recA:G.A, recB:G.B, recC:semAno?null:G.C, qtdA:null,qtdB:null,qtdC:null, qAnt:null,qAno:null, qNota:G.nomes.join(' + '), empresas:G.emp.map(function(e){return 'FG_'+e.key;})};
  T.recA+=G.A; T.recB+=G.B; if(!semAno) T.recC+=G.C;
  T.dAnt=T.recA-T.recB; T.dAno=semAno?null:T.recA-T.recC; T.vAnt=pc(T.recA,T.recB); T.vAno=semAno?null:pc(T.recA,T.recC);
  var fecha=function(f){ f.dAnt=f.recA-f.recB; f.dAno=semAno?null:f.recA-f.recC; f.vAnt=pc(f.recA,f.recB); f.vAno=semAno?null:pc(f.recA,f.recC); };
  fecha(g);
  G.emp.forEach(function(e){ var f=F['FG_'+e.key]={nome:e.nome+' · '+e.papel, sig:e.sig, un:'R$', recA:e.A, recB:e.B, recC:semAno?null:e.C, qtdA:null,qtdB:null,qtdC:null, qAnt:null,qAno:null}; fecha(f); });
  Object.keys(F).forEach(function(k){ var f=F[k]; if(k==='FTOT'||!f||!isFinite(f.recA)) return;
    f.part=T.recA>0?f.recA/T.recA*100:0; f.cAnt=T.dAnt?f.dAnt/T.dAnt*100:0;
    f.cAno=(T.dAno===null||f.dAno==null||!T.dAno)?null:f.dAno/T.dAno*100; });
}
window.renderPainel=function(D){
hideTip();
var GI=grupoDoMes(D);
if(GI&&GI.nomes.length){ D=JSON.parse(JSON.stringify(D)); aplicaGrupo(D,GI); }
(function(){ var n=byId('grupoNota'); if(!n) return;
  if(!GI){ n.hidden=true; return; }
  var mes=(D.meta.mes_rotulo||'').toLowerCase();
  if(GI.nomes.length){
    n.innerHTML='<b>Grupo</b> '+esc(GI.nomes.join(' + '))+(GI.nomes.length>1?' somadas':' somada')+' em '+esc(mes)+(GI.incompletos.length?' <small>· parcial: '+esc(GI.incompletos.join(', '))+'</small>':'')+(GI.semMes.length?' <small>· sem lançamento: '+esc(GI.semMes.join(' + '))+'</small>':(GI.incompletos.length?'':' <small>· linha "Outras empresas do grupo"</small>'));
    n.title='Faturamento das outras empresas somado ao dos postos no mês exibido e nos dois períodos de comparação. Volumes, margens e metas seguem sendo só dos postos.';
  } else {
    n.innerHTML='<b>Grupo</b> '+esc(GI.semMes.join(' + '))+' sem lançamento em '+esc(mes)+' <small>· este mês mostra só os postos</small>';
    n.title='As outras empresas ainda não têm este mês no histórico. O Ano a ano soma o grupo nos meses lançados.';
  }
  n.hidden=false; })();
var LIN = D.linhas, GRP = D.grupos, F = D.fat, R = rotulos(D.meta||{});
var byCod = {}; LIN.concat(GRP).forEach(function(l){ byCod[l.cod]=l; l.metaOk = l.meta > 1000; });
var VS_ANT='vs '+R.ant, VS_ANO='vs '+R.ano;

/* rótulos fixos da página */
Array.prototype.forEach.call(document.querySelectorAll('[data-r]'), function(el){ var v=R[el.getAttribute('data-r')]; if(v!=null) el.textContent=v; });
byId('fAno').textContent='Δ '+VS_ANO; byId('fMes').textContent='Δ '+VS_ANT;
byId('fatEyebrow').textContent='Faturamento total · projeção '+R.curN+'/'+R.curAno+(F.FGRUPO?' · grupo':'');
byId('railNota').textContent='Traço = onde a meta deveria estar no '+D.meta.dias_dec+'º dia ('+Math.round(D.meta.dias_dec/D.meta.dias_mes*100)+'% do mês).';
byId('railNota').title='A barra mostra o acumulado do mês; o percentual compara o acumulado com a meta proporcional ao dia.';
byId('volNota').textContent='Projeção do mês contra '+R.antL+' e '+R.anoL+' fechados.';
byId('volNota').title='Projeção linear: acumulado ÷ '+D.meta.dias_dec+' × '+D.meta.dias_mes+'.';
byId('lgNota').textContent = D.meta.dias_ant!==D.meta.dias_mes
  ? '— ritmo/dia corrige '+D.meta.dias_ant+' × '+D.meta.dias_mes+' dias'
  : '';
byId('deltaNota').textContent='Margem bruta projetada de '+R.curN+' menos a de '+R.antN+', linha a linha.';
byId('deltaNota').title='É o efeito líquido de volume e preço juntos.';
byId('quadNota').textContent='Horizontal: volume no ritmo diário vs '+R.antN+'. Vertical: margem unitária. Inferior direito = cresce vendendo mais barato.';

/* ---------- KPIs ---------- */
var totComb=byCod.TOTCOMB, totMerc=byCod.TOTMERC;
var margTotProj = totComb.mrsProj + totMerc.mrsProj;
var margTotAnt  = totComb.mrsAnt  + totMerc.mrsAnt;
var margTotAno  = totComb.mrsAno  + totMerc.mrsAno;

function dl(lbl,v){ return '<span class="dl '+sgn(v)+'"><em>'+lbl+'</em>'+pct(v)+'</span>'; }
var FT=D.fat&&D.fat.FTOT, FC=D.fat&&D.fat.FCOMB, FM=D.fat&&D.fat.FMERC;
var kpis=[
 {lbl:'Faturamento total · projeção'+(F.FGRUPO?' · grupo':''), big:'R$ '+nf0.format(FT.recA), unit:'',
  sub:'combustíveis '+brlCurto(FC.recA)+' + mercadorias '+brlCurto(FM.recA)+(F.FGRUPO?(F.FGRUPO.empresas||[]).map(function(c){ return ' + '+F[c].sig+' '+brlCurto(F[c].recA); }).join(''):''),
  d:[[VS_ANT,FT.vAnt],[VS_ANO,FT.vAno]]},
 {lbl:'Volume combustíveis · projeção', big:nf0.format(totComb.proj), unit:'L',
  sub:nf0.format(totComb.acum)+' L acumulados · meta '+nf0.format(totComb.meta)+' L',
  d:[[VS_ANT,totComb.difAnt],[VS_ANO,totComb.difAno]]},
 {lbl:'Mercadorias · projeção', big:'R$ '+nf0.format(totMerc.proj), unit:'',
  sub:'R$ '+nf0.format(totMerc.acum)+' acumulados · meta R$ '+nf0.format(totMerc.meta),
  d:[[VS_ANT,totMerc.difAnt],[VS_ANO,totMerc.difAno]]},
 {lbl:'Margem bruta total · projeção', big:'R$ '+nf0.format(margTotProj), unit:'',
  sub:'combustíveis '+brlCurto(totComb.mrsProj)+' + mercadorias '+brlCurto(totMerc.mrsProj),
  d:[[VS_ANT,(margTotProj/margTotAnt-1)*100],[VS_ANO,(margTotProj/margTotAno-1)*100]]},
 {lbl:'Margem média combustíveis', big:nf3.format(totComb.muA), unit:'R$/L',
  sub:R.ant+' '+nf3.format(totComb.muB)+' · '+R.ano+' '+nf3.format(totComb.muC)+' R$/L',
  d:[[VS_ANT,(totComb.muA/totComb.muB-1)*100],[VS_ANO,(totComb.muA/totComb.muC-1)*100]]}
];
/* abertura por unidade (toque no cartão): mesma conta em cada unidade de D.escopos */
var UNIS=(D.escopos||[]).filter(function(e){ return e.cod!=='REDE'; }).map(function(e){
  var b={}; e.linhas.concat(e.grupos).forEach(function(l){ b[l.cod]=l; });
  return {sig:SIGLA[e.cod]||e.cod, semAno:!!e.semBaseAno, c:b.TOTCOMB, m:b.TOTMERC, f:e.fat&&e.fat.FTOT};
}).filter(function(u){ return u.c&&u.m&&u.f; }).sort(function(a,b){ return a.sig<b.sig?-1:1; });
function var_(a,b){ return (isFinite(a)&&isFinite(b)&&b)?(a/b-1)*100:NaN; }
function pMeta(v,m){ return m>0?nf0.format(v/m*100)+'% meta':''; }
var KUN=[
 function(u){ return {v:brlCurto(u.f.recA), s:nf0.format(u.f.recA/FT.recA*100)+'% rede', a:u.f.vAnt, y:u.f.vAno}; },
 function(u){ return {v:nf0.format(u.c.proj/1e3)+'<small>mil L</small>', s:pMeta(u.c.proj,u.c.meta), a:u.c.difAnt, y:u.c.difAno}; },
 function(u){ return {v:brlCurto(u.m.proj), s:pMeta(u.m.proj,u.m.meta), a:u.m.difAnt, y:u.m.difAno}; },
 function(u){ var p=u.c.mrsProj+u.m.mrsProj; return {v:brlCurto(p), s:nf0.format(p/margTotProj*100)+'% rede', a:var_(p,u.c.mrsAnt+u.m.mrsAnt), y:var_(p,u.c.mrsAno+u.m.mrsAno)}; },
 function(u){ return {v:nf3.format(u.c.muA)+'<small>R$/L</small>', s:UI.fatBase==='ano'?(u.semAno?'':R.ano+' '+nf3.format(u.c.muC)):R.ant+' '+nf3.format(u.c.muB), a:var_(u.c.muA,u.c.muB), y:var_(u.c.muA,u.c.muC)}; }
];
/* uma linha por unidade, no padrão do Market Share; a variação segue os botões "Δ vs ano / Δ vs mês" */
function porUn(i){
  var ano=UI.fatBase==='ano';
  return '<div class="kun"><div class="kcab">Por unidade · '+(ano?VS_ANO:VS_ANT)+'</div>'+UNIS.map(function(u){
    var x=KUN[i](u), d=ano?x.y:x.a;
    var pill=(ano&&u.semAno)?'<span class="dl fl" title="Unidade sem '+R.ano+' para comparar">nova</span>':isFinite(d)?'<span class="dl '+sgn(d)+'">'+pct(d)+'</span>':'<span></span>';
    return '<div class="ku"><b>'+esc(u.sig)+'</b><span class="kv">'+x.v+'</span><span class="ks">'+x.s+'</span>'+pill+'</div>';
  }).join('')+(i===0&&F.FGRUPO?(F.FGRUPO.empresas||[]).map(function(c){ var f=F[c], d=ano?f.vAno:f.vAnt;
    return '<div class="ku"><b title="'+esc(f.nome)+'">'+esc(f.sig)+'</b><span class="kv">'+brlCurto(f.recA)+'</span><span class="ks">'+nf0.format(f.recA/FT.recA*100)+'% rede</span>'+((d!=null&&isFinite(d))?'<span class="dl '+sgn(d)+'">'+pct(d)+'</span>':'<span></span>')+'</div>'; }).join(''):'')+'</div>';
}
function drawKpis(){
  byId('kpis').innerHTML = kpis.map(function(k,i){
    var tem=UNIS.length>0, ab=tem&&!!UI.kAberto[i];
    return '<div class="kpi'+(tem?' abre':'')+'"'+(tem?' data-i="'+i+'" role="button" tabindex="0" aria-expanded="'+ab+'"':'')+'><div class="lbl">'+k.lbl+'</div><div class="big">'+k.big+
      (k.unit?'<small>'+k.unit+'</small>':'')+'</div><div class="sub">'+k.sub+'</div><div class="deltas">'+
      k.d.map(function(x){return dl(x[0],x[1]);}).join('')+'</div>'+
      (tem?'<div class="kver">'+(ab?'Fechar':'Ver por unidade')+'</div>'+(ab?porUn(i):''):'')+'</div>';
  }).join('');
}
S.drawKpis=drawKpis; drawKpis();

/* ---------- meta rail ---------- */
var FRAC = D.meta.dias_dec / D.meta.dias_mes;
var railItems=[
 {cod:'TOTCOMB', nome:'Total combustíveis', un:'L'},
 {cod:'TOTMERC', nome:'Total mercadorias', un:'R$'},
 {cod:'LOJA',    nome:'Loja de conveniência', un:'R$'},
 {cod:'AUTO',    nome:'Produtos automotivos', un:'R$'}
];
byId('rail').innerHTML = railItems.map(function(it){
  var l=byCod[it.cod], prog=l.meta>0?l.acum/l.meta:0, cls=l.pctMeta>=0?'good':'bad';
  var w=Math.min(prog,1)*100;
  return '<div class="railcell"><div class="railtop"><span class="railname">'+it.nome+
   '</span><span class="railpct num" style="color:var(--'+cls+')">'+(l.metaOk?pct(l.pctMeta):'—')+'</span></div>'+
   '<div class="railval num">'+(it.un==='R$'?'R$ ':'')+nf0.format(l.acum)+(it.un==='L'?' L':'')+
   ' de '+(it.un==='R$'?'R$ ':'')+nf0.format(l.meta)+'</div>'+
   '<div class="track"><div class="fill" style="width:'+w.toFixed(1)+'%;background:var(--'+cls+')"></div>'+
   '<div class="tick" style="left:'+(FRAC*100).toFixed(1)+'%"></div></div></div>';
}).join('');

/* ---------- faturamento ---------- */
function fD(f){ return UI.fatBase==='ano'? f.dAno : f.dAnt; }
function fC(f){ return UI.fatBase==='ano'? f.cAno : f.cAnt; }
function fQ(f){ return UI.fatBase==='ano'? f.qAno : f.qAnt; }

(function heroFat(){
  var t=F.FTOT;
  byId('fatBig').innerHTML = brlCurto(t.recA)+'<small> · '+brl(t.recA)+'</small>';
  byId('fatSub').textContent = 'Combustíveis + mercadorias e serviços';
  byId('fatSub').title = 'Combustíveis a preço médio de venda de '+R.curN+' aplicado ao volume projetado, somados a mercadorias e serviços.';
  var boxes=[
    {k:VS_ANT, v:pct(t.vAnt), b:brlCurto(t.recB), c:t.vAnt>=0},
    {k:VS_ANO, v:pct(t.vAno), b:brlCurto(t.recC), c:t.vAno>=0},
    {k:'Combustíveis', v:nf1.format(F.FCOMB.part)+'%', b:brlCurto(F.FCOMB.recA), c:null},
    {k:'Mercadorias', v:nf1.format(F.FMERC.part)+'%', b:brlCurto(F.FMERC.recA), c:null}
  ];
  if(F.FGRUPO) (F.FGRUPO.empresas||[]).forEach(function(c){ var f=F[c]; boxes.push({k:f.sig+' · '+f.nome.split(' · ')[1], v:nf1.format(f.part)+'%', b:brlCurto(f.recA), c:null}); });
  byId('fatBoxes').innerHTML = boxes.map(function(x){
    var col = x.c===null?'var(--ink)':(x.c?'var(--good)':'var(--bad)');
    return '<div class="fbox"><div class="k">'+x.k+'</div><div class="v" style="color:'+col+'">'+x.v+'</div><div class="b">'+x.b+'</div></div>';
  }).join('');
})();

function flatFat(node, nivel, out, visivel){
  out.push({cod:node.cod, nivel:nivel, filhos:node.filhos, visivel:visivel});
  if(node.filhos) node.filhos.forEach(function(f){ flatFat(f, nivel+1, out, visivel && !!UI.fatAberto[node.cod]); });
}
function drawFat(){
  var el=byId('fatTree'), rows=[];
  flatFat(F.FGRUPO?{cod:'FTOT',filhos:FTREE.filhos.concat([{cod:'FGRUPO',filhos:(F.FGRUPO.empresas||[]).map(function(c){return {cod:c};})}])}:FTREE,1,rows,true);
  var vis=rows.filter(function(r){ return r.visivel; });
  var maxD=Math.max.apply(null, rows.filter(function(r){return r.nivel>1;}).map(function(r){ return Math.abs(fD(F[r.cod])); }))||1;
  el.innerHTML = vis.map(function(r){
    var f=F[r.cod], temF=!!(r.filhos&&r.filhos.length);
    var cls='f'+r.nivel+(temF?' pai':'');
    var d=fD(f), c=fC(f), pos=d>=0;
    var qAlt=fQ(f);
    var qt;
    if(f.qtdA==null){ qt='<span style="color:var(--ink3)">&mdash;</span>'; }
    else {
      qt = nf0.format(Math.round(f.qtdA))+'<small>'+f.un+'</small>';
      if(qAlt!=null){
        qt += '<span class="qd" style="color:'+(qAlt>=0?'var(--good)':'var(--bad)')+'">'+pct(qAlt)+
              '<em>'+(f.qNota?f.qNota:(UI.fatBase==='ano'?VS_ANO:VS_ANT))+'</em></span>';
      }
    }
    var delta = r.nivel===1
      ? '<b style="color:'+(pos?'var(--good)':'var(--bad)')+'">'+mais(d)+brl(Math.abs(d))+'</b><div class="c"><span>crescimento total</span></div>'
      : '<b style="color:'+(pos?'var(--good)':'var(--bad)')+'">'+mais(d)+brl(Math.abs(d))+'</b>'+
        '<div class="c"><span class="growbar"><i style="width:'+(Math.abs(d)/maxD*100).toFixed(1)+'%;background:'+(pos?'var(--p2)':'var(--bad)')+'"></i></span><span>'+nf0.format(c)+'%</span></div>';
    var chip = (r.nivel>=3) ? '<span class="code">'+(f.sig||CODES[r.cod]||r.cod)+'</span>' : '';
    return '<div class="frow '+cls+'" data-f="'+r.cod+'">'+
      '<span class="tname">'+
        (temF?'<button class="tw" data-ft="'+r.cod+'" aria-expanded="'+(!!UI.fatAberto[r.cod])+'" aria-label="Abrir '+esc(f.nome)+'">'+(UI.fatAberto[r.cod]?'−':'+')+'</button>'
             :'<span class="tw leaf"></span>')+
        chip+'<span class="lbl">'+esc(f.nome)+'</span></span>'+
      '<span class="n old">'+nf0.format(Math.round(f.recC))+'</span>'+
      '<span class="n old">'+nf0.format(Math.round(f.recB))+'</span>'+
      '<span class="n cur">'+brl(f.recA)+'</span>'+
      '<span class="n"><span style="font-size:11px">'+nf1.format(f.part)+'%</span>'+
        '<span class="partbar"><i style="width:'+Math.min(100,f.part).toFixed(1)+'%"></i></span></span>'+
      '<span class="n" style="font-weight:600;color:'+(f.vAnt>=0?'var(--good)':'var(--bad)')+'">'+pct(f.vAnt)+'</span>'+
      '<span class="n" style="font-weight:600;color:'+(f.vAno>=0?'var(--good)':'var(--bad)')+'">'+pct(f.vAno)+'</span>'+
      '<span class="dn2">'+delta+'</span>'+
      '<span class="qt">'+qt+'</span>'+
    '</div>';
  }).join('');
  Array.prototype.forEach.call(el.querySelectorAll('.frow'), function(row){
    var f=F[row.getAttribute('data-f')];
    var rs=[[R.anoL.toLowerCase(),brl(f.recC)],[R.antL.toLowerCase(),brl(f.recB)],[R.curL.toLowerCase()+' projeção',brl(f.recA)],
            ['Δ ano',mais(f.dAno)+brl(Math.abs(f.dAno))],
            ['Δ mês',mais(f.dAnt)+brl(Math.abs(f.dAnt))],
            ['participação',nf1.format(f.part)+'% do faturamento']];
    if(f.qtdA!=null){
      rs.push(['quantidade '+R.cur,nf0.format(Math.round(f.qtdA))+' '+f.un]);
      if(f.qtdC!=null) rs.push(['quantidade '+R.ano,nf0.format(Math.round(f.qtdC))+' '+f.un]);
    }
    bind(row, ttRows(f.nome, rs));
  });
  Array.prototype.forEach.call(el.querySelectorAll('.tw[data-ft]'), function(btn){
    btn.addEventListener('click', function(){
      var c=btn.getAttribute('data-ft'); UI.fatAberto[c]=!UI.fatAberto[c]; drawFat(); sincFat();
    });
  });
}
/* "Tudo aberto / Só totais" valem para a árvore do faturamento E para os cartões do topo (por unidade) */
function sincFat(){
  var ks=Object.keys(UI.fatAberto), ki=kpis.map(function(_,i){return i;});
  var cartTodos=ki.every(function(i){return !!UI.kAberto[i];}), cartNenhum=ki.every(function(i){return !UI.kAberto[i];});
  byId('fAll').setAttribute('aria-pressed', (ks.every(function(k){return UI.fatAberto[k];}) && cartTodos)?'true':'false');
  byId('fTop').setAttribute('aria-pressed', (ks.every(function(k){return k==='FTOT'?UI.fatAberto[k]:!UI.fatAberto[k];}) && cartNenhum)?'true':'false');
}
function setFatBase(b){
  UI.fatBase=b;
  byId('fAno').setAttribute('aria-pressed', b==='ano'?'true':'false');
  byId('fMes').setAttribute('aria-pressed', b==='ant'?'true':'false');
  byId('fhDelta').textContent = b==='ano'?'crescimento ano':'crescimento mês';
  drawFat(); if(S.drawKpis) S.drawKpis();
}
S.drawFat=drawFat; S.sincFat=sincFat; S.setFatBase=setFatBase;
setFatBase(UI.fatBase); sincFat();

/* ---------- grouped bar charts ---------- */
function drawVol(svgId, cods, unidade){
  var svg=byId(svgId); svg.textContent='';
  var modoDia=UI.modoDia;
  var items=cods.map(function(c){ return byCod[c]; }).sort(function(a,b){
    return (modoDia?b.rdAtual-a.rdAtual : b.proj-a.proj); });
  var LBL=138, PAD_R=64, BH=11, GAP=3, ROW=BH*3+GAP*2+20, TOP=26;
  var W=Math.max(560, Math.min(1360, (svg.parentNode.clientWidth||880)));
  var PW=W-LBL-PAD_R, H=TOP+items.length*ROW+8;
  svg.setAttribute('viewBox','0 0 '+W+' '+H);
  svg.setAttribute('width',W); svg.setAttribute('height',H);
  var vals=function(l){ return modoDia?[l.rdAno,l.rdAnt,l.rdAtual]:[l.ano,l.ant,l.proj]; };
  var max=niceMax(Math.max.apply(null,items.map(function(l){return Math.max.apply(null,vals(l));})));
  var x=function(v){ return LBL+v/max*PW; };
  for(var t=0;t<=4;t++){
    var v=max*t/4;
    svg.appendChild(SVG('line',{x1:x(v),x2:x(v),y1:TOP-8,y2:H-6,class:'grid'}));
    var tx=SVG('text',{x:x(v),y:TOP-13,class:'axis','text-anchor':t===0?'start':(t===4?'end':'middle')});
    tx.textContent = v>=1000? nf0.format(v/1000)+'k' : nf0.format(v);
    svg.appendChild(tx);
  }
  var ax=SVG('text',{x:LBL,y:11,class:'axis','text-anchor':'start'});
  ax.textContent = unidade + (modoDia?' por dia':' no mês');
  svg.appendChild(ax);
  var cols=['var(--p1)','var(--p2)','var(--p3)'];
  var per=[R.anoL,R.antL,R.curL+' proj.'];
  items.forEach(function(l,i){
    var y0=TOP+i*ROW+4;
    var nm=SVG('text',{x:LBL-12,y:y0+BH*1.5+GAP+2,class:'catlbl cat','text-anchor':'end'});
    nm.textContent=l.cod; svg.appendChild(nm);
    var nm2=SVG('text',{x:LBL-12,y:y0+BH*1.5+GAP+15,class:'vallbl cat','text-anchor':'end'});
    nm2.textContent=l.nome.length>21?l.nome.slice(0,20)+'…':l.nome; svg.appendChild(nm2);
    var vv=vals(l);
    vv.forEach(function(v,j){
      var w=Math.max(1,x(v)-LBL);
      var r=SVG('rect',{x:LBL,y:y0+j*(BH+GAP),width:w,height:BH,rx:4,fill:cols[j],class:'bar'});
      r.setAttribute('stroke','var(--surf)'); r.setAttribute('stroke-width','2');
      var dA=modoDia?l.vrdAnt:l.difAnt, dN=modoDia?l.vrdAno:l.difAno;
      bind(r, ttRows(l.cod+' · '+l.nome,[
        [per[j], nf0.format(v)+' '+(unidade==='litros'?'L':'R$')+(modoDia?'/dia':'')],
        [VS_ANT, pct(dA)], [VS_ANO, pct(dN)],
        ['margem', l.tipo==='comb'? nf3.format(l.muA)+' R$/L' : nf1.format(l.mpA)+'%']
      ]));
      svg.appendChild(r);
    });
    var d=modoDia?l.vrdAnt:l.difAnt;
    var lb=SVG('text',{x:Math.min(W-6,x(vv[2])+7),y:y0+BH*1.5+GAP+4,class:'vallbl','text-anchor':'start'});
    lb.setAttribute('fill', d>0.05?'var(--good)':(d<-0.05?'var(--bad)':'var(--ink3)'));
    lb.setAttribute('font-weight','600'); lb.textContent=pct(d);
    svg.appendChild(lb);
  });
}

/* ---------- margem dumbbell ---------- */
function drawMarg(){
  var svg=byId('cMarg'); svg.textContent='';
  var items=COMB.map(function(c){return byCod[c];}).sort(function(a,b){return b.muA-a.muA;});
  var LBL=138, PAD_R=76, ROW=34, TOP=30;
  var W=Math.max(560,Math.min(1360,(svg.parentNode.clientWidth||880)));
  var PW=W-LBL-PAD_R, H=TOP+items.length*ROW+10;
  svg.setAttribute('viewBox','0 0 '+W+' '+H); svg.setAttribute('width',W); svg.setAttribute('height',H);
  var max=niceMax(Math.max.apply(null,items.map(function(l){return Math.max(l.muA,l.muB,l.muC);})));
  var x=function(v){return LBL+v/max*PW;};
  for(var t=0;t<=4;t++){
    var v=max*t/4;
    svg.appendChild(SVG('line',{x1:x(v),x2:x(v),y1:TOP-10,y2:H-8,class:'grid'}));
    var tx=SVG('text',{x:x(v),y:TOP-15,class:'axis','text-anchor':t===0?'start':(t===4?'end':'middle')});
    tx.textContent=nf2.format(v); svg.appendChild(tx);
  }
  var ax=SVG('text',{x:LBL,y:11,class:'axis'}); ax.textContent='R$ de margem por litro'; svg.appendChild(ax);
  items.forEach(function(l,i){
    var cy=TOP+i*ROW+12;
    var nm=SVG('text',{x:LBL-12,y:cy+4,class:'catlbl cat','text-anchor':'end'}); nm.textContent=l.cod; svg.appendChild(nm);
    var lo=Math.min(l.muA,l.muB,l.muC), hi=Math.max(l.muA,l.muB,l.muC);
    svg.appendChild(SVG('line',{x1:x(lo),x2:x(hi),y1:cy,y2:cy,stroke:'var(--line2)','stroke-width':2,'stroke-linecap':'round'}));
    [[l.muC,'var(--p1)',R.anoL],[l.muB,'var(--p2)',R.antL],[l.muA,'var(--p3)',R.curL]].forEach(function(p,j){
      var c=SVG('circle',{cx:x(p[0]),cy:cy,r:j===2?6.5:5,fill:p[1],stroke:'var(--surf)','stroke-width':2});
      bind(c, ttRows(l.cod+' · '+l.nome,[
        [p[2], nf3.format(p[0])+' R$/L'],
        ['margem %', nf2.format(j===0?l.mpC:(j===1?l.mpB:l.mpA))+'%'],
        ['custo médio', j===0?'-':nf3.format(j===2?l.pmcA:l.pmcB)],
        ['Δ margem '+VS_ANT, pct(l.dMargPct)]
      ]));
      svg.appendChild(c);
    });
    var d=l.dMargPct;
    var lb=SVG('text',{x:Math.min(W-6,x(hi)+11),y:cy+4,class:'vallbl','text-anchor':'start','font-weight':600});
    lb.setAttribute('fill', d>0.05?'var(--good)':(d<-0.05?'var(--bad)':'var(--ink3)'));
    lb.textContent=pct(d); svg.appendChild(lb);
  });
}

/* ---------- delta margem ---------- */
function drawDelta(){
  var svg=byId('cDelta'); svg.textContent='';
  var items=COMB.concat(MERC).map(function(c){return byCod[c];}).sort(function(a,b){return b.dMrs-a.dMrs;});
  var LBL=138, PAD_R=20, BH=15, ROW=25, TOP=28;
  var W=Math.max(560,Math.min(1360,(svg.parentNode.clientWidth||880)));
  var PW=W-LBL-PAD_R, H=TOP+items.length*ROW+12;
  svg.setAttribute('viewBox','0 0 '+W+' '+H); svg.setAttribute('width',W); svg.setAttribute('height',H);
  var m=Math.max.apply(null,items.map(function(l){return Math.abs(l.dMrs);}));
  var max=niceMax(m), zero=LBL+PW*0.42;
  var negW=zero-LBL, posW=W-PAD_R-zero;
  var sc=Math.min(negW/max, posW/max);
  var x=function(v){return zero+v*sc;};
  svg.appendChild(SVG('line',{x1:zero,x2:zero,y1:TOP-10,y2:H-8,stroke:'var(--line2)','stroke-width':1.5}));
  var ax=SVG('text',{x:LBL,y:11,class:'axis'}); ax.textContent='R$ de margem bruta a mais (ou a menos) que '+R.antN; svg.appendChild(ax);
  items.forEach(function(l,i){
    var y0=TOP+i*ROW;
    var nm=SVG('text',{x:LBL-12,y:y0+BH-2,class:'catlbl cat','text-anchor':'end'}); nm.textContent=l.cod; svg.appendChild(nm);
    var v=l.dMrs, pos=v>=0, w=Math.max(1.5,Math.abs(v)*sc);
    var r=SVG('rect',{x:pos?zero:zero-w,y:y0,width:w,height:BH,rx:4,fill:pos?'var(--p2)':'var(--bad)',class:'bar'});
    bind(r, ttRows(l.cod+' · '+l.nome,[
      ['margem projetada','R$ '+nf0.format(l.mrsProj)],
      ['margem '+R.ant,'R$ '+nf0.format(l.mrsAnt)],
      ['diferença',mais(v)+'R$ '+nf0.format(Math.abs(v))],
      ['volume (ritmo)',pct(l.vrdAnt)],
      ['margem unitária',pct(l.dMargPct)]
    ]));
    svg.appendChild(r);
    var lb=SVG('text',{x:pos?zero+w+8:zero-w-8,y:y0+BH-3,class:'vallbl','text-anchor':pos?'start':'end','font-weight':600});
    lb.setAttribute('fill',pos?'var(--good)':'var(--bad)');
    lb.textContent=mais(v)+nf0.format(Math.abs(v)); svg.appendChild(lb);
  });
}

/* ---------- quadrante ---------- */
function drawQuad(){
  var svg=byId('cQuad'); svg.textContent='';
  var items=COMB.concat(['LOJA','AUTO','LAV']).map(function(c){return byCod[c];});
  var W=Math.max(560,Math.min(1360,(svg.parentNode.clientWidth||880))), H=400;
  var M={t:26,r:22,b:44,l:62};
  svg.setAttribute('viewBox','0 0 '+W+' '+H); svg.setAttribute('width',W); svg.setAttribute('height',H);
  var xs=items.map(function(l){return l.vrdAnt;}), ys=items.map(function(l){return l.dMargPct;});
  var xmin=Math.min(0,Math.min.apply(null,xs))-4, xmax=Math.max(0,Math.max.apply(null,xs))+6;
  var ymin=Math.min(0,Math.min.apply(null,ys))-5, ymax=Math.max(0,Math.max.apply(null,ys))+7;
  var PX=function(v){return M.l+(v-xmin)/(xmax-xmin)*(W-M.l-M.r);};
  var PY=function(v){return H-M.b-(v-ymin)/(ymax-ymin)*(H-M.t-M.b);};
  var z0x=PX(0), z0y=PY(0);
  svg.appendChild(SVG('rect',{x:z0x,y:PY(ymax),width:W-M.r-z0x,height:z0y-PY(ymax),fill:'var(--good)','fill-opacity':.06}));
  svg.appendChild(SVG('rect',{x:z0x,y:z0y,width:W-M.r-z0x,height:PY(ymin)-z0y,fill:'var(--bad)','fill-opacity':.06}));
  var i,v;
  for(i=0;i<=4;i++){ v=xmin+(xmax-xmin)*i/4;
    svg.appendChild(SVG('line',{x1:PX(v),x2:PX(v),y1:M.t,y2:H-M.b,class:'grid'}));
    var tx=SVG('text',{x:PX(v),y:H-M.b+16,class:'axis','text-anchor':'middle'}); tx.textContent=pct(v); svg.appendChild(tx); }
  for(i=0;i<=4;i++){ v=ymin+(ymax-ymin)*i/4;
    svg.appendChild(SVG('line',{x1:M.l,x2:W-M.r,y1:PY(v),y2:PY(v),class:'grid'}));
    var ty=SVG('text',{x:M.l-9,y:PY(v)+3.5,class:'axis','text-anchor':'end'}); ty.textContent=pct(v); svg.appendChild(ty); }
  svg.appendChild(SVG('line',{x1:z0x,x2:z0x,y1:M.t,y2:H-M.b,stroke:'var(--line2)','stroke-width':1.5,'stroke-dasharray':'4 3'}));
  svg.appendChild(SVG('line',{x1:M.l,x2:W-M.r,y1:z0y,y2:z0y,stroke:'var(--line2)','stroke-width':1.5,'stroke-dasharray':'4 3'}));
  var q1=SVG('text',{x:W-M.r-8,y:M.t+14,class:'axis cat','text-anchor':'end','font-weight':600,fill:'var(--good)'});
  q1.textContent='cresce e melhora margem'; svg.appendChild(q1);
  var q2=SVG('text',{x:W-M.r-8,y:H-M.b-8,class:'axis cat','text-anchor':'end','font-weight':600,fill:'var(--bad)'});
  q2.textContent='cresce cedendo margem'; svg.appendChild(q2);
  var axx=SVG('text',{x:(M.l+W-M.r)/2,y:H-8,class:'axis cat','text-anchor':'middle'});
  axx.textContent='variação do volume no ritmo diário '+VS_ANT; svg.appendChild(axx);
  var axy=SVG('text',{x:14,y:(M.t+H-M.b)/2,class:'axis cat','text-anchor':'middle',transform:'rotate(-90 14 '+((M.t+H-M.b)/2)+')'});
  axy.textContent='variação da margem unitária'; svg.appendChild(axy);
  var rmax=Math.max.apply(null,items.map(function(z){return Math.abs(z.mrsProj);}))||1;
  items.forEach(function(l){
    var cx=PX(l.vrdAnt), cy=PY(l.dMargPct);
    var g=SVG('g',{});
    var r=6+Math.sqrt(Math.abs(l.mrsProj)/rmax)*8;
    g.appendChild(SVG('circle',{cx:cx,cy:cy,r:r,fill:l.dMrs>=0?'var(--p2)':'var(--bad)','fill-opacity':.85,stroke:'var(--surf)','stroke-width':2}));
    var lb=SVG('text',{x:cx,y:cy-r-5,class:'catlbl cat','text-anchor':'middle','font-size':11});
    lb.textContent=l.cod; g.appendChild(lb);
    bind(g, ttRows(l.cod+' · '+l.nome,[
      ['volume (ritmo)',pct(l.vrdAnt)],
      ['margem unitária',pct(l.dMargPct)],
      ['margem projetada','R$ '+nf0.format(l.mrsProj)],
      ['Δ margem R$',mais(l.dMrs)+'R$ '+nf0.format(Math.abs(l.dMrs))]
    ]));
    svg.appendChild(g);
  });
  var nota=SVG('text',{x:M.l,y:11,class:'axis cat'});
  nota.textContent='o tamanho do círculo é a margem bruta projetada da linha'; svg.appendChild(nota);
}

/* ---------- tabela ---------- */
function drawTbl(){
  var t=byId('tbl');
  var cols=['Linha','Acum.','Projeção','% meta','vs '+R.ant.split('/')[0],'ritmo/d',VS_ANO,'Marg. un.',R.ant,R.ano,'Margem R$','Δ vs '+R.ant.split('/')[0]];
  t.tHead.innerHTML='<tr>'+cols.map(function(c){return '<th>'+c+'</th>';}).join('')+'</tr>';
  var linhas=LIN.slice().sort(function(a,b){
    if(UI.ordem==='mar') return b.dMrs-a.dMrs;
    var ra=a.tipo==='comb'?0:1, rb=b.tipo==='comb'?0:1;
    return ra-rb || b.proj-a.proj;
  });
  var rows=[];
  function tr(l,isGrp,extra){
    var un=l.tipo==='comb'?'':'R$ ';
    var marg = l.tipo==='comb'? nf3.format(l.muA) : nf1.format(l.mpA)+'%';
    var margB= l.tipo==='comb'? nf3.format(l.muB) : nf1.format(l.mpB)+'%';
    var margC= l.tipo==='comb'? nf3.format(l.muC) : nf1.format(l.mpC)+'%';
    function c(v){ return '<span class="'+(v>0.05?'pos':(v<-0.05?'neg':''))+'">'+pct(v)+'</span>'; }
    return '<tr'+(isGrp?' class="grp'+(extra?' '+extra:'')+'"':'')+'><td><span class="code">'+l.cod+'</span>'+esc(l.nome)+'</td>'+
      '<td class="n">'+un+nf0.format(l.acum)+'</td>'+
      '<td class="n"><b>'+un+nf0.format(l.proj)+'</b></td>'+
      '<td class="n">'+(l.metaOk?c(l.pctMeta):(l.meta>0?'<span style="color:var(--warn);font-weight:600" title="meta cadastrada como '+esc(l.meta)+' (percentual de mix) no lugar dos litros">meta inválida</span>':'<span style="color:var(--ink3)">—</span>'))+'</td>'+
      '<td class="n">'+c(l.difAnt)+'</td>'+
      '<td class="n">'+c(l.vrdAnt)+'</td>'+
      '<td class="n">'+c(l.difAno)+'</td>'+
      '<td class="n"><b>'+marg+'</b></td>'+
      '<td class="n" style="color:var(--ink3)">'+margB+'</td>'+
      '<td class="n" style="color:var(--ink3)">'+margC+'</td>'+
      '<td class="n">R$ '+nf0.format(l.mrsProj)+'</td>'+
      '<td class="n"><span class="'+(l.dMrs>0?'pos':'neg')+'">'+mais(l.dMrs)+nf0.format(Math.abs(l.dMrs))+'</span></td></tr>';
  }
  linhas.forEach(function(l){ rows.push(tr(l,false)); });
  ['OTTO','DIESEL','TOTCOMB','TOTMERC'].forEach(function(c){ if(byCod[c]) rows.push(tr(byCod[c],true)); });
  /* totalizador geral: combustíveis (litros) + mercadorias (R$) só se somam em
     faturamento — a linha fica em R$, com a margem total e a margem % sobre a receita */
  var ft=(D.meta.grupo&&D.meta.grupo.postos)||(F&&F.FTOT), tg=totalGeral(ft); if(tg&&D.meta.grupo) tg.nome='Total geral (postos)';
  if(tg) rows.push(tr(tg,true,'tot'));
  t.tBodies[0].innerHTML=rows.join('');
}
function totalGeral(ft){
  if(!ft||!isFinite(ft.recA)||!(ft.recB>0)||!(ft.recC>0)) return null;
  var m=D.meta, frac=m.dias_dec/m.dias_mes;
  var mp=function(marg,rec){ return rec>0?marg/rec*100:NaN; };
  return {
    cod:'TOTAL', nome:'Total geral', tipo:'merc', meta:0, metaOk:false,
    acum:ft.recA*frac, proj:ft.recA, pctMeta:NaN,
    difAnt:(ft.recA/ft.recB-1)*100,
    vrdAnt:((ft.recA/m.dias_mes)/(ft.recB/m.dias_ant)-1)*100,
    difAno:(ft.recA/ft.recC-1)*100,
    mpA:mp(margTotProj,ft.recA), mpB:mp(margTotAnt,ft.recB), mpC:mp(margTotAno,ft.recC),
    mrsProj:margTotProj, dMrs:margTotProj-margTotAnt
  };
}
S.drawTbl=drawTbl;

/* ---------- leituras: geradas dos dados (ou redigidas no JSON) ---------- */
function unL(l){ return l.cod==='GNV'?'m³':'litro'; }
function b(s){ return '<b>'+s+'</b>'; }
function leiturasAutomaticas(){
  var out=[], comb=COMB.map(function(c){return byCod[c];}).filter(Boolean);
  var todas=LIN.slice();

  /* 1. volume que não vira margem: cresce no ritmo e perde margem R$ */
  var perde=comb.filter(function(l){return l.vrdAnt>2&&l.dMrs<0;}).sort(function(a,c){return a.dMrs-c.dMrs;})[0];
  if(perde){
    var l=perde, dc=(l.pmcA/l.pmcB-1)*100, dv=(l.pmvA/l.pmvB-1)*100;
    out.push({k:'crit',t:l.nome+': volume que não vira margem',
      p:'A linha cresce '+b(pct(l.vrdAnt))+' no ritmo diário, mas o custo médio '+(dc>=0?'subiu':'caiu')+' de R$ '+nf3.format(l.pmcB)+' para R$ '+nf3.format(l.pmcA)+' ('+pct(dc)+') e o preço de venda '+(dv>=0?'só acompanhou ':'recuou ')+pct(dv)+'. A margem foi de R$ '+nf3.format(l.muB)+' para R$ '+nf3.format(l.muA)+' por '+unL(l)+' ('+b(pct(l.dMargPct))+'). Resultado: '+pct(l.vrdAnt)+' de volume e '+b('R$ '+nf0.format(Math.abs(l.dMrs))+' a menos')+' de margem que '+R.antN+'.',
      a:'Repasse de custo em '+l.nome+' — quanto do aumento ainda não foi para a bomba, e por quê?'});
  }

  /* 2. metas: quem está abaixo (só metas válidas) */
  var comMeta=todas.filter(function(l){return l.metaOk;});
  var abaixo=comMeta.filter(function(l){return l.pctMeta<0;}).sort(function(a,c){return a.pctMeta-c.pctMeta;});
  if(abaixo.length===1){
    var m=abaixo[0], unM=m.tipo==='comb'?' L':'', pre=m.tipo==='comb'?'':'R$ ';
    out.push({k:'crit',t:m.nome+' é a única linha abaixo da meta',
      p:'Projeção de '+b(pre+nf0.format(m.proj)+unM)+' contra meta de '+pre+nf0.format(m.meta)+unM+' — '+b(pct(m.pctMeta))+' no ritmo proporcional. '+
        (m.dMargPct<0?'A margem também cedeu ('+(m.tipo==='comb'?nf3.format(m.muB)+' → '+nf3.format(m.muA)+' R$/'+unL(m):nf2.format(m.mpB)+'% → '+nf2.format(m.mpA)+'%'):'A margem '+(m.dMargPct>0?'melhorou':'ficou estável')+' ('+(m.tipo==='comb'?nf3.format(m.muB)+' → '+nf3.format(m.muA)+' R$/'+unL(m):nf2.format(m.mpB)+'% → '+nf2.format(m.mpA)+'%'))+
        '), o que '+(m.dMrs<0?'tira ':'soma ')+b('R$ '+nf0.format(Math.abs(m.dMrs)))+' de margem contra '+R.antN+'.',
      a:'O que trava '+m.nome+': fluxo, conversão ou ticket? No ritmo diário o combustível varia '+pct(totComb.vrdAnt)+' e esta linha '+pct(m.vrdAnt)+'.'});
  } else if(abaixo.length>1){
    out.push({k:'crit',t:abaixo.length+' linhas abaixo da meta',
      p:abaixo.map(function(m){return b(m.nome)+' '+pct(m.pctMeta);}).join(' · ')+' — no ritmo proporcional ao '+D.meta.dias_dec+'º dia.',
      a:'Qual das metas está defasada e qual é problema de venda? Separar antes de reagir.'});
  } else if(comMeta.length){
    out.push({k:'ok',t:'Todas as metas válidas no ritmo',
      p:comMeta.map(function(m){return m.nome+' '+b(pct(m.pctMeta));}).join(' · ')+'.',
      a:'Se todas rodam acima do ritmo, as metas estão calibradas?'});
  }

  /* 3. margem recomposta com volume parado */
  var recomp=comb.filter(function(l){return l.dMargPct>5&&l.vrdAnt<3&&l!==perde;}).sort(function(a,c){return c.dMargPct-a.dMargPct;})[0];
  if(recomp){
    var g=recomp;
    out.push({k:'ok',t:g.nome+': margem recomposta, volume '+(g.vrdAnt<-2?'em queda':'estagnado'),
      p:'Margem saltou de R$ '+nf3.format(g.muB)+' para R$ '+nf3.format(g.muA)+' por '+unL(g)+' ('+b(pct(g.dMargPct))+'), somando '+b(mais(g.dMrs)+'R$ '+nf0.format(Math.abs(g.dMrs)))+'. Mas o volume está '+(g.vrdAnt<-2?'caindo':'praticamente parado')+' contra '+R.antN+' ('+pct(g.vrdAnt)+') e '+b(pct(g.difAno))+' contra '+R.anoN+'.',
      a:'A recomposição de preço está custando volume? Vale testar elasticidade antes de consolidar.'});
  }

  /* 4. agregado: o crescimento paga? */
  var vAnt=(margTotProj/margTotAnt-1)*100, vAno=(margTotProj/margTotAno-1)*100, paga=vAnt>=0&&vAno>=0;
  var exemplo=comb.filter(function(l){return l.vrdAnt>0&&l.dMrs>0;}).sort(function(a,c){return c.dMrs-a.dMrs;})[0];
  var metaTxt=totComb.metaOk?' Combustíveis rodam a '+b(pct(totComb.pctMeta))+' da meta proporcional.':'';
  out.push({k:paga?'ok':'crit',t:paga?'O crescimento, no agregado, paga':'A margem total recua',
    p:'Margem bruta total projetada de '+b('R$ '+nf0.format(margTotProj))+' — '+b(pct(vAnt))+' sobre '+R.antN+' e '+b(pct(vAno))+' sobre '+R.anoN+'.'+metaTxt+
      (exemplo?' '+exemplo.nome+' é o melhor exemplo: '+pct(exemplo.vrdAnt)+' de volume'+(exemplo.dMargPct<0?' mesmo cedendo '+nf1.format(Math.abs(exemplo.dMargPct))+'% de margem unitária':'')+', e ainda entrega +R$ '+nf0.format(exemplo.dMrs)+'.':''),
    a:paga?(totComb.metaOk&&totComb.pctMeta>10?'A meta de combustíveis está calibrada? Rodar '+pct(totComb.pctMeta)+' acima do ritmo sugere meta defasada.':'Onde reinvestir a margem extra sem perder o ritmo?'):'Que linha está drenando a margem, e é preço ou volume?'});

  /* 5. mix V-Power */
  var GA=byCod.GA;
  if(D.mix&&isFinite(D.mix.proj)&&GA){
    var acima=D.mix.proj>=D.mix.meta;
    out.push({k:acima?'wn':'crit',t:'Mix V-Power '+(acima?'acima':'abaixo')+' da meta',
      p:'A meta de mix GA/GC é '+nf0.format(D.mix.meta)+'% e a projeção está em '+b(nf2.format(D.mix.proj)+'%')+'. O V-Power varia '+pct(GA.vrdAnt)+' no ritmo diário e '+b(pct(GA.difAno))+' contra o ano passado, com margem '+(Math.abs(GA.dMargPct)<2?'estável':(GA.dMargPct>0?'em alta':'em queda'))+' em R$ '+nf3.format(GA.muA)+'/L — '+b(mais(GA.dMrs)+'R$ '+nf0.format(Math.abs(GA.dMrs)))+' de margem.',
      a:acima?'Rever a meta de mix para cima e replicar a abordagem de pista que está funcionando.':'O que mudou na oferta do V-Power na pista?'});
  }

  /* 6. metas inválidas no Argo */
  var inval=todas.filter(function(l){return l.meta>0&&!l.metaOk;});
  if(inval.length){
    out.push({k:'wn',t:'Meta '+(inval.length>1?'de '+inval.length+' linhas está':'do '+inval[0].nome+' está')+' errada no Argo',
      p:inval.map(function(l){return b(l.nome)+' (meta cadastrada = '+esc(l.meta)+')';}).join(', ')+' mostra um "% meta" absurdo porque o campo de meta de volume recebeu um percentual, não os litros. O painel marca '+b('meta inválida')+'; o indicador fica inutilizável enquanto o cadastro não for corrigido.',
      a:'Corrigir o cadastro de meta no Argo antes do fechamento.'});
  }
  return out;
}
var reads = (Array.isArray(D.leituras)&&D.leituras.length)
  ? D.leituras.map(function(r){ return {k:({crit:1,ok:1,wn:1})[r.k]?r.k:'wn', t:r.t||'', p:esc(r.p||''), a:r.a||''}; })
  : leiturasAutomaticas();
if(byId('reads')) byId('reads').innerHTML=reads.map(function(r){ /* seção Leituras retirada do painel em 04/11/2026; fica o código */
  var nome={crit:'atenção',ok:'no rumo',wn:'ajuste'}[r.k];
  return '<div class="read '+r.k+'"><h3><span class="tag '+r.k+'">'+nome+'</span>'+esc(r.t)+'</h3><p>'+r.p+'</p>'+
   (r.a?'<div class="ask"><b>Pergunta para a reunião</b>'+esc(r.a)+'</div>':'')+'</div>';
}).join('');

/* ---------- decomposição · gaveta ---------- */
(function(){
  var alvo=byId('decTabs'), caixa=byId('decBox');
  if(!alvo||!caixa) return;
  /* dados publicados antes desta visão não têm decomp — a gaveta some */
  if(!D.decomp||!D.decomp.ano||!D.decomp.ant){ caixa.hidden=true; alvo.innerHTML=''; return; }
  caixa.hidden=false;
  /* faturamento por unidade nos três períodos (opcional no JSON): o mesmo
     acréscimo repartido entre as unidades — a nova entra inteira contra o
     período em que ainda não existia */
  var UNIS=Array.isArray(D.unidades)?D.unidades.filter(function(u){return u&&isFinite(u.recA);}):[];
  function linhaDt(rot,v,t,cls){
    var pos=v>=0, cor=pos?'var(--good)':'var(--bad)';
    return '<tr'+(cls?' class="'+cls+'"':'')+'><td>'+rot+'</td>'+
      '<td class="v" style="color:'+cor+'">'+mais(v)+brl(Math.abs(v))+'</td>'+
      '<td class="p" style="color:'+cor+'">'+(t?nf1.format(v/t*100):'—')+'%</td></tr>';
  }
  function bloco(base, rot){
    var d=D.decomp[base], t=d.dTot, tPos=t>=0, kr=base==='ano'?'recC':'recB';
    var rows=[
      ['Volume de combustível', d.vol],
      ['Preço do litro',        d.pre],
      ['Mix entre combustíveis',d.mix],
      ['Mercadorias e serviços',d.merc]
    ];
    var porUnidade='';
    var unis=UNIS.filter(function(u){return isFinite(u[kr]);});
    if(unis.length){
      var soma=0;
      porUnidade='<tr class="grp"><td colspan="3">Por unidade</td></tr>'+unis.map(function(u){
        var v=u.recA-u[kr]; soma+=v;
        var nome=esc(nomeUn(u))+(u.nova?'<span class="tagnova">nova</span>':'');
        return linhaDt(nome,v,t);
      }).join('');
      if(Math.abs(soma-t)>Math.max(1,Math.abs(t)*0.005)) porUnidade+=linhaDt('Diferença (ajuste)',t-soma,t);
    }
    return '<div class="dect">'+
      '<div class="dech"><span class="lb">vs '+esc(rot)+'</span>'+
        '<span class="tt" style="color:'+(tPos?'var(--good)':'var(--bad)')+'">'+mais(t)+brl(Math.abs(t))+'</span></div>'+
      '<table class="dt"><tbody>'+ rows.map(function(r){ return linhaDt(r[0],r[1],t); }).join('') + porUnidade +'</tbody></table></div>';
  }
  var novas=UNIS.filter(function(u){return u.nova;});
  alvo.innerHTML = bloco('ano', R.ano) + bloco('ant', R.ant) +
    '<p class="decnota"><b>Volume</b>: litros a mais avaliados ao preço do período anterior · '+
    '<b>Preço</b>: variação do R$/litro aplicada ao volume atual · '+
    '<b>Mix</b>: deslocamento entre combustíveis de preços diferentes. Os efeitos somam exatamente o acréscimo.'+
    (UNIS.length?' <b>Por unidade</b>: o mesmo acréscimo repartido entre as unidades da rede'+(novas.length?' — '+novas.map(function(u){return esc(nomeUn(u));}).join(', ')+' entra inteira contra o período em que ainda não existia':'')+'.':'')+
    '</p>';
})();

/* ---------- cabeçalho e rodapé ---------- */
byId('hdPeriodo').textContent=D.meta.mes_rotulo||R.curL;
byId('hdMeta').textContent='até '+D.meta.data+' · '+D.meta.dias_dec+' de '+D.meta.dias_mes+' dias';
byId('hdMeta').title='Unidades '+D.meta.unidades+' · fechamento '+D.meta.data;
byId('foot').innerHTML = '<details class="metodo"><summary>Fontes e método</summary>'+
 'Relatório de origem: <b>Acompanhamento de Metas e Margens de Vendas</b> — Argo Gerenciador'+(D.meta.argo_versao?' v.'+esc(D.meta.argo_versao):'')+', gerado em '+esc(D.meta.gerado)+', unidades '+esc(D.meta.unidades)+', 1º nível de classificação.<br>'+
 'Projeção linear: acumulado até '+esc(D.meta.data)+' ÷ '+D.meta.dias_dec+' × '+D.meta.dias_mes+' dias, como o próprio Argo calcula. A comparação com o mês anterior usa o mês fechado ('+D.meta.dias_ant+' dias); a coluna "ritmo/dia" corrige a diferença de calendário.<br>'+
 'A tabela de margens do Argo acumula um volume de combustíveis ligeiramente diferente do da tabela de projeção (corte de data distinto no sistema). As margens usam a primeira; volumes e projeções, a segunda.<br>'+
 'Faturamento: volume projetado × preço médio de venda do mês para combustíveis; para mercadorias, o valor do próprio relatório. Quantidades de mercadorias = faturamento ÷ preço médio unitário.<br>'+
 'O Arla aparece em duas linhas, como no Argo: ARL em litros dentro do ciclo diesel e ARLA em R$ dentro das mercadorias (SKUs distintos: pista e loja).<br>'+
 (F.LAV&&F.LAV.qtdB==null?'O preço médio da lavagem no histórico do Argo está inconsistente (uma ordem de grandeza abaixo do valor atual), então a quantidade histórica de lavagens não é comparável e fica fora do crescimento de unidades das mercadorias.<br>':'')+
 'Visão consolidada da rede — o relatório de origem não traz quebra por unidade.</details>';

/* ---------- redesenho ---------- */
function redraw(){
  drawVol('cVolComb',COMB,'litros');
  drawVol('cVolMerc',MERC,'R$');
  drawMarg(); drawDelta(); drawQuad();
}
S.redraw=redraw; S.drawVol=function(){ drawVol('cVolComb',COMB,'litros'); drawVol('cVolMerc',MERC,'R$'); };
redraw(); drawTbl();
};

/* ---------- botões fixos: ligados uma vez, agem sobre a renderização corrente ---------- */
byId('fAno').addEventListener('click',function(){ S.setFatBase('ano'); });
byId('fMes').addEventListener('click',function(){ S.setFatBase('ant'); });
byId('fAll').addEventListener('click',function(){
  Object.keys(UI.fatAberto).forEach(function(k){ UI.fatAberto[k]=true; });
  Object.keys(UI.kAberto).forEach(function(i){ UI.kAberto[i]=true; });
  S.drawFat(); S.drawKpis(); S.sincFat(); });
byId('fTop').addEventListener('click',function(){
  Object.keys(UI.fatAberto).forEach(function(k){ UI.fatAberto[k]=(k==='FTOT'); });
  Object.keys(UI.kAberto).forEach(function(i){ UI.kAberto[i]=false; });
  S.drawFat(); S.drawKpis(); S.sincFat(); });
byId('bMes').addEventListener('click',function(){
  UI.modoDia=false; this.setAttribute('aria-pressed','true');
  byId('bDia').setAttribute('aria-pressed','false'); S.drawVol();
});
byId('bDia').addEventListener('click',function(){
  UI.modoDia=true; this.setAttribute('aria-pressed','true');
  byId('bMes').setAttribute('aria-pressed','false'); S.drawVol();
});
byId('oVol').addEventListener('click',function(){
  UI.ordem='vol'; this.setAttribute('aria-pressed','true');
  byId('oMar').setAttribute('aria-pressed','false'); S.drawTbl();
});
byId('oMar').addEventListener('click',function(){
  UI.ordem='mar'; this.setAttribute('aria-pressed','true');
  byId('oVol').setAttribute('aria-pressed','false'); S.drawTbl();
});
/* cartões do topo: toque/clique abre (ou fecha) a abertura por unidade */
function abreKpi(ev){
  var c=ev.target.closest('.kpi[data-i]'); if(!c) return;
  var i=c.getAttribute('data-i'); UI.kAberto[i]=!UI.kAberto[i]; S.drawKpis(); S.sincFat();
  if(ev.type==='keydown'){ var n=byId('kpis').querySelector('.kpi[data-i="'+i+'"]'); if(n) n.focus(); }
}
byId('kpis').addEventListener('click',abreKpi);
byId('kpis').addEventListener('keydown',function(ev){ if(ev.key==='Enter'||ev.key===' '){ ev.preventDefault(); abreKpi(ev); } });
var rt; addEventListener('resize',function(){ clearTimeout(rt); rt=setTimeout(function(){ S.redraw(); },140); });

/* ---------- Ano a ano: faturamento ou volume mês a mês, ano corrente × anterior ----------
   Fonte: operacional-historico.json (cifrado), mantido por scripts/vendas-historico.mjs
   a partir dos relatórios diários do Argo. Mês corrente é parcial (dias 1 a N): a
   comparação com o ano anterior usa o mesmo mês no ritmo proporcional (× N/dias do mês),
   a mesma regra das metas do painel. Meses sem os dois anos ficam fora dos totais.
   Botão Faturamento/Volume (window.AA_MODO): volume = campo "litros" do histórico,
   sempre só dos postos (Transportadora e Holding não vendem combustível). */
window.renderHistorico=function(H){
  var sec=byId('anoAno'); if(!sec) return;
  var M=H&&H.meses?H.meses:{}, refs=Object.keys(M).sort();
  if(!refs.length){ sec.hidden=true; return; }
  var D=window.DADOS_PAINEL||{}, mesRef=(D.meta&&D.meta.mes_ref)||refs[refs.length-1];
  var ano=+mesRef.slice(0,4), ant=ano-1, mesCur=+mesRef.slice(5,7);
  /* medida da seção: faturamento (R$) ou volume de combustíveis (L) */
  var temVol=refs.some(function(r){ return isFinite(M[r].litros); });
  var VOL=window.AA_MODO==='vol'&&temVol;
  var med=byId('aaMedida'); if(med){ med.hidden=!temVol; byId('aaVol').setAttribute('aria-pressed',VOL?'true':'false'); byId('aaFat').setAttribute('aria-pressed',VOL?'false':'true'); }
  var vget=function(x){ return VOL?x.litros:x.fat; };
  var vproj=function(x){ if(!VOL) return x.proj; return (!x.fechado&&x.dias_dec>0&&isFinite(x.litros))?x.litros/x.dias_dec*x.dias_mes:NaN; };
  var ltsCurto=function(v){ return v>=1e6?nf1.format(v/1e6)+' mi L':(v>=1e3?nf0.format(v/1e3)+' mil L':nf0.format(Math.round(v))+' L'); };
  var fV=VOL?function(v){ return nf0.format(Math.round(v))+' L'; }:brl;
  var fVC=VOL?ltsCurto:brlCurto;
  /* "Grupo": soma às vendas dos postos o faturamento das outras empresas (H.empresas: Transportadora, Holding), mês a mês */
  var EMP=H.empresas||{}, EMPK=Object.keys(EMP).filter(function(e){ return EMP[e]&&EMP[e].meses; }), GRUPO=!!window.AA_GRUPO&&EMPK.length>0;
  var seg=byId('segGrupo'); if(seg){ seg.hidden=!EMPK.length; byId('gGrupo').setAttribute('aria-pressed',GRUPO?'true':'false'); byId('gPostos').setAttribute('aria-pressed',GRUPO?'false':'true'); }
  /* valor da empresa no mês; num mês parcial dos postos (dias 1 a N), empresa também parcial é levada ao mesmo dia N (modo 'acum') ou ao mês inteiro (modo 'proj') pelo ritmo */
  var extras=function(ref,k,e,modo,dias){ var s=0; (e?(Array.isArray(e)?e:[e]):EMPK).forEach(function(n){ var x=EMP[n].meses[ref]; if(!x||!isFinite(x[k])) return;
      var v=x[k]; if(x.parcial&&!x.incompleto&&x.dia>0&&modo&&dias) v=v/x.dia*(modo==='acum'?dias.dec:dias.mes); s+=v; }); return s; };
  var g=function(a,m){ var ref=a+'-'+(m<10?'0'+m:m), x=M[ref]; if(!x||!GRUPO) return x;
    var dias=x.fechado?null:{dec:x.dias_dec,mes:x.dias_mes}, mm=ref.slice(5);
    /* igual com igual: a empresa só entra no mês se tem esse mês lançado nos DOIS anos comparados */
    var tem=function(x){ return x&&!x.lacuna; };
    var ok=EMPK.filter(function(n){ return tem(EMP[n].meses[ano+'-'+mm])&&tem(EMP[n].meses[ant+'-'+mm]); });
    var o=Object.assign({},x); o.postos=x.fat; o.emp=ok; o.fat=x.fat+(ok.length?extras(ref,'fat',ok,'acum',dias):0); if(isFinite(x.proj)) o.proj=x.proj+(ok.length?extras(ref,'fat',ok,'proj',dias):0); o.intra=ok.length?extras(ref,'intra',ok,'acum',dias):0; o.ref=ref; return o; };
  var var_=function(a,b){ return (isFinite(a)&&isFinite(b)&&b)?(a/b-1)*100:NaN; }; /* fora do escopo do renderPainel */
  var cap=function(t){ return t.charAt(0).toUpperCase()+t.slice(1); };
  var ROWS=[], sPrev=0, sCur=0, nPer=0, semBase=[], ultimo=null;
  for(var m=1;m<=12;m++){
    var cur=g(ano,m), prev=g(ant,m);
    var r={m:m, nome:cap(MES_NOME[m-1]), abr:MES_ABR[m-1].toUpperCase(), cur:cur, prev:prev, curV:cur?vget(cur):NaN, prevV:prev?vget(prev):NaN, projV:cur?vproj(cur):NaN, parcial:!!(cur&&!cur.fechado), base:NaN, cresc:NaN};
    if(isFinite(r.curV)&&isFinite(r.prevV)){
      r.base = r.parcial ? r.prevV*cur.dias_dec/cur.dias_mes : r.prevV;
      r.cresc = var_(r.curV, r.base);
      sPrev+=r.base; sCur+=r.curV; nPer++;
    } else if(cur||prev){ if(m<=mesCur) semBase.push(MES_ABR[m-1]); }
    if(cur) ultimo=r;
    ROWS.push(r);
  }
  var cresc=var_(sCur,sPrev), temPer=nPer>0;
  var corte=(ultimo&&ultimo.cur&&ultimo.cur.corte)||'';
  var pMes=ultimo?ultimo.nome:'';
  /* cards */
  var cards=[
    {lbl:'Total '+ant+' · mesmo período', big:temPer?fVC(sPrev):'—', sub: temPer?((function(){ var ms=ROWS.filter(function(r){return isFinite(r.curV)&&isFinite(r.prevV);}).map(function(r){return r.abr.toLowerCase();}); return ms.length>2?ms[0]+'–'+ms[ms.length-1]:ms.join(', '); })()+(ultimo&&ultimo.parcial&&ultimo.prev?' · '+ultimo.nome.slice(0,3)+' no ritmo de '+ultimo.cur.dias_dec+' dia'+(ultimo.cur.dias_dec>1?'s':''):'')):'sem meses com os dois anos'},
    {lbl:'Total '+ano+' até '+(corte?corte.slice(0,5):'hoje'), big:temPer?fVC(sCur):'—', sub: ultimo?('01/01 a '+(corte?corte.slice(0,5):'')+' · '+(ultimo.parcial?pMes.toLowerCase()+' parcial':'meses fechados')):''},
    {lbl:'Crescimento no período', big:temPer?pct(cresc):'—', cls:'cresc'+(temPer?(cresc>=0?' pos':' neg'):''), sub: temPer?(fVC(Math.abs(sCur-sPrev))+' '+(sCur>=sPrev?'a mais':'a menos')+' que '+ant):''}
  ];
  byId('aaCards').innerHTML=cards.map(function(k){ return '<div class="kpi '+(k.cls||'')+'"><div class="lbl">'+esc(k.lbl)+'</div><div class="big'+(k.cls&&k.cls.indexOf('pos')>=0?' pos':(k.cls&&k.cls.indexOf('neg')>=0?' neg':''))+'">'+esc(k.big)+'</div><div class="sub">'+esc(k.sub)+'</div></div>'; }).join('');
  byId('aaNota').textContent=(VOL?'Volume dos postos: ':(GRUPO?'Grupo: ':'Postos: '))+ano+' contra '+ant+', mês a mês.';
  byId('aaNota').title=(VOL?'Litros de combustíveis vendidos pelos postos. Transportadora e Holding não entram (não vendem combustível)':(GRUPO?'Faturamento do grupo — postos (combustíveis + mercadorias e serviços) mais '+EMPK.map(function(e){return EMP[e].nome;}).join(' e '):'Faturamento total dos postos (combustíveis + mercadorias e serviços)'))+'. Mês corrente parcial comparado no ritmo proporcional.';
  /* tabela */
  var cel=function(v,cls){ return '<td class="n '+(cls||'')+'">'+(isFinite(v)?fV(v):'—')+'</td>'; };
  var celP=function(v){ return '<td class="n '+(isFinite(v)?(v>=0?'pos':'neg'):'')+'">'+(isFinite(v)?pct(v):'—')+'</td>'; };
  byId('aaTbl').querySelector('thead').innerHTML='<tr><th>Mês</th><th>'+ant+'</th><th>'+ano+'</th><th>Crescimento</th></tr>';
  var tb=ROWS.map(function(r){
    var vazio=!r.cur&&!r.prev;
    return '<tr class="'+(vazio?'vazio':'')+'"><td>'+r.nome+(r.parcial?'<span class="dias">dias 1 a '+r.cur.dias_dec+'</span>':'')+'</td>'+cel(r.prevV)+cel(r.curV,'cur')+
      (r.parcial&&isFinite(r.cresc)?'<td class="n '+(r.cresc>=0?'pos':'neg')+'">'+pct(r.cresc)+'<span class="mini">vs ritmo de '+ant+'</span></td>':celP(r.cresc))+'</tr>';
  });
  tb.push('<tr class="grp"><td>Total do período<span class="mini">meses com os dois anos'+(ultimo&&ultimo.parcial?' · '+pMes.toLowerCase()+' no ritmo':'')+'</span></td>'+cel(temPer?sPrev:NaN)+cel(temPer?sCur:NaN,'cur')+celP(temPer?cresc:NaN)+'</tr>');
  /* ano inteiro: ano anterior realizado (12 meses) × projeção do corrente (fechados + mês corrente projetado + restantes no ritmo do crescimento do período) */
  var prevAno=0, prevOk=true; for(var i=1;i<=12;i++){ var p=g(ant,i); if(p&&p.fechado&&isFinite(vget(p))) prevAno+=vget(p); else prevOk=false; }
  var projAno=0, projOk=temPer;
  for(var j=1;j<=12;j++){ var c=g(ano,j), q=g(ant,j);
    if(c&&c.fechado&&isFinite(vget(c))) projAno+=vget(c);
    else if(c&&!c.fechado&&isFinite(vget(c))) projAno+=(isFinite(vproj(c))?vproj(c):vget(c));
    else if(q&&q.fechado&&isFinite(vget(q))) projAno+=vget(q)*(1+cresc/100);
    else projOk=false; }
  tb.push('<tr class="grp"><td>Ano inteiro<span class="mini">'+ant+' realizado × '+ano+' projetado</span></td>'+cel(prevOk?prevAno:NaN)+'<td class="n cur">'+(projOk?fV(projAno)+'<span class="mini">projeção</span>':'—')+'</td>'+celP(prevOk&&projOk?var_(projAno,prevAno):NaN)+'</tr>');
  byId('aaTbl').querySelector('tbody').innerHTML=tb.join('');
  /* rodapé */
  var foot=[];
  if(semBase.length) foot.push('Sem os dois anos no histórico: '+semBase.join(', ')+' — ficam fora dos totais até a semeadura dos relatórios antigos.');
  if(ultimo&&ultimo.parcial) foot.push(pMes+' com '+ultimo.cur.dias_dec+' de '+ultimo.cur.dias_mes+' dias: barra clara = projetado.');
  if(!prevOk) foot.push('"Ano inteiro" aparece quando '+ant+' tiver os 12 meses no histórico.');
  if(VOL&&GRUPO) foot.push('Volume é só dos postos — a abrangência Grupo não muda esta medida.');
  if(GRUPO&&!VOL){
    var per=ROWS.filter(function(r){return r.cur&&r.prev;}).map(function(r){return r.cur.ref;});
    var rowsPer=ROWS.filter(function(r){return r.cur&&r.prev;});
    var partes=EMPK.map(function(e){ var t=0, n=0; rowsPer.forEach(function(r){ if(r.cur.emp&&r.cur.emp.indexOf(e)>=0){ t+=extras(r.cur.ref,'fat',e,'acum',r.cur.fechado?null:{dec:r.cur.dias_dec,mes:r.cur.dias_mes}); n++; } }); var inf=infoEmpresa(e,EMP[e]); return inf.nome+' ('+inf.sig+') '+(n?brlCurto(t)+' em '+n+' '+(n>1?'meses':'mês'):'fora — sem os dois anos lançados'); });
    var intra=0; rowsPer.forEach(function(r){ intra+=r.cur.intra||0; });
    /* até quando cada empresa está lançada (períodos guardados como AAAA-MM-DD; a carga antiga como AAAA-MM) */
    var dataBR=function(p){ return p.length>7?p.slice(8,10)+'/'+p.slice(5,7)+'/'+p.slice(0,4):p.slice(5,7)+'/'+p.slice(0,4); };
    var incs=[]; EMPK.forEach(function(e){ var inf=infoEmpresa(e,EMP[e]); Object.keys(EMP[e].meses).forEach(function(ref){ var x=EMP[e].meses[ref]; if(x.incompleto&&(ref.slice(0,4)==String(ano)||ref.slice(0,4)==String(ant))) incs.push(inf.sig+' '+ref.slice(5,7)+'/'+ref.slice(2,4)+' só dias '+x.diasDe+' a '+x.diasAte); }); });
    var lanc=EMPK.map(function(e){ var p=EMP[e].periodo, inf=infoEmpresa(e,EMP[e]); return p&&p.ate?inf.sig+' até '+dataBR(p.ate):null; }).filter(Boolean);
    foot.push('Grupo em '+ano+': '+partes.join(' · ')+(intra>0?' — '+brlCurto(intra)+' faturado dentro do grupo, somado no bruto.':'.')+' Cada empresa só entra no mês em que tem os dois anos lançados'+(lanc.length?' ('+lanc.join(', ')+')':'')+'.'+(incs.length?' Meses parciais (entram com o que está lançado): '+incs.join(', ')+'.':''));
  }
  byId('aaFoot').textContent=foot.join(' ');
  byId('aaEyebrow').textContent='Evolução mês a mês · '+(VOL?'volume de combustíveis dos postos':'faturamento '+(GRUPO?'do grupo':'dos postos'));
  byId('cAnoAno').setAttribute('aria-label',(VOL?'Volume de combustíveis':'Faturamento')+' mês a mês, ano atual contra o anterior');
  byId('aaLeg').innerHTML='<span><i style="background:var(--p1)"></i>'+ant+'</span><span><i style="background:var(--p3)"></i>'+ano+'</span><span><i style="background:var(--laranja);border-radius:50%"></i>crescimento %</span>';
  sec.hidden=false;
  /* gráfico: barras agrupadas + linha de crescimento */
  function draw(){
    var svg=byId('cAnoAno'); svg.textContent='';
    var W=Math.max(640, Math.min(1360, (svg.parentNode.clientWidth||880)));
    var L=58, Rm=46, TOP=30, BOT=26, H=270, PH=H-TOP-BOT, PW=W-L-Rm, slot=PW/12, bw=Math.min(22, slot*0.3);
    svg.setAttribute('viewBox','0 0 '+W+' '+H); svg.setAttribute('width',W); svg.setAttribute('height',H);
    var vmax=0; ROWS.forEach(function(r){ vmax=Math.max(vmax, r.prevV||0, r.curV||0, r.projV||0); });
    var max=niceMax(vmax||1), y=function(v){ return TOP+PH-(v/max)*PH; };
    var gs=ROWS.filter(function(r){return isFinite(r.cresc);}).map(function(r){return Math.abs(r.cresc);});
    var gl=niceMax(Math.max(10, Math.max.apply(null, gs.length?gs:[10]))), y2=function(p){ return TOP+PH-((p+gl)/(2*gl))*PH; };
    for(var t=0;t<=4;t++){ var v=max*t/4;
      svg.appendChild(SVG('line',{x1:L,x2:L+PW,y1:y(v),y2:y(v),class:'grid'}));
      var tx=SVG('text',{x:L-8,y:y(v)+3.5,class:'axis','text-anchor':'end'}); tx.textContent=v>=1e6?nf1.format(v/1e6)+' mi':nf0.format(v/1e3)+' mil'; svg.appendChild(tx);
    }
    [gl,0,-gl].forEach(function(p){ var tx=SVG('text',{x:L+PW+8,y:y2(p)+3.5,class:'axis','text-anchor':'start'}); tx.textContent=(p>0?'+':'')+nf0.format(p)+'%'; svg.appendChild(tx); });
    svg.appendChild(SVG('line',{x1:L,x2:L+PW,y1:y2(0),y2:y2(0),class:'grid','stroke-dasharray':'3 3'}));
    var pts=[];
    ROWS.forEach(function(r,i){
      var x0=L+i*slot, xc=x0+slot/2;
      var lb=SVG('text',{x:xc,y:H-8,class:'axis cat','text-anchor':'middle'}); lb.textContent=r.abr; svg.appendChild(lb);
      var tt='<b>'+r.nome+'</b><br>'+ant+': '+(isFinite(r.prevV)?fV(r.prevV):'—')+'<br>'+ano+': '+(isFinite(r.curV)?fV(r.curV):'—')+(r.parcial?' (dias 1 a '+r.cur.dias_dec+'; projeção '+fV(isFinite(r.projV)?r.projV:r.curV)+')':'')+(isFinite(r.cresc)?'<br>Crescimento: '+pct(r.cresc)+(r.parcial?' vs ritmo':''):'');
      if(isFinite(r.prevV)){ var b1=SVG('rect',{x:xc-bw-2,y:y(r.prevV),width:bw,height:Math.max(1,TOP+PH-y(r.prevV)),rx:4,fill:'var(--p1)'}); bind(b1,tt); svg.appendChild(b1); }
      if(isFinite(r.curV)){
        if(r.parcial&&isFinite(r.projV)){ var gh=SVG('rect',{x:xc+2,y:y(r.projV),width:bw,height:Math.max(1,TOP+PH-y(r.projV)),rx:4,fill:'var(--p3)','fill-opacity':'.18',stroke:'var(--p3)','stroke-dasharray':'3 3'}); bind(gh,tt); svg.appendChild(gh); }
        var b2=SVG('rect',{x:xc+2,y:y(r.curV),width:bw,height:Math.max(1,TOP+PH-y(r.curV)),rx:4,fill:'var(--p3)'}); bind(b2,tt); svg.appendChild(b2);
      }
      if(isFinite(r.cresc)) pts.push({x:xc,y:y2(r.cresc),g:r.cresc});
    });
    if(pts.length>1){ var d=pts.map(function(p,i){return (i?'L':'M')+p.x.toFixed(1)+' '+p.y.toFixed(1);}).join(' ');
      svg.appendChild(SVG('path',{d:d,fill:'none',stroke:'var(--laranja)','stroke-width':'2','stroke-linejoin':'round'})); }
    pts.forEach(function(p){
      svg.appendChild(SVG('circle',{cx:p.x,cy:p.y,r:3.5,fill:'#fff',stroke:'var(--laranja)','stroke-width':'2'}));
      var lab=pct(p.g), w=lab.length*6.2+10, py=p.y-20<TOP?p.y+10:p.y-22;
      svg.appendChild(SVG('rect',{x:p.x-w/2,y:py,width:w,height:14,rx:7,fill:p.g>=0?'var(--good)':'var(--bad)'}));
      var t=SVG('text',{x:p.x,y:py+10.5,class:'aapill','text-anchor':'middle'}); t.textContent=lab; svg.appendChild(t);
    });
  }
  draw();
  try{ var cb=byId('cAnoAno').parentNode; cb.scrollLeft=cb.scrollWidth; }catch(e){} /* no celular, começa pelos meses recentes */
  if(!window.__aaGrupo){ window.__aaGrupo=true;
    var troca=function(on){ window.AA_GRUPO=on; if(window.DADOS_PAINEL&&window.renderPainel) window.renderPainel(window.DADOS_PAINEL); if(window.DADOS_HIST) window.renderHistorico(window.DADOS_HIST); };
    byId('gGrupo').addEventListener('click',function(){ troca(true); });
    byId('gPostos').addEventListener('click',function(){ troca(false); });
  }
  if(!window.__aaMedida){ window.__aaMedida=true;
    var trocaM=function(md){ window.AA_MODO=md; if(window.DADOS_HIST) window.renderHistorico(window.DADOS_HIST); };
    byId('aaVol').addEventListener('click',function(){ trocaM('vol'); });
    byId('aaFat').addEventListener('click',function(){ trocaM('fat'); });
  }
  if(!window.__aaResize){ window.__aaResize=true; var rt2; addEventListener('resize',function(){ clearTimeout(rt2); rt2=setTimeout(function(){ if(window.DADOS_HIST&&!byId('anoAno').hidden) window.renderHistorico(window.DADOS_HIST); },160); }); }
};

window.renderPainel(window.DADOS_PAINEL);
if(window.DADOS_HIST&&window.renderHistorico) window.renderHistorico(window.DADOS_HIST);
})();
