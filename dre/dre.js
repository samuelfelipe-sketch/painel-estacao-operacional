/* Painel DRE — lógica. Recebe o modelo lido da planilha (dre-xlsx.js):
   M.abas[nome] = {titulo, sub, cab, linhas:[{n,nv,v}|{n,sec}], notas}, M.bases, M.leia.
   Cada visão da planilha vira uma aba do painel:
     Mês a mês      = "Grupo Mensal" / "PS" / "SF" … (e as de cada ano anterior)
     Por empresa    = "Grupo Empresas" (ano corrente) ou montada das abas das empresas (anos anteriores)
     Ano × ano      = "Comparativo"
     Totalizadores  = "Totalizadores"
     Intercompany   = "Intercompany" / "Intercompany AAAA"
     Contas         = "Base" / "Base AAAA"
     Critérios      = "Leia-me"
   Todo texto vindo dos dados passa por esc() antes de innerHTML. */
(function () {
  'use strict';
  var M = null, ANOS = [], ANO0 = 0, EMPS = [], NOMES = {};
  var S = { ano: 0, emp: 'Grupo', aba: 'mensal', abertos: {}, graf: '', linha: '', ic: '', busca: '', todas: false };
  function el(i) { return document.getElementById(i); }
  /* unidades pelo código (19/12/2026): PS → Un4, SF → Un3, AS → Un5 — só na tela; a planilha segue com as siglas */
  var UNC = { PS: 'Un4', SF: 'Un3', AS: 'Un5' };
  function un(s) { return String(s == null ? '' : s).replace(/\b(PS|SF|AS)\b/g, function (m) { return UNC[m]; }); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ------------------------------------------------------------ formatos */
  function nf(v, d) { return Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function par(v, txt) { return v < 0 ? '<span class="neg">(' + txt + ')</span>' : txt; }
  function tipoLinha(n) { if (/\(%/.test(n)) return 'pct'; if (/R\$\/L/.test(n)) return 'rl'; if (/\((L|m³)\)|^Volume/.test(n)) return 'vol'; return 'rs'; }
  function tipoCol(c) { if (/^%/.test(c)) return 'pcol'; if (/Var\. ?%/.test(c)) return 'varp'; if (/Var\. ?R\$/.test(c)) return 'varr'; return 'v'; }
  function fVal(v, tl) {
    if (tl === 'pct') return par(v, nf(v * 100, 1) + '%');
    if (tl === 'rl') return par(v, nf(v, 3));
    return par(v, nf(v, 0));
  }
  function sinal(v) { return v > 0 ? '+' : v < 0 ? '−' : ''; }
  function fCel(v, tl, tc) {
    if (v == null) return '';
    if (tc === 'pcol') return Math.abs(v) < 0.00005 ? '–' : par(v, nf(v * 100, 1) + '%');
    if (tc === 'varp') return tl === 'pct' ? sinal(v) + nf(v, 2) + ' p.p.' : sinal(v) + nf(v * 100, 1) + '%';
    if (tc === 'varr') return tl === 'pct' ? '' : sinal(v) + (tl === 'rl' ? nf(v, 3) : nf(v, 0));
    return fVal(v, tl);
  }
  function curto(v) { /* R$ em milhões/mil para os cartões */
    var a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e6) return s + 'R$ ' + nf(a / 1e6, a >= 1e8 ? 1 : 2) + '<small>mi</small>';
    if (a >= 1e3) return s + 'R$ ' + nf(a / 1e3, 0) + '<small>mil</small>';
    return s + 'R$ ' + nf(a, 0);
  }
  function curtoTxt(v, tl) {
    if (tl === 'pct') return (v < 0 ? '−' : '') + nf(v * 100, 1) + '%';
    if (tl === 'rl') return (v < 0 ? '−' : '') + 'R$ ' + nf(v, 3);
    var a = Math.abs(v), s = v < 0 ? '−' : '', u = tl === 'vol' ? '' : 'R$ ';
    if (a >= 1e6) return s + u + nf(a / 1e6, 2) + ' mi';
    if (a >= 1e3) return s + u + nf(a / 1e3, 0) + ' mil';
    return s + u + nf(a, 0);
  }

  /* ------------------------------------------------------- mapa das abas */
  function nomeAba(emp, ano) { return (emp === 'Grupo' ? 'Grupo Mensal' : emp) + (ano === ANO0 ? '' : ' ' + ano); }
  function aba(emp, ano) { return M.abas[nomeAba(emp, ano)] || null; }
  function sufixo(ano) { return ano === ANO0 ? '' : ' ' + ano; }
  function iTotal(T) { return T.cab.findIndex(function (c) { return /^Total/i.test(c); }); }
  function acha(T, re) { for (var i = 0; i < T.linhas.length; i++) if (!T.linhas[i].sec && re.test(T.linhas[i].n)) return T.linhas[i]; return null; }
  function prepara() {
    var gm = M.abas['Grupo Mensal'], m = /(\d{2})\b/.exec(gm.cab[0] || '');
    ANO0 = m ? 2000 + +m[1] : new Date().getFullYear();
    ANOS = [ANO0];
    Object.keys(M.abas).forEach(function (n) { var x = /^Grupo Mensal (\d{4})$/.exec(n); if (x) ANOS.push(+x[1]); });
    ANOS.sort(function (a, b) { return b - a; });
    EMPS = []; NOMES = { Grupo: 'Grupo consolidado' };
    var ge = M.abas['Grupo Empresas'];
    if (ge) ge.cab.forEach(function (c) { var cod = c.split(' ')[0]; if (M.abas[cod] && EMPS.indexOf(cod) < 0) { EMPS.push(cod); NOMES[cod] = un(c); } });
    ['PS', 'SF', 'AS', 'ST', 'Siss'].forEach(function (cod) { if (EMPS.indexOf(cod) < 0 && ANOS.some(function (a) { return aba(cod, a); })) { EMPS.push(cod); NOMES[cod] = un(cod); } });
    if (ANOS.indexOf(S.ano) < 0) S.ano = ANO0;
    if (S.emp !== 'Grupo' && EMPS.indexOf(S.emp) < 0) S.emp = 'Grupo';
  }

  /* ---------------------------------------------------- tabela genérica
     o = { cols:[índices], cab:[rótulos], grupos:[{t,n}] (cabeçalho duplo), ini:{índice:1} (borda de grupo),
           furo:true (linha de conta leva à aba Contas), classeLinha(L), destaque:{índice:1} } */
  function tabela(T, o) {
    o = o || {};
    var cols = o.cols || T.cab.map(function (_, i) { return i; }), cab = o.cab || cols.map(function (i) { return T.cab[i]; });
    var tcs = cols.map(function (i, k) { return tipoCol(o.tipos ? o.tipos[k] : T.cab[i]); });
    var marca = cols.map(function (i) { var c = T.cab[i] || ''; return /\*\s*$/.test(c) ? ' parc' : /proj/i.test(c) ? ' proj' : ''; });
    var h = '<table class="dre"><thead>';
    if (o.grupos) { h += '<tr><th></th>' + o.grupos.map(function (g) { return '<th class="g" colspan="' + g.n + '">' + esc(un(g.t)) + '</th>'; }).join('') + '</tr>'; }
    h += '<tr><th>' + esc(o.primeira || 'DRE gerencial') + '</th>' + cab.map(function (c, k) { return '<th class="' + (o.ini && o.ini[k] ? 'ini' : '') + marca[k] + '">' + esc(un(c)) + '</th>'; }).join('') + '</tr></thead><tbody>';
    var ls = T.linhas, pai = '';
    ls.forEach(function (L, i) {
      var prox = ls[i + 1];
      if (L.sec) {
        var dobra = prox && !prox.sec && prox.nv > 0; pai = L.n;
        h += '<tr class="sec' + (dobra ? ' pai" data-grupo="' + esc(L.n) : '') + '"><td colspan="' + (cols.length + 1) + '">' + (dobra ? '<button type="button" class="seta" aria-expanded="' + (S.abertos[L.n] ? 'true' : 'false') + '" aria-label="Abrir o detalhe">' + (S.abertos[L.n] ? '▾' : '▸') + '</button>' : '') + esc(L.n.replace(/\s*—\s*abrir no \[\+\].*$/, '')) + '</td></tr>';
        return;
      }
      var tl = tipoLinha(L.n), temFilhos = L.nv === 0 && prox && !prox.sec && prox.nv > 0;
      var cls, rot;
      if (L.nv > 0) {
        var aberto = !!S.abertos[pai];
        cls = 'det'; rot = o.furo ? '<a class="furo" data-furo="' + esc(L.n) + '" title="Ver as contas desta linha">' + esc(L.n) + '</a>' : esc(L.n);
        h += '<tr class="' + cls + '" data-pai="' + esc(pai) + '"' + (aberto ? '' : ' hidden') + '>';
      } else {
        pai = L.n;
        cls = o.classeLinha ? o.classeLinha(L) : (/^\(=\)/.test(L.n) ? 'tot' : (tl === 'pct' || tl === 'rl') ? 'ind' : 'sub');
        rot = (temFilhos ? '<button type="button" class="seta" aria-expanded="' + (S.abertos[L.n] ? 'true' : 'false') + '" aria-label="Abrir o detalhe">' + (S.abertos[L.n] ? '▾' : '▸') + '</button>' : '') + esc(L.n);
        h += '<tr class="' + cls + (temFilhos ? ' pai' : '') + '"' + (temFilhos ? ' data-grupo="' + esc(L.n) + '"' : '') + '>';
      }
      h += '<td>' + rot + '</td>';
      cols.forEach(function (ci, k) {
        var v = L.v[ci], tc = tcs[k], c = 'num' + marca[k] + (o.ini && o.ini[k] ? ' ini' : '') + (o.destaque && o.destaque[k] ? ' dest' : '');
        if ((tc === 'varp' || tc === 'varr') && v) c += v > 0 ? ' up' : ' dn';
        h += '<td class="' + c + '">' + fCel(v, tl, tc) + '</td>';
      });
      h += '</tr>';
    });
    return h + '</tbody></table>';
  }
  /* --------------------------------------------------------------- topo */
  function seg(id, itens, atual, aoMudar) {
    var c = el(id);
    c.innerHTML = itens.map(function (it) { return '<button type="button" data-v="' + esc(it.v) + '" aria-pressed="' + (String(it.v) === String(atual)) + '"' + (it.off ? ' disabled title="Sem dados neste ano"' : '') + (it.t ? ' title="' + esc(it.t) + '"' : '') + '>' + esc(it.r) + '</button>'; }).join('');
    c.onclick = function (ev) { var b = ev.target.closest('button'); if (!b || b.disabled) return; aoMudar(b.getAttribute('data-v')); };
  }
  var ABAS = [['mensal', 'Mês a mês'], ['empresas', 'Por empresa'], ['comparativo', ''], ['resumo', 'Totalizadores'], ['inter', 'Intercompany'], ['contas', 'Contas'], ['criterios', 'Critérios']];
  function topo() {
    seg('segAno', ANOS.map(function (a) { return { v: a, r: String(a) }; }), S.ano, function (v) { S.ano = +v; if (S.emp !== 'Grupo' && !aba(S.emp, S.ano)) S.emp = 'Grupo'; S.todas = false; desenha(); });
    seg('segEmp', [{ v: 'Grupo', r: 'Grupo', t: 'Grupo consolidado, sem as transações entre empresas' }].concat(EMPS.map(function (e) { return { v: e, r: un(e), t: NOMES[e], off: !aba(e, S.ano) }; })), S.emp, function (v) { S.emp = v; S.todas = false; desenha(); });
    var comp = ANOS.length > 1 ? ANOS[1] + ' × ' + ANOS[0] : '';
    el('abas').innerHTML = ABAS.filter(function (a) { return (a[0] !== 'comparativo' || (M.abas.Comparativo && comp)) && (a[0] !== 'resumo' || M.abas.Totalizadores); }).map(function (a) {
      return '<button type="button" data-aba="' + a[0] + '" aria-selected="' + (S.aba === a[0]) + '">' + esc(a[0] === 'comparativo' ? comp : a[1]) + '</button>';
    }).join('');
    document.querySelectorAll('section.aba').forEach(function (s) { s.hidden = s.getAttribute('data-aba') !== S.aba; });
    if (window.dreMostraPublicar) window.dreMostraPublicar(S.aba === 'criterios');
    var d = (M.em || '').slice(0, 10).split('-');
    el('ref').textContent = d.length === 3 ? 'Planilha de ' + d[2] + '/' + d[1] + '/' + d[0] : '';
  }
  function chips(T) {
    var parc = T.cab.filter(function (c) { return /\*\s*$/.test(c); }).map(function (c) { return c.replace(/\*\s*$/, ''); });
    var proj = T.cab.filter(function (c) { return /proj/i.test(c); }).map(function (c) { return c.replace(/\s*\(.*$/, ''); });
    var h = '<span class="chip">' + esc(NOMES[S.emp] || S.emp) + ' · ' + S.ano + '</span>';
    if (parc.length) h += '<span class="chip alerta" title="Meses ainda não conciliados no sistema: números parciais.">' + esc(parc.join(' e ')) + ' parciais</span>';
    if (proj.length) h += '<span class="chip alerta" title="Mês projetado. Os critérios estão na aba Critérios.">' + esc(proj.join(' e ')) + ' projetado</span>';
    el('chips').innerHTML = h;
  }
  function kpis(T) {
    var it = iTotal(T), ant = aba(S.emp, S.ano - 1), ia = ant ? iTotal(ant) : -1;
    var defs = [['Receita bruta', /^\(=\) RECEITA BRUTA/, null], ['Lucro bruto', /^\(=\) LUCRO BRUTO/, /^Margem bruta \(%/], ['EBITDA', /^\(=\) EBITDA/, /^EBITDA \(%/], ['Lucro líquido', /^\(=\) LUCRO LÍQUIDO/, /^Lucro líquido \(%/]];
    el('kpis').innerHTML = defs.map(function (d) {
      var L = acha(T, d[1]); if (!L || it < 0) return '';
      var v = L.v[it], sub = '';
      if (ant) { var La = acha(ant, d[1]), va = La && La.v[ia]; if (va) { var dv = (v - va) / Math.abs(va); sub += '<span class="delta ' + (dv >= 0 ? 'up' : 'dn') + '">' + sinal(dv) + nf(dv * 100, 1) + '% vs ' + (S.ano - 1) + '</span>'; } }
      if (d[2]) { var P = acha(T, d[2]); if (P && P.v[it] != null) sub += esc(nf(P.v[it] * 100, 1).replace(/^/, P.v[it] < 0 ? '−' : '')) + '% ' + (/líquida/.test(P.n) ? 'da rec. líquida' : 'da rec. bruta'); }
      return '<div class="bomba"><div class="lbl">' + esc(d[0]) + '</div><div class="val' + (v < 0 ? ' dn' : '') + '">' + curto(v) + '</div><div class="sub">' + sub + '</div></div>';
    }).join('');
  }

  /* ---------------------------------------------------------- mês a mês */
  function meses(T) { var it = iTotal(T); return T.cab.map(function (c, i) { return i; }).filter(function (i) { return it < 0 || i < it; }); }
  function grafico(T) {
    var ops = T.linhas.filter(function (L) { return !L.sec && L.nv === 0; });
    if (!ops.some(function (L) { return L.n === S.graf; })) { var e = acha(T, /^\(=\) EBITDA/); S.graf = e ? e.n : ops[0].n; }
    el('selGraf').innerHTML = ops.map(function (L) { return '<option' + (L.n === S.graf ? ' selected' : '') + '>' + esc(L.n) + '</option>'; }).join('');
    var L = ops.filter(function (x) { return x.n === S.graf; })[0], tl = tipoLinha(L.n), ms = meses(T);
    var vs = ms.map(function (i) { return L.v[i] || 0; }), max = Math.max.apply(null, vs.concat(0)), min = Math.min.apply(null, vs.concat(0));
    if (max === min) max = min + 1;
    var W = Math.max(300, Math.round(el('graf').parentNode.clientWidth || 760)), H = W < 520 ? 170 : 200, mE = 8, mD = 8, mT = 22, mB = 26, aw = (W - mE - mD) / ms.length, bw = Math.min(40, aw - 8);
    function y(v) { return mT + (max - v) / (max - min) * (H - mT - mB); }
    var y0 = y(0), iMax = vs.indexOf(Math.max.apply(null, vs)), iMin = vs.indexOf(Math.min.apply(null, vs)), temParc = false, temProj = false;
    var s = '<defs><pattern id="hach" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#fff"/><rect width="2.4" height="5" fill="#004438"/></pattern></defs>';
    s += '<line x1="' + mE + '" x2="' + (W - mD) + '" y1="' + y0 + '" y2="' + y0 + '" stroke="#C9D1DB" stroke-width="1"/>';
    ms.forEach(function (ci, k) {
      var c = T.cab[ci], v = vs[k], x = mE + k * aw + (aw - bw) / 2, yv = y(v), top = Math.min(yv, y0), alt = Math.max(Math.abs(yv - y0), 1);
      var parc = /\*\s*$/.test(c), proj = /proj/i.test(c); temParc = temParc || parc; temProj = temProj || proj;
      var r = Math.min(4, alt), neg = v < 0;
      var d = neg
        ? 'M' + x + ',' + top + 'h' + bw + 'v' + (alt - r) + 'a' + r + ',' + r + ' 0 0 1 -' + r + ',' + r + 'h-' + (bw - 2 * r) + 'a' + r + ',' + r + ' 0 0 1 -' + r + ',-' + r + 'z'
        : 'M' + x + ',' + (top + alt) + 'v-' + (alt - r) + 'a' + r + ',' + r + ' 0 0 1 ' + r + ',-' + r + 'h' + (bw - 2 * r) + 'a' + r + ',' + r + ' 0 0 1 ' + r + ',' + r + 'v' + (alt - r) + 'z';
      s += '<path d="' + d + '" fill="' + (proj ? 'url(#hach)' : '#004438') + '"' + (parc ? ' fill-opacity=".55"' : '') + (proj ? ' stroke="#004438" stroke-width="1"' : '') + '/>';
      if (k === iMax || (k === iMin && iMin !== iMax && ms.length > 2)) s += '<text class="rot" x="' + (x + bw / 2) + '" y="' + (neg ? top + alt + 13 : top - 6) + '" text-anchor="middle">' + esc(curtoTxt(v, tl)) + '</text>';
      s += '<text x="' + (x + bw / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc((W < 520 ? c.charAt(0) : c.replace(/\/\d\d.*$/, '')) + (parc ? '*' : '')) + '</text>';
      s += '<rect class="alvo" data-k="' + k + '" x="' + (mE + k * aw) + '" y="0" width="' + aw + '" height="' + H + '" fill="transparent"/>';
    });
    var g = el('graf'); g.setAttribute('viewBox', '0 0 ' + W + ' ' + H); g.innerHTML = s;
    g.setAttribute('aria-label', L.n + ' por mês, ' + (NOMES[S.emp] || S.emp) + ' ' + S.ano);
    el('legGraf').innerHTML = (temParc ? '<span><i class="parc"></i>parcial</span>' : '') + (temProj ? '<span><i class="proj"></i>projetado</span>' : '');
    var tip = el('tip');
    g.onmousemove = g.ontouchstart = function (ev) {
      var a = ev.target.closest && ev.target.closest('.alvo'); if (!a) { tip.hidden = true; return; }
      var k = +a.getAttribute('data-k'), v = vs[k];
      tip.innerHTML = '<b>' + esc(T.cab[ms[k]]) + '</b><br>' + esc(curtoTxt(v, tl));
      tip.style.left = ((mE + (k + .5) * aw) / W * 100) + '%'; tip.style.top = (Math.min(y(v), y0) / H * 100) + '%'; tip.hidden = false;
    };
    g.onmouseleave = function () { tip.hidden = true; };
  }
  function mensal(T) {
    el('tMensal').textContent = 'Mês a mês · ' + (NOMES[S.emp] || S.emp);
    el('nMensal').textContent = S.emp === 'Grupo' ? 'Soma das empresas, sem aluguel, energia e frete entre elas.' : 'Resultado da empresa, antes das eliminações.';
    grafico(T);
    var it = iTotal(T), dest = {}; if (it >= 0) dest[it] = 1;
    el('xMensal').innerHTML = tabela(T, { furo: !!M.bases['Base' + sufixo(S.ano)], destaque: dest });
  }

  /* -------------------------------------------------------- por empresa */
  function porEmpresa() {
    var T = S.ano === ANO0 ? M.abas['Grupo Empresas'] : null, g = aba('Grupo', S.ano);
    if (!T && g) { /* ano anterior: monta das abas de cada empresa; eliminação = consolidado − soma */
      var es = EMPS.filter(function (e) { return aba(e, S.ano); }), ig = iTotal(g), rb = acha(g, /^\(=\) RECEITA BRUTA/);
      T = { cab: es.map(function (e) { return NOMES[e]; }).concat(['Soma das empresas', 'Eliminações intercompany', 'Grupo consolidado', '% da receita bruta']), notas: [], linhas: g.linhas.map(function (L, i) {
        if (L.sec) return L;
        var tl = tipoLinha(L.n), ad = tl === 'rs' || tl === 'vol', soma = 0;
        var v = es.map(function (e) { var Te = aba(e, S.ano), Le = Te.linhas[i]; var x = Le && !Le.sec && Le.n === L.n ? Le.v[iTotal(Te)] : null; soma += x || 0; return x; });
        var c = L.v[ig];
        return { n: L.n, nv: L.nv, v: v.concat([ad ? soma : null, ad ? c - soma : null, c, tl === 'rs' && rb && rb.v[ig] ? c / rb.v[ig] : null]) };
      }) };
    }
    el('tEmp').textContent = 'Por empresa · ' + S.ano;
    if (!T) { el('xEmp').innerHTML = ''; el('nEmp').textContent = 'Sem dados por empresa neste ano.'; return; }
    el('nEmp').textContent = 'Total do ano de cada empresa, a soma, as eliminações e o consolidado.';
    var iS = T.cab.findIndex(function (c) { return /^Soma/.test(c); }), iC = T.cab.findIndex(function (c) { return /consolidado/i.test(c); }), ini = {}, dest = {};
    if (iS >= 0) ini[iS] = 1; if (iC >= 0) dest[iC] = 1;
    el('xEmp').innerHTML = tabela(T, { ini: ini, destaque: dest, furo: !!M.bases['Base' + sufixo(S.ano)] });
  }

  /* ------------------------------------------------------- comparativos */
  function entidades(T) { /* agrupa as colunas "PS (NH) 2025", "PS (NH) Var. %" por entidade */
    var gs = [];
    T.cab.forEach(function (c, i) {
      var m = /^(.*?)\s+(\d{4}|Var\. ?R\$|Var\. ?%)$/.exec(c), ent = m ? m[1] : c, rot = m ? m[2] : c;
      if (!gs.length || gs[gs.length - 1].t !== ent) gs.push({ t: ent, cols: [], rots: [] });
      gs[gs.length - 1].cols.push(i); gs[gs.length - 1].rots.push(rot);
    });
    return gs;
  }
  function daEmpresa(gs) { return gs.filter(function (g) { return S.emp === 'Grupo' ? /^Grupo/.test(g.t) : g.t.split(' ')[0] === S.emp; })[0]; }
  function comparativo() {
    var T = M.abas.Comparativo; if (!T) return;
    var g = daEmpresa(entidades(T));
    el('tComp').textContent = ANOS[1] + ' × ' + ANOS[0] + ' · ' + (NOMES[S.emp] || S.emp);
    el('nComp').textContent = 'Variação positiva melhora o resultado; em custo e despesa, negativa é gasto maior.';
    el('xComp').innerHTML = g ? tabela(T, { cols: g.cols, cab: g.rots, tipos: g.cols.map(function (i) { return T.cab[i]; }) }) : '';
  }
  function resumo() {
    var T = M.abas.Totalizadores; if (!T) return;
    var gs = entidades(T), cols = [], cab = [], ini = {};
    gs.forEach(function (g) { ini[cols.length] = 1; g.cols.forEach(function (c, k) { cols.push(c); cab.push(g.rots[k]); }); });
    el('nRes').textContent = 'Só as linhas de total, lado a lado, do grupo e de cada empresa.';
    el('xRes').innerHTML = tabela(T, { cols: cols, cab: cab, ini: ini, tipos: cols.map(function (i) { return T.cab[i]; }), grupos: gs.map(function (g) { return { t: g.t, n: g.cols.length }; }) });
  }

  /* -------------------------------------------------------- intercompany */
  function inter() {
    var T = M.abas['Intercompany' + sufixo(S.ano)];
    el('tInter').textContent = 'Intercompany · ' + S.ano;
    if (!T) { el('xInter').innerHTML = ''; el('mInter').innerHTML = ''; el('nInter').textContent = 'Sem conciliação intercompany neste ano.'; return; }
    el('nInter').textContent = 'Receita de quem recebe × despesa de quem paga. Elimina-se o menor dos dois; a diferença fica para conciliar.';
    var it = iTotal(T), blocos = [], b = null;
    T.linhas.forEach(function (L) { if (L.sec) { b = { t: L.n, ls: [] }; blocos.push(b); } else if (b) b.ls.push(L); });
    el('mInter').innerHTML = blocos.map(function (B) {
      var rec = B.ls.filter(function (L) { return /^Receita/.test(L.n); })[0], eli = B.ls.filter(function (L) { return /^Elimina/.test(L.n); })[0], dif = B.ls.filter(function (L) { return /^Diferen/.test(L.n); })[0];
      if (!eli || it < 0) return '';
      return '<div class="mini"><div class="lbl">' + esc(B.t.split(' — ')[0]) + '</div><div class="val">' + curto(eli.v[it]) + '</div><div class="sub">eliminado' + (rec ? ' de ' + esc(curtoTxt(rec.v[it], 'rs')) + ' faturados' : '') + (dif ? ' · <b>' + esc(curtoTxt(dif.v[it], 'rs')) + '</b> a conciliar' : '') + '</div></div>';
    }).join('');
    var dest = {}; if (it >= 0) dest[it] = 1;
    el('xInter').innerHTML = tabela(T, { primeira: 'R$', destaque: dest, classeLinha: function (L) { return /^Diferen/.test(L.n) ? 'dif' : /^(Elimina|Total)/.test(L.n) ? 'forte' : ''; } });
  }

  /* ---------------------------------------------------------------- contas */
  function chaveLinha(n) { return n.replace(/^\([^)]*\)\s*/, '').toLowerCase(); }
  function contas() {
    var B = M.bases['Base' + sufixo(S.ano)];
    el('tContas').textContent = 'Contas · ' + (S.emp === 'Grupo' ? 'todas as empresas' : (NOMES[S.emp] || S.emp)) + ' · ' + S.ano;
    if (!B) { el('xContas').innerHTML = ''; el('nContas').textContent = 'Sem a base de contas deste ano.'; el('maisContas').hidden = true; return; }
    var linhas = [], vistos = {}, ics = {};
    B.linhas.forEach(function (L) { if (!vistos[L[5]]) { vistos[L[5]] = 1; linhas.push(L[5]); } if (L[6]) ics[L[6]] = 1; });
    linhas.sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
    if (S.linha && !linhas.some(function (l) { return chaveLinha(l) === chaveLinha(S.linha); })) S.linha = '';
    el('fLinha').innerHTML = '<option value="">Todas as linhas do DRE</option>' + linhas.map(function (l) { return '<option' + (S.linha && chaveLinha(l) === chaveLinha(S.linha) ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('');
    el('fIc').innerHTML = '<option value="">Intercompany: tudo</option><option value="*"' + (S.ic === '*' ? ' selected' : '') + '>Só intercompany</option>' + Object.keys(ics).sort().map(function (i) { return '<option' + (S.ic === i ? ' selected' : '') + '>' + esc(i) + '</option>'; }).join('');
    if (el('fBusca').value !== S.busca) el('fBusca').value = S.busca;
    var q = S.busca.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    var f = B.linhas.filter(function (L) {
      if (S.emp !== 'Grupo' && L[0] !== S.emp) return false;
      if (S.linha && chaveLinha(L[5]) !== chaveLinha(S.linha)) return false;
      if (S.ic === '*' ? !L[6] : S.ic && L[6] !== S.ic) return false;
      if (q && (L[2] + ' ' + L[3] + ' ' + L[4] + ' ' + L[5]).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').indexOf(q) < 0) return false;
      return true;
    });
    var nM = B.cab.length, soma = B.cab.map(function () { return 0; }), tot = 0;
    f.forEach(function (L) { for (var i = 0; i < nM; i++) soma[i] += L[7][i]; tot += L[8]; });
    var marca = B.cab.map(function (c) { return /\*\s*$/.test(c) ? ' parc' : /proj/i.test(c) ? ' proj' : ''; });
    var LIM = 150, mostra = S.todas ? f : f.slice(0, LIM);
    var h = '<table class="dre"><thead><tr><th>Conta</th><th style="text-align:left">Emp.</th><th style="text-align:left">Linha do DRE</th>' + B.cab.map(function (c, i) { return '<th class="' + marca[i].trim() + '">' + esc(c) + '</th>'; }).join('') + '<th>Total</th></tr></thead><tbody>';
    h += '<tr class="tot"><td>' + f.length + ' conta' + (f.length === 1 ? '' : 's') + '</td><td></td><td></td>' + soma.map(function (v, i) { return '<td class="num' + marca[i] + '">' + fVal(v, 'rs') + '</td>'; }).join('') + '<td class="num dest">' + fVal(tot, 'rs') + '</td></tr>';
    mostra.forEach(function (L) {
      var nome = L[4] || L[3].split(' > ').pop() || L[2], onde = [L[2], L[4] ? L[3].split(' > ').pop() : ''].filter(Boolean).join(' · ');
      h += '<tr><td title="' + esc(L[3]) + '">' + esc(nome) + (onde && onde !== nome ? '<br><small style="color:var(--tinta-fraca)">' + esc(onde) + '</small>' : '') + '</td><td>' + esc(un(L[0])) + '</td><td>' + esc(L[5]) + (L[6] ? ' <small style="color:var(--laranja-escuro)">· ' + esc(L[6]) + '</small>' : '') + '</td>'
        + L[7].map(function (v, i) { return '<td class="num' + marca[i] + '"' + (marca[i] === ' proj' && L[9] ? ' title="' + esc(L[9]) + '"' : '') + '>' + (v ? fVal(v, 'rs') : '') + '</td>'; }).join('') + '<td class="num dest">' + fVal(L[8], 'rs') + '</td></tr>';
    });
    el('xContas').innerHTML = h + '</tbody></table>';
    el('nContas').textContent = 'Todas as contas exportadas do sistema e a linha do DRE em que cada uma entrou.';
    var b = el('maisContas'); b.hidden = S.todas || f.length <= LIM; b.textContent = 'Mostrar as ' + f.length + ' contas';
  }

  /* -------------------------------------------------------------- critérios */
  function criterios() {
    var secs = [], s = null;
    M.leia.slice(1).forEach(function (t) {
      if (/^•/.test(t)) { if (!s) { s = { t: 'Notas', it: [] }; secs.push(s); } s.it.push(t.replace(/^•\s*/, '')); }
      else if (t.length > 90 && !s) secs.push({ t: 'Sobre', p: t });
      else { s = { t: t, it: [] }; secs.push(s); }
    });
    el('xCrit').innerHTML = secs.filter(function (x) { return !/^(Abas|Como navegar|Como atualizar|Cores)$/i.test(x.t); }).map(function (x) {
      var abre = /conferir|Critérios/i.test(x.t);
      return '<details class="crit"' + (abre ? ' open' : '') + '><summary>' + esc(x.t) + '</summary>' + (x.p ? '<p>' + esc(x.p) + '</p>' : '<ul>' + x.it.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul>') + '</details>';
    }).join('');
    el('rodape').textContent = (M.arquivo ? M.arquivo + ' · ' : '') + 'lida em ' + (M.em || '').replace('T', ' ');
  }

  /* ---------------------------------------------------------------- desenha */
  function desenha() {
    topo();
    var T = aba(S.emp, S.ano) || aba('Grupo', S.ano);
    chips(T); kpis(T);
    if (S.aba === 'mensal') mensal(T);
    else if (S.aba === 'empresas') porEmpresa();
    else if (S.aba === 'comparativo') comparativo();
    else if (S.aba === 'resumo') resumo();
    else if (S.aba === 'inter') inter();
    else if (S.aba === 'contas') contas();
    else if (S.aba === 'criterios') criterios();
  }
  function ligaEventos() {
    el('abas').addEventListener('click', function (ev) { var b = ev.target.closest('button'); if (!b) return; S.aba = b.getAttribute('data-aba'); desenha(); });
    el('selGraf').addEventListener('change', function () { S.graf = this.value; grafico(aba(S.emp, S.ano)); });
    document.addEventListener('click', function (ev) {
      var furo = ev.target.closest('a.furo');
      if (furo) { S.linha = furo.getAttribute('data-furo'); S.ic = ''; S.busca = ''; S.todas = false; S.aba = 'contas'; desenha(); window.scrollTo(0, el('abas').getBoundingClientRect().top + window.scrollY - 70); return; }
      var tudo = ev.target.closest('[data-abre]');
      if (tudo) {
        var abre = tudo.getAttribute('data-abre') === '1', sec = tudo.closest('section');
        sec.querySelectorAll('tr.pai').forEach(function (tr) { if (abre) S.abertos[tr.getAttribute('data-grupo')] = 1; else delete S.abertos[tr.getAttribute('data-grupo')]; });
        if (!abre) S.abertos = {};
        desenha(); return;
      }
      var pai = ev.target.closest('tr.pai');
      if (pai && pai.closest('table.dre')) {
        var g = pai.getAttribute('data-grupo'), ab = !S.abertos[g];
        if (ab) S.abertos[g] = 1; else delete S.abertos[g];
        var bt = pai.querySelector('.seta'); if (bt) { bt.textContent = ab ? '▾' : '▸'; bt.setAttribute('aria-expanded', ab ? 'true' : 'false'); }
        pai.closest('tbody').querySelectorAll('tr.det').forEach(function (tr) { if (tr.getAttribute('data-pai') === g) tr.hidden = !ab; });
      }
    });
    el('fLinha').addEventListener('change', function () { S.linha = this.value; S.todas = false; contas(); });
    el('fIc').addEventListener('change', function () { S.ic = this.value; S.todas = false; contas(); });
    el('fBusca').addEventListener('input', function () { S.busca = this.value; S.todas = false; contas(); });
    el('maisContas').addEventListener('click', function () { S.todas = true; contas(); });
    var tr = null; window.addEventListener('resize', function () { clearTimeout(tr); tr = setTimeout(function () { if (S.aba === 'mensal' && M) grafico(aba(S.emp, S.ano) || aba('Grupo', S.ano)); }, 150); });
  }

  var ligado = false;
  window.renderDRE = function (dados) {
    M = dados; prepara();
    if (!ligado) { ligaEventos(); ligado = true; }
    desenha();
  };
  if (window.DADOS_DRE) window.renderDRE(window.DADOS_DRE);
})();
