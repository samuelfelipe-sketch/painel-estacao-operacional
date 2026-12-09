/* Leitor da planilha do DRE gerencial (.xlsx) — sem biblioteca.

   Usado em dois lugares, com o MESMO código:
   · no navegador, pelo botão "Atualizar planilha" do painel DRE (admin);
   · no Node, por scripts/dre-importa.mjs (rotina / linha de comando).

   Um .xlsx é um ZIP de XML. Aqui se leem só os VALORES já calculados de cada
   célula (o Excel guarda o resultado da fórmula junto dela), o nível de
   agrupamento de cada linha ([+] da planilha) e os textos. Quem chama passa a
   função que descomprime (deflate-raw): zlib no Node, DecompressionStream no
   navegador.

   dreXlsx.le(bytes, inflaRaw)  → { abas: [nome…], folhas: { nome: { linhas: [{r, nv, c:{A:…}}] } } }
   dreXlsx.monta(pasta, info)   → o JSON que o painel abre (ver "modelo" abaixo)
   dreXlsx.confere(modelo)      → { ok, avisos[], contas } — conferência das somas, sem valores */
(function (G) {
  'use strict';

  /* ---------------------------------------------------------------- ZIP */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  var UTF8 = new TextDecoder('utf-8');
  async function abreZip(bytes, inflaRaw) {
    var fim = -1;
    for (var i = bytes.length - 22; i >= 0 && i >= bytes.length - 70000; i--) {
      if (u32(bytes, i) === 0x06054b50) { fim = i; break; }
    }
    if (fim < 0) throw new Error('o arquivo não é um .xlsx (zip sem índice)');
    var n = u16(bytes, fim + 10), p = u32(bytes, fim + 16), arqs = {};
    for (var k = 0; k < n; k++) {
      if (u32(bytes, p) !== 0x02014b50) throw new Error('índice do .xlsx corrompido');
      var metodo = u16(bytes, p + 10), tamC = u32(bytes, p + 20);
      var ln = u16(bytes, p + 28), le = u16(bytes, p + 30), lc = u16(bytes, p + 32), loc = u32(bytes, p + 42);
      var nome = UTF8.decode(bytes.subarray(p + 46, p + 46 + ln));
      arqs[nome] = { metodo: metodo, tamC: tamC, loc: loc };
      p += 46 + ln + le + lc;
    }
    return {
      nomes: Object.keys(arqs),
      texto: async function (nome) {
        var a = arqs[nome]; if (!a) return null;
        var ini = a.loc + 30 + u16(bytes, a.loc + 26) + u16(bytes, a.loc + 28);
        var dados = bytes.subarray(ini, ini + a.tamC);
        if (a.metodo === 8) dados = await inflaRaw(dados);
        else if (a.metodo !== 0) throw new Error('compressão não suportada no .xlsx');
        return UTF8.decode(dados);
      }
    };
  }

  /* ---------------------------------------------------------------- XML */
  var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  function desc(s) {
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, function (m, e) {
      if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return ENT[e] !== undefined ? ENT[e] : m;
    });
  }
  function attr(tag, nome) {
    var m = new RegExp('(?:^|\\s)' + nome + '="([^"]*)"').exec(tag);
    return m ? desc(m[1]) : null;
  }
  function textos(xml) { /* junta todos os <t> de um trecho (texto simples ou rico) */
    var s = '', re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, m;
    while ((m = re.exec(xml))) s += desc(m[1]);
    return s;
  }

  async function le(bytes, inflaRaw) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    var zip = await abreZip(bytes, inflaRaw);
    var wb = await zip.texto('xl/workbook.xml'), rels = await zip.texto('xl/_rels/workbook.xml.rels');
    if (!wb || !rels) throw new Error('o arquivo não é uma planilha do Excel (.xlsx)');
    var alvo = {}, m, re = /<Relationship\s[^>]*>/g;
    while ((m = re.exec(rels))) alvo[attr(m[0], 'Id')] = attr(m[0], 'Target');
    var ss = [], sst = await zip.texto('xl/sharedStrings.xml');
    if (sst) { re = /<si>([\s\S]*?)<\/si>|<si\/>/g; while ((m = re.exec(sst))) ss.push(m[1] ? textos(m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, '')) : ''); }
    var abas = [], folhas = {};
    re = /<sheet\s[^>]*>/g;
    while ((m = re.exec(wb))) {
      var nome = attr(m[0], 'name'), t = alvo[attr(m[0], 'r:id')];
      if (!t) continue;
      var caminho = t[0] === '/' ? t.slice(1) : 'xl/' + t;
      var xml = await zip.texto(caminho);
      if (!xml) continue;
      abas.push(nome); folhas[nome] = { linhas: leFolha(xml, ss) };
    }
    return { abas: abas, folhas: folhas };
  }
  function leFolha(xml, ss) {
    var linhas = [], reL = /<row\s([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, mL;
    while ((mL = reL.exec(xml))) {
      var L = { r: +attr(mL[1], 'r'), nv: +(attr(mL[1], 'outlineLevel') || 0), c: {} }, tem = false;
      var reC = /<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, mC, corpo = mL[2] || '';
      while ((mC = reC.exec(corpo))) {
        var ref = attr(mC[1], 'r'), tipo = attr(mC[1], 't'), dentro = mC[2] || '';
        var col = ref ? ref.replace(/\d+/g, '') : null; if (!col) continue;
        var mv = /<v>([\s\S]*?)<\/v>/.exec(dentro), v = null;
        if (tipo === 'inlineStr') v = textos(dentro);
        else if (mv) {
          var bruto = desc(mv[1]);
          if (tipo === 's') v = ss[+bruto];
          else if (tipo === 'str') v = bruto;
          else if (tipo === 'b') v = bruto === '1';
          else if (tipo === 'e') v = null;
          else { v = +bruto; if (!isFinite(v)) v = null; }
        }
        if (v === '' || v === null || v === undefined) continue;
        L.c[col] = v; tem = true;
      }
      if (tem) linhas.push(L);
    }
    return linhas;
  }

  /* ------------------------------------------------------------- modelo
     { v:1, em, arquivo, leia:[texto…],
       abas:  { nome: { titulo, sub:[…], cab:[…], linhas:[{n, nv, v:[…]} | {n, sec:1}], notas:[…] } },
       bases: { nome: { cab:[meses…], temMetodo, linhas:[[empresa,tipo,centro,grupo,conta,linhaDRE,intercompany,[valores…],total,metodo]] } } } */
  function colNum(c) { var n = 0; for (var i = 0; i < c.length; i++) n = n * 26 + (c.charCodeAt(i) - 64); return n; }
  function colNome(n) { var s = ''; while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = (n - 1 - r) / 26; } return s; }
  function arred(v) { return typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v; }
  function limpa(s) { return String(s).replace(/\s+/g, ' ').trim(); }

  function montaTabela(folha) {
    var ls = folha.linhas, iCab = -1;
    for (var i = 0; i < ls.length; i++) { var a = ls[i].c.A; if (a === 'DRE gerencial' || a === 'R$') { iCab = i; break; } }
    if (iCab < 0) return null;
    var T = { titulo: '', sub: [], cab: [], linhas: [], notas: [] };
    for (i = 0; i < iCab; i++) { if (typeof ls[i].c.A === 'string') { if (!T.titulo) T.titulo = limpa(ls[i].c.A); else T.sub.push(limpa(ls[i].c.A)); } }
    var cols = Object.keys(ls[iCab].c).filter(function (c) { return c !== 'A'; }).sort(function (x, y) { return colNum(x) - colNum(y); });
    var ult = cols.length ? colNum(cols[cols.length - 1]) : 1;
    for (var k = 2; k <= ult; k++) T.cab.push(limpa(ls[iCab].c[colNome(k)] == null ? '' : ls[iCab].c[colNome(k)]));
    var ultNum = iCab;
    for (i = iCab + 1; i < ls.length; i++) { for (k = 2; k <= ult; k++) if (typeof ls[i].c[colNome(k)] === 'number') { ultNum = i; break; } }
    for (i = iCab + 1; i < ls.length; i++) {
      var L = ls[i], n = L.c.A; if (typeof n !== 'string') continue;
      var vals = [], tem = false;
      for (k = 2; k <= ult; k++) { var v = L.c[colNome(k)]; if (typeof v === 'number') { vals.push(arred(v)); tem = true; } else vals.push(null); }
      if (tem) T.linhas.push({ n: limpa(n), nv: L.nv, v: vals });
      else if (i < ultNum) T.linhas.push({ n: limpa(n), sec: 1 });
      else T.notas.push(limpa(n));
    }
    return T;
  }
  function montaBase(folha) {
    var ls = folha.linhas; if (!ls.length || ls[0].r !== 1) return null;
    var cab = ls[0].c, pos = {}, meses = [], total = null, metodo = null;
    Object.keys(cab).forEach(function (c) {
      var t = limpa(cab[c]);
      if (/^Empresa/i.test(t)) pos.e = c; else if (/^Tipo/i.test(t)) pos.tipo = c; else if (/^Centro/i.test(t)) pos.centro = c;
      else if (/^Grupo de contas/i.test(t)) pos.grupo = c; else if (/^Conta/i.test(t)) pos.conta = c;
      else if (/^Linha do DRE/i.test(t)) pos.linha = c; else if (/^Intercompany/i.test(t)) pos.ic = c;
      else if (/^[A-Za-zç]{3}\/\d\d/.test(t)) meses.push([c, t]); else if (/^Total/i.test(t)) total = c; else if (/^M[ée]todo/i.test(t)) metodo = c;
    });
    if (!pos.e || !pos.linha || !meses.length) return null;
    meses.sort(function (x, y) { return colNum(x[0]) - colNum(y[0]); });
    var B = { cab: meses.map(function (m) { return m[1]; }), temMetodo: !!metodo, linhas: [] };
    function tx(L, c) { return c && L.c[c] != null ? limpa(L.c[c]) : ''; }
    for (var i = 1; i < ls.length; i++) {
      var L = ls[i]; if (!tx(L, pos.e) || !tx(L, pos.linha)) continue;
      var v = meses.map(function (m) { var x = L.c[m[0]]; return typeof x === 'number' ? Math.round(x * 100) / 100 : 0; });
      var tot = total && typeof L.c[total] === 'number' ? Math.round(L.c[total] * 100) / 100 : Math.round(v.reduce(function (a, b) { return a + b; }, 0) * 100) / 100;
      B.linhas.push([tx(L, pos.e), tx(L, pos.tipo), tx(L, pos.centro), tx(L, pos.grupo), tx(L, pos.conta), tx(L, pos.linha), tx(L, pos.ic), v, tot, tx(L, metodo)]);
    }
    return B;
  }
  function monta(pasta, info) {
    var M = { v: 1, em: (info && info.em) || new Date().toISOString().slice(0, 16), arquivo: (info && info.arquivo) || '', leia: [], abas: {}, bases: {} };
    pasta.abas.forEach(function (nome) {
      var f = pasta.folhas[nome];
      if (/^Leia/i.test(nome)) { f.linhas.forEach(function (L) { if (typeof L.c.A === 'string') M.leia.push(limpa(L.c.A)); }); return; }
      if (/^Base/i.test(nome)) { var b = montaBase(f); if (b) M.bases[nome] = b; return; }
      var t = montaTabela(f); if (t && t.linhas.length) M.abas[nome] = t;
    });
    if (!M.abas['Grupo Mensal']) throw new Error('a planilha não tem a aba "Grupo Mensal" — é o arquivo do DRE gerencial?');
    return M;
  }

  /* --------------------------------------------------------- conferência
     Três provas, sem imprimir valor algum:
     1) cada linha de conta de cada empresa = soma das contas da Base naquela linha;
     2) "Grupo consolidado" da aba Grupo Empresas = total da aba Grupo Mensal;
     3) soma das empresas + eliminações = consolidado. */
  function chaveLinha(n) { return n.replace(/^\([^)]*\)\s*/, '').toLowerCase(); }
  function confere(M) {
    var avisos = [], contas = 0, ok = 0;
    function perto(a, b) { return Math.abs((a || 0) - (b || 0)) <= 0.06; }
    Object.keys(M.bases).forEach(function (nb) {
      var suf = nb.replace(/^Base/, ''), B = M.bases[nb], porEmp = {};
      B.linhas.forEach(function (L) { var e = porEmp[L[0]] = porEmp[L[0]] || {}, k = chaveLinha(L[5]); (e[k] = e[k] || []).push(L); });
      Object.keys(porEmp).forEach(function (emp) {
        var T = M.abas[emp + suf]; if (!T) { avisos.push('aba "' + emp + suf + '" não encontrada para conferir a ' + nb); return; }
        var usadas = {};
        T.linhas.forEach(function (L) {
          if (L.sec || L.nv < 1) return;
          var k = chaveLinha(L.n), rs = porEmp[emp][k]; if (!rs) return;
          usadas[k] = 1; contas++;
          var bate = true;
          for (var i = 0; i < B.cab.length; i++) { var s = 0; rs.forEach(function (r) { s += r[7][i]; }); if (!perto(s, L.v[i])) bate = false; }
          if (bate) ok++; else avisos.push(emp + suf + ' · "' + L.n + '": a soma das contas da Base não bate com o DRE');
        });
      });
    });
    var ge = M.abas['Grupo Empresas'], gm = M.abas['Grupo Mensal'];
    if (ge && gm) {
      var iT = gm.cab.findIndex(function (c) { return /^Total/i.test(c); }), iC = ge.cab.findIndex(function (c) { return /consolidado/i.test(c); });
      var iS = ge.cab.findIndex(function (c) { return /^Soma/i.test(c); }), iE = ge.cab.findIndex(function (c) { return /^Elimina/i.test(c); });
      var difs = 0, difs2 = 0;
      ge.linhas.forEach(function (L, i) {
        if (L.sec || /\(%|R\$\/L/.test(L.n)) return;
        var g = gm.linhas[i]; if (!g || g.sec || g.n !== L.n) return;
        if (!perto(L.v[iC], g.v[iT])) difs++;
        if (iS >= 0 && iE >= 0 && !perto(L.v[iS] + L.v[iE], L.v[iC])) difs2++;
      });
      if (difs) avisos.push('Grupo Empresas × Grupo Mensal: ' + difs + ' linha(s) com total diferente');
      if (difs2) avisos.push('Grupo Empresas: soma + eliminações ≠ consolidado em ' + difs2 + ' linha(s)');
    }
    return { ok: !avisos.length, avisos: avisos, contas: contas, batem: ok };
  }

  G.dreXlsx = { le: le, monta: monta, confere: confere };
})(typeof globalThis !== 'undefined' ? globalThis : this);
