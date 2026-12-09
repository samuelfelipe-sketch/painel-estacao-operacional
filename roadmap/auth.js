/* ============================================================
   Acesso restrito — Estação Sapatão (Roadmap + Planejamento)
   ------------------------------------------------------------
   v3 — com USUÁRIOS: cada pessoa tem a própria senha e permissões
   por painel (roadmap, pe, fluxo, operacional, negociacao, mercado, dre). Admin
   gerencia tudo. A página define window.SAPATAO_APP antes deste
   script; sem definir, vale 'roadmap'.
   Senha: roadmap/usuarios.json guarda só um VERIFICADOR lento —
   PBKDF2-SHA256 com sal próprio de cada pessoa e 600 mil iterações
   (campo kdf:{alg,i,s,h}). O formato antigo (campo hash = SHA-256 puro)
   ainda entra, até a pessoa trocar a senha: toda gravação de senha
   (trocar a minha, redefinir, criar usuário) já grava o formato novo
   e apaga o hash antigo.
   Quem protege os DADOS é a chave dos dados (DEK), que só sai do
   envelope da pessoa (chave.enc.json) com a senha certa.
   ============================================================ */
(function () {
  /* iPad com o site instalado como app: o iPadOS desenha os controles da
     janela (as três bolinhas) flutuando sobre o canto superior esquerdo,
     em cima do botão de voltar. A classe abre espaço (regras no tema.css). */
  try {
    var ehApp = navigator.standalone === true ||
      (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    var ehIpad = /iPad/.test(navigator.userAgent) ||
      (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (ehApp && ehIpad) document.documentElement.classList.add('app-janela');
  } catch (e) {}

  /* Tamanho na tela escolhido para ESTE aparelho (Configurações → "Tamanho
     na tela"): vira --zoom-usuario, que o tema.css multiplica pelo zoom
     automático por largura de tela. Fica só neste navegador; o Sair não apaga. */
  var ZOOM_CHAVE = 'sapatao-zoom-v1';
  function aplicaZoom(v) { try { document.documentElement.style.setProperty('--zoom-usuario', String(v)); } catch (e) {} }
  function zoomValido(v) { v = parseFloat(v); return (v >= 0.5 && v <= 1.5) ? v : 1; }
  window.sapataoZoom = {
    valor: function () { try { return zoomValido(localStorage.getItem(ZOOM_CHAVE)); } catch (e) { return 1; } },
    define: function (v) {
      v = zoomValido(v);
      try { if (v === 1) localStorage.removeItem(ZOOM_CHAVE); else localStorage.setItem(ZOOM_CHAVE, String(v)); } catch (e) {}
      aplicaZoom(v); return v;
    }
  };
  aplicaZoom(window.sapataoZoom.valor());

  /* Sem lista embutida: o fallback antigo trazia o SHA-256 puro da senha
     do admin no código público. A lista vive em roadmap/usuarios.json (com
     cópia local em cache); sem cache e sem rede, o login espera a rede. */
  var USUARIOS_FALLBACK = [];
  var RAW_BASE = 'https://raw.githubusercontent.com/samuelfelipe-sketch/painel-estacao-operacional/main/';
  var API_BASE = 'https://api.github.com/repos/samuelfelipe-sketch/painel-estacao-operacional/contents/';
  var CHAVE = 'sapatao-roadmap-auth-v1';
  var CACHE_US = 'sapatao-usuarios-cache-v1';
  var LS_TOKEN = 'sapatao-sync-token';
  var APP = (typeof window.SAPATAO_APP === 'string' && window.SAPATAO_APP) || 'roadmap';

  /* ---------- MODO SERVIDOR (painel.estacaosapatao.com.br) ----------
     Fora do GitHub Pages, o site fala com a API própria (/api/, na
     HostGator): o login é conferido no servidor (cookie de sessão
     HttpOnly), o token do GitHub fica só lá e cada arquivo é entregue
     conforme a permissão do usuário. As páginas continuam chamando os
     endereços do GitHub; aqui eles viram /api/... sem mexer em cada painel. */
  var MODO_SERVIDOR = !/(^|\.)github\.io$/i.test(location.hostname);
  var RAIZ_SITE = (function () {
    try { var sc = document.currentScript || document.querySelector('script[src*="auth.js"]'); if (sc && sc.src) return sc.src.replace(/roadmap\/auth\.js.*$/, ''); } catch (e) {}
    return location.origin + '/';
  })();
  var API_SITE = RAIZ_SITE + 'api/';
  if (MODO_SERVIDOR && window.fetch && !window.fetch.__sapatao) {
    var fetchOriginal = window.fetch.bind(window);
    var PREFIXOS = [
      ['https://raw.githubusercontent.com/samuelfelipe-sketch/painel-estacao-operacional/main/', API_SITE + 'raw/'],
      ['https://api.github.com/repos/samuelfelipe-sketch/painel-estacao-operacional/contents/', API_SITE + 'contents/'],
      ['https://api.github.com/repos/samuelfelipe-sketch/painel-estacao-operacional/git/', API_SITE + 'git/']
    ];
    var fetchSapatao = function (url, opts) {
      if (typeof url === 'string') {
        for (var i = 0; i < PREFIXOS.length; i++) {
          if (url.indexOf(PREFIXOS[i][0]) === 0) {
            url = PREFIXOS[i][1] + url.slice(PREFIXOS[i][0].length);
            opts = Object.assign({}, opts || {});
            /* o "token" das páginas vira só um marcador: quem autentica é o cookie */
            if (opts.headers) { var h = Object.assign({}, opts.headers); delete h.Authorization; delete h.authorization; opts.headers = h; }
            opts.credentials = 'same-origin';
            break;
          }
        }
      }
      return fetchOriginal(url, opts);
    };
    fetchSapatao.__sapatao = true;
    window.fetch = fetchSapatao;
  }

  /* SHA-256 em JS puro (domínio público — geraintluff/sha256) */
  function sha256(ascii) {
    ascii = unescape(encodeURIComponent(ascii)); // acentos viram bytes UTF-8
    function rightRotate(value, amount) { return (value >>> amount) | (value << (32 - amount)); }
    var mathPow = Math.pow, maxWord = mathPow(2, 32), result = '', i, j;
    var words = [], asciiBitLength = ascii.length * 8;
    var hash = sha256.h = sha256.h || [], k = sha256.k = sha256.k || [];
    var primeCounter = k.length, isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) {
      j = ascii.charCodeAt(i);
      if (j >> 8) return '';
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), oldHash = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2];
        var s0 = w15 && (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3));
        var s1 = w2 && (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10));
        if (i >= 16) w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        var e = hash[4];
        var temp1 = hash[7]
          + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
          + ((e & hash[5]) ^ (~e & hash[6]))
          + k[i] + w[i];
        var a = hash[0];
        var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
          + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        var b = (hash[i] >> (j * 8)) & 255;
        result += ((b < 16) ? 0 : '') + b.toString(16);
      }
    }
    return result;
  }

  /* ---------- usuários ---------- */
  function usuariosLocais() {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_US) || 'null');
      if (c && c.usuarios && c.usuarios.length) return c.usuarios;
    } catch (e) {}
    return USUARIOS_FALLBACK;
  }
  function guardaCache(lista) {
    try { localStorage.setItem(CACHE_US, JSON.stringify({ v: 1, usuarios: lista })); } catch (e) {}
  }
  function usuariosFrescos() {
    return fetch(RAW_BASE + 'roadmap/usuarios.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) {
        var lista = (j && j.usuarios) || null;
        if (lista && lista.length) { guardaCache(lista); return lista; }
        throw 0;
      });
  }
  function achaPorHash(lista, h) {
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].ativo !== false && verif(lista[i]) === h) return lista[i];
    }
    return null;
  }

  /* ---------- verificador de senha ----------
     kdf = {alg:'pbkdf2-sha256', i: iterações, s: sal (base64, 16 bytes),
            h: PBKDF2(senha, sal, i) em base64 (32 bytes)}.
     A sessão guarda {u, h: verificador}: trocar a senha muda o verificador e
     derruba as sessões antigas na revalidação. O verificador não abre nada —
     a chave dos dados só sai do envelope com a senha. */
  var KDF_IT = 600000;
  function derivaVerif(pw, saltU8, it) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits'])
      .then(function (base) { return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: saltU8, iterations: it }, base, 256); })
      .then(function (bits) { return b64bytes(new Uint8Array(bits)); });
  }
  function verif(u) { return u ? ((u.kdf && u.kdf.h) || u.hash || '') : ''; }
  /* a senha digitada confere com o usuário? (formato novo ou antigo) */
  function confere(u, pw) {
    if (!u || !pw) return Promise.resolve(false);
    if (u.kdf && u.kdf.h && u.kdf.s) {
      if (!window.crypto || !crypto.subtle) return Promise.resolve(false);
      return derivaVerif(pw, bytesB64(u.kdf.s), u.kdf.i || KDF_IT)
        .then(function (h) { return h === u.kdf.h; })
        .catch(function () { return false; });
    }
    if (u.hash) return Promise.resolve(sha256(pw) === u.hash);
    return Promise.resolve(false);
  }
  /* grava a senha no formato novo (sal próprio) e apaga o hash antigo */
  function defineSenha(u, pw) {
    var sal = crypto.getRandomValues(new Uint8Array(16));
    return derivaVerif(pw, sal, KDF_IT).then(function (h) {
      u.kdf = { alg: 'pbkdf2-sha256', i: KDF_IT, s: b64bytes(sal), h: h };
      delete u.hash;
      return u;
    });
  }
  /* regra de senha: 12+ caracteres e nada óbvio. Devolve '' quando a senha
     serve, ou o motivo para mostrar na tela. */
  var SENHA_MIN = 12;
  function senhaProblema(pw, user) {
    pw = pw || '';
    if (pw.length < SENHA_MIN) return 'A senha precisa de pelo menos ' + SENHA_MIN + ' caracteres. Uma frase curta, como "café forte no posto 3", é fácil de lembrar e difícil de adivinhar.';
    if (/^(.)\1+$/.test(pw)) return 'A senha não pode ser um caractere repetido.';
    var baixa = normUser(pw).replace(/[^a-z0-9]/g, '');
    var proibidas = ['sapatao', 'estacao', 'senha', '123456', 'qwerty'];
    if (user) { proibidas.push(normUser(user.id).replace(/[^a-z0-9]/g, '')); proibidas.push(normUser(user.nome).replace(/[^a-z0-9]/g, '')); }
    for (var i = 0; i < proibidas.length; i++) {
      if (proibidas[i] && proibidas[i].length >= 3 && baixa.indexOf(proibidas[i]) >= 0) return 'A senha não pode conter o nome da pessoa, "Sapatão", "senha" ou sequências como 123456.';
    }
    return '';
  }
  function permDe(user, app) {
    if (!user) return 'nao';
    if (app === 'config') return 'edita'; /* todo usuário gerencia a própria conta */
    if (user.admin) return 'edita';
    return (user.perm || {})[app] || 'nao';
  }
  /* compara nomes de usuário ignorando maiúsculas e acentos */
  function normUser(s) {
    return (s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  /* ---------- onde ficam as chaves deste aparelho ----------
     Com "manter conectado", a sessão e as chaves (publicação e dados) ficam
     no localStorage. Sem, ficam só no sessionStorage: somem ao fechar a aba
     ou o navegador, e nada sobra num computador compartilhado. */
  var LS_LEMBRAR = 'sapatao-lembrar-v1';
  function lembrado() {
    try { return MODO_SERVIDOR ? localStorage.getItem(LS_LEMBRAR) === '1' : !!localStorage.getItem(CHAVE); } catch (e) { return false; }
  }
  function leGuardado(k) {
    try { var v = sessionStorage.getItem(k); if (v) return v; } catch (e) {}
    try { return localStorage.getItem(k) || ''; } catch (e) { return ''; }
  }
  function guarda(k, v) {
    try { sessionStorage.removeItem(k); } catch (e) {}
    try { localStorage.removeItem(k); } catch (e) {}
    if (!v) return;
    try { (lembrado() ? localStorage : sessionStorage).setItem(k, v); } catch (e) {}
  }
  /* troca de "manter conectado" no login: leva as chaves que já estavam no
     aparelho para o lugar certo */
  function realocaChaves() {
    [LS_TOKEN, 'sapatao-dek-v1'].forEach(function (k) { var v = leGuardado(k); if (v) guarda(k, v); });
  }

  /* ---------- sessão ---------- */
  function leSessao() {
    var v = null;
    try { v = sessionStorage.getItem(CHAVE) || localStorage.getItem(CHAVE); } catch (e) {}
    if (!v) return null;
    if (/^[0-9a-f]{64}$/.test(v)) return { h: v };          /* formato antigo: só o hash */
    try { var j = JSON.parse(v); if (j && j.h) return j; } catch (e) {}
    return null;
  }
  function gravaSessao(user, h, lembrar) {
    var v = JSON.stringify({ u: user.id, h: h });
    try { sessionStorage.setItem(CHAVE, v); } catch (e) {}
    try { if (lembrar) localStorage.setItem(CHAVE, v); else localStorage.removeItem(CHAVE); } catch (e) {}
    realocaChaves();
  }

  var A = window.sapataoAuth = {
    sha256: sha256, chave: CHAVE, app: APP,
    verif: verif, confere: confere, defineSenha: defineSenha, senhaProblema: senhaProblema, senhaMin: SENHA_MIN,
    usuarios: usuariosLocais(),
    user: null, pw: null,
    permDe: permDe,
    podeEditar: function (app) { return permDe(A.user, app || APP) === 'edita'; },
    temAcesso: function (app) { return permDe(A.user, app || APP) !== 'nao'; },
    /* compat com código antigo que lia .hash */
    get hash() { return verif(A.user); }
  };
  window.sapataoSair = function () {
    if (MODO_SERVIDOR) {
      try { fetch(API_SITE + 'sair', { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(function () {}); } catch (e) {}
      try { localStorage.removeItem(LS_LEMBRAR); } catch (e) {}
    }
    try { sessionStorage.removeItem(CHAVE); } catch (e) {}
    try { localStorage.removeItem(CHAVE); } catch (e) {}
    /* a chave de publicação e a chave dos dados saem do aparelho junto com a
       sessão: a próxima entrada as recebe de novo pelo envelope (com a senha) */
    [LS_TOKEN, 'sapatao-dek-v1'].forEach(function (k) {
      try { localStorage.removeItem(k); } catch (e) {}
      try { sessionStorage.removeItem(k); } catch (e) {}
    });
    /* solta as cópias locais do conteúdo: a próxima entrada baixa tudo fresco */
    try { ['sapatao-conteudo-roadmap-v1', 'sapatao-conteudo-pe-v1', 'sapatao-conteudo-operacional-v1', 'sapatao-conteudo-operacional-hist-v1', 'sapatao-fluxo-v1', 'sapatao-negociacao-v1', 'sapatao-mercado-v1', 'sapatao-dre-v1'].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
    /* aproveita a saída para rebuscar os arquivos do app direto da rede
       (atualiza o cache do navegador) e conferir se há sw.js novo — assim a
       próxima carga já vem com a última versão publicada do site */
    var base = '';
    try { var sc = document.querySelector('script[src*="auth.js"]'); if (sc) base = sc.src.replace(/roadmap\/auth\.js.*$/, ''); } catch (e) {}
    var alvos = ['', 'tema.css', 'roadmap/auth.js', 'roadmap/guia.html', 'estrategia/', 'configuracoes/', 'fluxo/', 'negociacao/', 'mercado/', 'dre/', 'dre/dre.js', 'dre/dre-xlsx.js', 'painel-operacional.html', 'painel-operacional.js'];
    var refresca = base
      ? Promise.all(alvos.map(function (u) { return fetch(base + u, { cache: 'reload' }).catch(function () {}); }))
      : Promise.resolve();
    try { if (navigator.serviceWorker) navigator.serviceWorker.getRegistration(base || undefined).then(function (r) { if (r) r.update(); }).catch(function () {}); } catch (e) {}
    var foi = false;
    function vai() { if (foi) return; foi = true; location.reload(); }
    refresca.then(vai, vai);
    setTimeout(vai, 2500); /* rede lenta não prende o Sair */
  };

  function escH(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  var chaveConferida = false;
  function anuncia() {
    try { document.dispatchEvent(new CustomEvent('sapatao-auth', { detail: { user: A.user } })); } catch (e) {}
    /* chave dos dados trocada pelo admin: o aparelho larga a antiga; o
       painel recarrega uma vez e mostra o aviso para entrar de novo */
    if (A.user && !chaveConferida && window.sapataoCofre && window.sapataoCofre.dek()) {
      chaveConferida = true;
      window.sapataoCofre.confereChave().then(function (vale) {
        if (vale !== false || APP === 'central' || APP === 'config') return;
        try { if (sessionStorage.getItem('sapatao-chave-recarregou')) return; sessionStorage.setItem('sapatao-chave-recarregou', '1'); } catch (e) { return; }
        location.reload();
      });
    }
  }

  function bloqueiaSemAcesso() {
    if (document.querySelector('.sptx-gate')) return; /* já está na tela — não duplica nem pisca */
    garanteEstilo();
    document.documentElement.classList.add('sptx-lock');
    var d = document.createElement('div');
    d.className = 'sptx-gate';
    d.innerHTML = '<div class="sptx-card"><div class="sptx-eyebrow">Estação Sapatão</div>'
      + '<h1 class="sptx-titulo">Sem <i>acesso</i></h1>'
      + '<p class="sptx-sub">O usuário <b>' + escH(A.user ? A.user.nome : '') + '</b> não tem acesso a este painel. Fale com o administrador para liberar a permissão.</p>'
      + '<button type="button" class="sptx-btn" onclick="location.href=\'../index.html\'">&#8592; Voltar à página inicial</button>'
      + '<button type="button" class="sptx-btn" style="background:none;color:#5F6C7B;margin-top:8px;box-shadow:none" onclick="window.sapataoSair()">Entrar com outro usuário</button></div>';
    function poe() { document.body.appendChild(d); }
    if (document.body) poe(); else document.addEventListener('DOMContentLoaded', poe);
  }

  /* senha criada ou redefinida pelo administrador: a pessoa troca por uma
     dela antes de abrir qualquer painel (só as Configurações ficam abertas) */
  function precisaTrocar(u) { return !!(u && u.trocar && APP !== 'config'); }
  function bloqueiaTrocaSenha() {
    if (document.querySelector('.sptx-gate')) return;
    garanteEstilo();
    document.documentElement.classList.add('sptx-lock');
    var base = '';
    try { var sc = document.querySelector('script[src*="auth.js"]'); if (sc) base = sc.src.replace(/roadmap\/auth\.js.*$/, ''); } catch (e) {}
    var d = document.createElement('div');
    d.className = 'sptx-gate';
    d.innerHTML = '<div class="sptx-card"><div class="sptx-eyebrow">Estação Sapatão</div>'
      + '<h1 class="sptx-titulo">Crie a sua <i>senha</i></h1>'
      + '<p class="sptx-sub">A senha atual foi definida pelo administrador. Antes de abrir os painéis, troque por uma senha só sua, com pelo menos ' + SENHA_MIN + ' caracteres.</p>'
      + '<button type="button" class="sptx-btn" onclick="location.href=\'' + base + 'configuracoes/#minha-senha\'">Trocar a minha senha</button>'
      + '<button type="button" class="sptx-btn" style="background:none;color:#5F6C7B;margin-top:8px;box-shadow:none" onclick="window.sapataoSair()">Sair</button></div>';
    function poe() { document.body.appendChild(d); }
    if (document.body) poe(); else document.addEventListener('DOMContentLoaded', poe);
  }
  A.precisaTrocar = function () { return !!(A.user && A.user.trocar); };
  A.modoServidor = MODO_SERVIDOR;
  A.api = API_SITE;

  /* ---------- cofre da chave de publicação (compartilhado entre os painéis) ----------
     roadmap/chave.enc.json v2: {v:2, envelopes:{usuarioId:{i,salt,iv,ct}}} — o token
     criptografado com a senha de cada usuário (AES-GCM, PBKDF2 600k; sem i = 310k).
     Compatível com o formato v1 (um único envelope na raiz). */
  function b64bytes(u8) { var s = ''; u8.forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s); }
  function bytesB64(b64) { return Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); }); }
  function b64enc(str) { return btoa(unescape(encodeURIComponent(str))); }
  function b64dec(str) { return decodeURIComponent(escape(atob(str.replace(/\s/g, '')))); }
  /* envelopes novos gravam as iterações (i: 600 mil); os antigos, sem o
     campo, foram fechados com 310 mil e continuam abrindo */
  var ENV_IT = 600000, ENV_IT_ANTIGO = 310000;
  function kdf(pw, saltU8, it) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey'])
      .then(function (base) {
        return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: saltU8, iterations: it }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      });
  }
  function abreEnvelope(env, pw) {
    return kdf(pw, bytesB64(env.salt), env.i || ENV_IT_ANTIGO).then(function (key) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytesB64(env.iv) }, key, bytesB64(env.ct));
    }).then(function (pt) { return new TextDecoder().decode(pt); });
  }
  function fechaEnvelope(token, pw) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    return kdf(pw, salt, ENV_IT).then(function (key) {
      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(token));
    }).then(function (ct) { return { i: ENV_IT, salt: b64bytes(salt), iv: b64bytes(iv), ct: b64bytes(new Uint8Array(ct)) }; });
  }
  var KEY_URL = API_BASE + 'roadmap/chave.enc.json';
  var C = window.sapataoChave = {
    ls: LS_TOKEN,
    token: function () { return MODO_SERVIDOR ? (A.user ? 'sessao' : '') : leGuardado(LS_TOKEN); },
    grava: function (t) { if (!MODO_SERVIDOR) guarda(LS_TOKEN, t); else guarda(LS_TOKEN, ''); },
    /* baixa e abre o envelope do usuário logado (quando falta a chave de
       publicação OU a chave dos dados — um token velho no aparelho não pode
       impedir a recuperação: o envelope traz o token atual e a DEK juntos) */
    busca: function () {
      if (!A.user || !A.pw || !window.crypto || !crypto.subtle) return Promise.resolve(false);
      if (C.token() && window.sapataoCofre.dek()) return Promise.resolve(false); /* já tem tudo */
      /* a API do GitHub sem token aceita poucas leituras por hora POR REDE (o escritório inteiro
         divide a cota): se ela recusar, o cofre é lido pelo endereço de arquivos, que não tem essa cota */
      var leCofre = function () {
        return fetch(KEY_URL + '?ref=main&t=' + Date.now(), { headers: { 'Accept': 'application/vnd.github+json' }, cache: 'no-store' })
          .then(function (r) { if (!r.ok) throw 0; return r.json(); })
          .then(function (j) { return JSON.parse(b64dec(j.content)); })
          .catch(function () {
            return fetch(RAW_BASE + 'roadmap/chave.enc.json?t=' + Date.now(), { cache: 'no-store' })
              .then(function (r) { if (!r.ok) throw 0; return r.json(); });
          });
      };
      return leCofre()
        .then(function (doc) {
          var envs = [];
          if (doc.v === 2 && doc.envelopes) {
            if (doc.envelopes[A.user.id]) envs.push(doc.envelopes[A.user.id]);
            if (doc.envelopes._antiga) envs.push(doc.envelopes._antiga);
          } else if (doc.ct) envs.push(doc); /* formato v1 */
          var tenta = function (i) {
            if (i >= envs.length) return false;
            return abreEnvelope(envs[i], A.pw).then(function (t) {
              if (!t) return tenta(i + 1);
              var p = null; try { p = JSON.parse(t); } catch (e) {}
              if (p && (p.t || p.k)) { if (p.t) C.grava(p.t); if (p.k) window.sapataoCofre.gravaDek(p.k); }
              else C.grava(t);
              /* envelope antigo sem a DEK: tenta o canal reserva com o token
                 recém-recebido (dek.enc.json embrulhado pelo token) */
              if (!window.sapataoCofre.dek()) return window.sapataoCofre.baixaDekPeloToken().then(function () { return true; });
              return true;
            }).catch(function () { return tenta(i + 1); });
          };
          return tenta(0);
        })
        /* o envelope pode ainda trazer a chave antiga (senha não redefinida
           depois da troca): nesse caso ela não fica no aparelho */
        .then(function (r) { return window.sapataoCofre.confereChave().then(function () { return r; }); })
        .catch(function () { return false; });
    },
    /* garante que o envelope do usuário logado existe na nuvem (v2),
       preservando os envelopes dos outros usuários */
    garante: function () {
      if (!A.user || !A.pw) return Promise.resolve(false);
      return C.garantePara(A.user.id, A.pw);
    },
    /* tira do cofre os envelopes de quem saiu (usuário desativado ou
       excluído): sem envelope, a senha antiga não abre mais nada */
    removeEnvelopes: function (ids) {
      var token = C.token();
      if (!token || !ids || !ids.length) return Promise.resolve(false);
      var h = { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' };
      return fetch(KEY_URL + '?ref=main&t=' + Date.now(), { headers: h, cache: 'no-store' })
        .then(function (g) { if (!g.ok) throw 0; return g.json(); })
        .then(function (j) {
          var doc = JSON.parse(b64dec(j.content));
          if (!(doc.v === 2 && doc.envelopes)) return false;
          var mudou = false;
          ids.forEach(function (id) { if (doc.envelopes[id]) { delete doc.envelopes[id]; mudou = true; } });
          if (!mudou) return true;
          var body = { message: 'chore: remove do cofre a chave de usuários desativados (via Configurações)', branch: 'main', sha: j.sha,
            content: b64enc(JSON.stringify({ v: 2, envelopes: doc.envelopes }, null, 2)) };
          return fetch(KEY_URL, { method: 'PUT', headers: h, body: JSON.stringify(body) }).then(function (r) { return r.ok; });
        }).catch(function () { return false; });
    },
    /* grava o envelope de QUALQUER usuário (o admin usa ao criar um usuário
       ou redefinir a senha dele — a chave chega sozinha nos aparelhos da pessoa) */
    garantePara: function (userId, pw) {
      var token = C.token();
      if (!token || !userId || !pw || !window.crypto || !crypto.subtle) return Promise.resolve(false);
      var h = { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' };
      var sha = null, envelopes = {};
      return fetch(KEY_URL + '?ref=main&t=' + Date.now(), { headers: h, cache: 'no-store' })
        .then(function (g) { if (!g.ok) throw 0; return g.json(); })
        .then(function (j) {
          sha = j.sha;
          var doc = JSON.parse(b64dec(j.content));
          if (doc.v === 2 && doc.envelopes) envelopes = doc.envelopes;
          else if (doc.ct) {
            /* migra o v1: se a senha atual abre, o envelope é deste usuário;
               senão preserva como _antiga para não perder ninguém */
            return abreEnvelope(doc, pw).then(function () { /* é nosso: será reescrito */ })
              .catch(function () { envelopes._antiga = { salt: doc.salt, iv: doc.iv, ct: doc.ct }; });
          }
        })
        .catch(function () { /* arquivo ainda não existe */ })
        .then(function () {
          if (envelopes[userId]) {
            /* já existe: confere se a senha abre e se o conteúdo está atual */
            return abreEnvelope(envelopes[userId], pw).then(function (t) {
              var p = null; try { p = JSON.parse(t); } catch (e) { p = { t: t }; }
              var dek = window.sapataoCofre.dek();
              return ((MODO_SERVIDOR ? !p.t : p.t === token) && (!dek || p.k === dek)) ? 'ok' : 'regrava';
            }).catch(function () { return 'regrava'; });
          }
          return 'regrava';
        })
        .then(function (st) {
          if (st === 'ok') return true;
          /* no modo servidor o envelope guarda só a chave dos dados: o token do GitHub não sai do servidor */
          var carga = MODO_SERVIDOR ? {} : { t: token };
          if (window.sapataoCofre.dek()) carga.k = window.sapataoCofre.dek();
          return fechaEnvelope(JSON.stringify(carga), pw).then(function (env) {
            envelopes[userId] = env;
            var body = {
              message: 'chore: guarda a chave de publicação criptografada (nuvem)', branch: 'main',
              content: b64enc(JSON.stringify({ v: 2, envelopes: envelopes }, null, 2))
            };
            if (sha) body.sha = sha;
            return fetch(KEY_URL, { method: 'PUT', headers: h, body: JSON.stringify(body) }).then(function (r) { return r.ok; });
          });
        }).catch(function () { return false; });
    }
  };

  /* ---------- cofre dos DADOS (criptografia de ponta a ponta) ----------
     Os arquivos sensíveis do site ficam cifrados (AES-256-GCM) com uma
     chave de dados (DEK) aleatória. A DEK viaja: (a) dentro do envelope
     de cada usuário ({t: token, k: dek}, aberto pela senha) e (b) em
     roadmap/dek.enc.json, embrulhada pela própria chave de publicação —
     assim qualquer aparelho autorizado destrava. Sem usuário e senha
     válidos, os arquivos são ilegíveis. */
  var LS_DEK = 'sapatao-dek-v1';
  var DEK_URL = API_BASE + 'roadmap/dek.enc.json';
  var KID_URL = API_BASE + 'roadmap/chave-id.json';
  var kidRemotoP = null;
  var CACHES_CONTEUDO = ['sapatao-conteudo-roadmap-v1', 'sapatao-conteudo-pe-v1', 'sapatao-conteudo-operacional-v1', 'sapatao-conteudo-operacional-hist-v1', 'sapatao-fluxo-v1', 'sapatao-negociacao-v1', 'sapatao-mercado-v1', 'sapatao-dre-v1'];
  var K = window.sapataoCofre = {
    ls: LS_DEK,
    dek: function () { return leGuardado(LS_DEK); },
    gravaDek: function (d) { guarda(LS_DEK, d); },
    gera: function () { return b64bytes(crypto.getRandomValues(new Uint8Array(32))); },
    chaveAes: function () { return crypto.subtle.importKey('raw', bytesB64(K.dek()), 'AES-GCM', false, ['encrypt', 'decrypt']); },
    /* objeto → {enc:1, iv, ct} */
    cifra: function (obj) {
      var iv = crypto.getRandomValues(new Uint8Array(12));
      return K.confereChave().then(function (vale) {
        if (!vale) throw new Error('a chave dos dados deste aparelho é antiga — saia e entre de novo');
        return K.chaveAes();
      }).then(function (key) {
        return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
      }).then(function (ct) { return { enc: 1, iv: b64bytes(iv), ct: b64bytes(new Uint8Array(ct)) }; });
    },
    /* {enc:1,...} → objeto (null se não abrir); documento aberto passa direto */
    decifra: function (doc) {
      if (!doc || doc.enc !== 1) return Promise.resolve(doc);
      if (!K.dek()) return Promise.resolve(null);
      return K.chaveAes().then(function (key) {
        return crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytesB64(doc.iv) }, key, bytesB64(doc.ct));
      }).then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); })
        .catch(function () { return null; });
    },
    /* canal reserva: DEK embrulhada pela chave de publicação */
    baixaDekPeloToken: function () {
      var token = C.token();
      if (K.dek() || !token) return Promise.resolve(!!K.dek());
      return fetch(DEK_URL + '?ref=main&t=' + Date.now(), { headers: { 'Accept': 'application/vnd.github+json' }, cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw 0; return r.json(); })
        .then(function (j) { return abreEnvelope(JSON.parse(b64dec(j.content)), token); })
        .then(function (d) { if (d) { K.gravaDek(d); return true; } return false; })
        .catch(function () { return false; });
    },
    /* canal reserva desligado: quem tivesse a chave de publicação tirava
       daqui a chave dos dados. A troca de chave apaga o arquivo; a leitura
       acima continua só para aparelhos antigos durante a transição. */
    publicaDekPeloToken: function () { return Promise.resolve(false); },

    /* ---- identificador público da chave (roadmap/chave-id.json) ----
       resumo SHA-256 truncado: diz qual chave vale, sem abrir nada. Com a
       chave trocada, o aparelho que ainda tem a antiga a descarta e nenhuma
       gravação sai cifrada com ela. Mesmo cálculo de scripts/chave-id.mjs. */
    kidDe: function (b64) {
      return crypto.subtle.digest('SHA-256', new TextEncoder().encode('sapatao-kid-v1:' + b64))
        .then(function (d) { return b64bytes(new Uint8Array(d).slice(0, 9)); });
    },
    kidRemoto: function (forca) {
      if (kidRemotoP && !forca) return kidRemotoP;
      var hd = { 'Accept': 'application/vnd.github+json' };
      if (C.token()) hd['Authorization'] = 'Bearer ' + C.token();
      kidRemotoP = fetch(KID_URL + '?ref=main&t=' + Date.now(), { headers: hd, cache: 'no-store' })
        .then(function (r) {
          if (r.status === 404) return '';
          if (!r.ok) throw 0;
          return r.json().then(function (j) { var d = JSON.parse(b64dec(j.content)); return (d && d.kid) || ''; });
        })
        .catch(function () {
          /* API fora (limite, rede): tenta o raw; sem resposta, não bloqueia nada */
          return fetch(RAW_BASE + 'roadmap/chave-id.json?t=' + Date.now(), { cache: 'no-store' })
            .then(function (r) { if (r.status === 404) return ''; if (!r.ok) throw 0; return r.json(); })
            .then(function (d) { return typeof d === 'string' ? d : ((d && d.kid) || ''); })
            .catch(function () { return null; });
        });
      return kidRemotoP;
    },
    /* true = chave local vale (ou não dá para saber); false = era antiga e saiu do aparelho */
    confereChave: function () {
      var local = K.dek();
      if (!local || !window.crypto || !crypto.subtle) return Promise.resolve(true);
      return K.kidRemoto().then(function (kr) {
        if (!kr) return true;
        return K.kidDe(local).then(function (kl) {
          if (kl === kr) return true;
          K.gravaDek('');
          try { CACHES_CONTEUDO.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
          return false;
        });
      });
    },

    /* ---- TROCA DA CHAVE DOS DADOS (admin, pelas Configurações) ----
       Gera uma chave nova, abre cada arquivo cifrado do repositório com a
       antiga e fecha com a nova, num ÚNICO commit (nenhum aparelho vê metade
       trocada). O cofre de envelopes recomeça só com o admin: os outros
       recebem a chave nova quando o admin redefinir a senha de cada um.
       o = { senha: senha do admin, token: chave de publicação a usar (a nova,
       de preferência), progresso: function(texto) }. Devolve {dek, arquivos}. */
    trocaChave: function (o) {
      o = o || {};
      var diz = o.progresso || function () {};
      var token = MODO_SERVIDOR ? 'sessao' : (o.token || C.token() || '').trim();
      if (!A.user || !A.user.admin) return Promise.reject(new Error('só o administrador troca a chave'));
      if (!token) return Promise.reject(new Error('falta a chave de publicação'));
      if (!K.dek()) return Promise.reject(new Error('este aparelho não tem a chave atual dos dados'));
      var h = { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' };
      var GIT = 'https://api.github.com/repos/samuelfelipe-sketch/painel-estacao-operacional/git/';
      function api(caminho, opts) {
        opts = opts || {};
        return fetch(GIT + caminho, { method: opts.method || 'GET', headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined, cache: 'no-store' })
          .then(function (r) {
            if (r.status === 401 || r.status === 403) throw new Error('a chave de publicação não tem permissão (confira o token)');
            if (!r.ok) { var e = new Error('GitHub respondeu ' + r.status + ' em ' + caminho.split('/')[0]); e.status = r.status; throw e; }
            return r.json();
          });
      }
      function textoDoBlob(b64) {
        var bin = atob(b64.replace(/\s/g, ''));
        var u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return new TextDecoder().decode(u8);
      }
      var novaRaw = crypto.getRandomValues(new Uint8Array(32)), novaB64 = b64bytes(novaRaw);
      var chaveVelha, chaveNova;
      function rodada(tentativa) {
        var base, arvore, entradas = [], n = 0;
        diz('Lendo o estado atual do repositório…');
        return api('ref/heads/main').then(function (ref) { base = ref.object.sha; return api('commits/' + base); })
          .then(function (cm) { arvore = cm.tree.sha; return api('trees/' + arvore + '?recursive=1'); })
          .then(function (tr) {
            if (tr.truncated) throw new Error('a lista de arquivos veio incompleta');
            var cands = tr.tree.filter(function (t) {
              return t.type === 'blob' && /\.json$/.test(t.path) && !/^fluxo-pessoal\//.test(t.path) && !/^\.github\//.test(t.path);
            });
            var temReserva = tr.tree.some(function (t) { return t.path === 'roadmap/dek.enc.json'; });
            var seq = Promise.resolve();
            cands.forEach(function (t) {
              seq = seq.then(function () {
                return api('blobs/' + t.sha).then(function (b) {
                  var txt = textoDoBlob(b.content), doc = null;
                  try { doc = JSON.parse(txt); } catch (e) { return; }
                  if (!doc || doc.enc !== 1 || !doc.iv || !doc.ct) return;
                  diz('Recifrando ' + t.path + '…');
                  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytesB64(doc.iv) }, chaveVelha, bytesB64(doc.ct))
                    .catch(function () { throw new Error('a chave atual não abre ' + t.path + ' — nada foi trocado'); })
                    .then(function (pt) {
                      var iv = crypto.getRandomValues(new Uint8Array(12));
                      return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, chaveNova, pt).then(function (ct) {
                        var saida = JSON.stringify({ enc: 1, iv: b64bytes(iv), ct: b64bytes(new Uint8Array(ct)) });
                        entradas.push({ path: t.path, mode: '100644', type: 'blob', content: saida + (/\n$/.test(txt) ? '\n' : '') });
                        n++;
                      });
                    });
                });
              });
            });
            return seq.then(function () {
              if (!n) throw new Error('nenhum arquivo cifrado encontrado');
              return K.kidDe(novaB64);
            }).then(function (kid) {
              entradas.push({ path: 'roadmap/chave-id.json', mode: '100644', type: 'blob', content: JSON.stringify({ v: 1, kid: kid, em: new Date().toISOString().slice(0, 10) }) + '\n' });
              return fechaEnvelope(JSON.stringify(MODO_SERVIDOR ? { k: novaB64 } : { t: token, k: novaB64 }), o.senha);
            }).then(function (env) {
              var envs = {}; envs[A.user.id] = env;
              entradas.push({ path: 'roadmap/chave.enc.json', mode: '100644', type: 'blob', content: JSON.stringify({ v: 2, envelopes: envs }, null, 2) });
              if (temReserva) entradas.push({ path: 'roadmap/dek.enc.json', mode: '100644', type: 'blob', sha: null });
              diz('Gravando ' + n + ' arquivos num único commit…');
              return api('trees', { method: 'POST', body: { base_tree: arvore, tree: entradas } });
            }).then(function (nt) {
              return api('commits', { method: 'POST', body: { message: 'chore: troca a chave dos dados (' + n + ' arquivos recifrados, via Configurações)', tree: nt.sha, parents: [base] } });
            }).then(function (nc) {
              return api('refs/heads/main', { method: 'PATCH', body: { sha: nc.sha, force: false } });
            });
          })
          .catch(function (e) {
            /* alguém gravou no meio do caminho (o site ou uma rotina): refaz do zero */
            if (e && (e.status === 422 || e.status === 409) && tentativa < 3) { diz('O repositório mudou durante a troca — refazendo…'); entradas = []; return rodada(tentativa + 1); }
            throw e;
          })
          .then(function () { return n; });
      }
      /* no modo servidor o aparelho não tem o verificador da senha: a prova é
         abrir o próprio envelope do cofre com ela */
      var confereSenha = MODO_SERVIDOR
        ? fetch(KEY_URL + '?ref=main&t=' + Date.now(), { headers: { 'Accept': 'application/vnd.github+json' }, cache: 'no-store' })
            .then(function (r) { if (!r.ok) throw 0; return r.json(); })
            .then(function (j) { var d = JSON.parse(b64dec(j.content)); return abreEnvelope(d.envelopes[A.user.id], o.senha); })
            .then(function () { return true; }, function () { return false; })
        : confere(A.user, o.senha);
      return confereSenha.then(function (ok) {
        if (!ok) throw new Error('a sua senha não confere');
        return Promise.all([K.chaveAes(), crypto.subtle.importKey('raw', novaRaw, 'AES-GCM', false, ['encrypt', 'decrypt'])]);
      }).then(function (ks) { chaveVelha = ks[0]; chaveNova = ks[1]; return rodada(1); })
        .then(function (n) {
          K.gravaDek(novaB64);
          C.grava(token);
          kidRemotoP = null;
          try { CACHES_CONTEUDO.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
          return { dek: novaB64, arquivos: n };
        });
    }
  };

  function garanteEstilo() {
    if (document.getElementById('sptx-estilo')) return;
    var estilo = document.createElement('style');
    estilo.id = 'sptx-estilo';
    estilo.textContent = SPTX_CSS;
    (document.head || document.documentElement).appendChild(estilo);
  }
  var SPTX_CSS =
    'html.sptx-lock body{overflow:hidden}' +
    'html.sptx-lock body>*:not(.sptx-gate){display:none!important}' +
    '.sptx-gate{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:22px;background:#F4F6F9;font-family:"Archivo",-apple-system,sans-serif}' +
    '.sptx-card{background:#fff;border:1px solid #EBEEF3;border-radius:18px;padding:36px 30px 30px;width:100%;max-width:390px;box-shadow:0 1px 2px rgba(16,24,40,.06),0 8px 28px rgba(16,24,40,.08)}' +
    '.sptx-eyebrow{font-family:"IBM Plex Mono",monospace;font-size:10.5px;letter-spacing:.22em;text-transform:uppercase;color:#5F6C7B;margin-bottom:10px}' +
    '.sptx-titulo{font-family:"Archivo",-apple-system,sans-serif;font-weight:800;letter-spacing:-.01em;font-size:29px;line-height:1.1;color:#16211C;margin:0 0 6px}' +
    '.sptx-titulo i{color:#EC6C22;font-style:normal}' +
    '.sptx-sub{font-size:13.5px;color:#5F6C7B;margin:0 0 18px}' +
    '.sptx-faixa{height:1px;background:#E4E9F0;margin:0 0 22px}' +
    '.sptx-gate label.sptx-l{display:block;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#5F6C7B;margin-bottom:6px}' +
    '.sptx-gate input[type=password],.sptx-gate input[type=text]{width:100%;box-sizing:border-box;font-family:inherit;font-size:16px;padding:12px 14px;border:1px solid #E4E9F0;border-radius:12px;color:#16211C;outline:none;background:#fff}' +
    '.sptx-gate input[type=password]:focus,.sptx-gate input[type=text]:focus{border-color:#EC6C22}' +
    '.sptx-campo{margin-bottom:14px}' +
    '.sptx-erro{display:none;color:#8C1D18;background:#F9DEDC;border:1px solid #E8B3AE;border-radius:10px;font-size:13px;padding:8px 12px;margin-top:10px}' +
    '.sptx-erro.on{display:block}' +
    '.sptx-lembrar{display:flex;align-items:center;gap:8px;font-size:13px;color:#5F6C7B;margin:14px 0 18px;cursor:pointer}' +
    '.sptx-lembrar input{accent-color:#004438;width:16px;height:16px}' +
    '.sptx-btn{width:100%;font-family:inherit;font-size:15px;font-weight:700;color:#fff;background:#004438;border:none;border-radius:12px;padding:13px;cursor:pointer;transition:background .15s;box-shadow:0 1px 2px rgba(16,24,40,.08)}' +
    '.sptx-btn:hover{background:#00352C}' +
    '.sptx-rodape{font-size:11.5px;color:#5F6C7B;text-align:center;margin-top:16px}' +
    '@keyframes sptxShake{0%,100%{transform:translateX(0)}20%,60%{transform:translateX(-7px)}40%,80%{transform:translateX(7px)}}' +
    '.sptx-card.shake{animation:sptxShake .35s}';

  /* ---------- fluxo de entrada ---------- */
  if (MODO_SERVIDOR) { fluxoServidor(); return; }
  var s = leSessao();
  /* login programático (usado pelo campo de login da central) */
  A.login = function (usuarioDig, senha, lembrar) {
    var dig = normUser(usuarioDig);
    if (!dig || !senha) return Promise.resolve(null);
    /* acha pelo nome e confere a senha (PBKDF2 — leva uma fração de segundo) */
    function bate(lista) {
      var cands = lista.filter(function (u) { return u.ativo !== false && (normUser(u.nome) === dig || normUser(u.id) === dig); });
      var i = 0;
      function prox() {
        if (i >= cands.length) return Promise.resolve(null);
        var u = cands[i++];
        return confere(u, senha).then(function (ok) { return ok ? u : prox(); });
      }
      return prox();
    }
    function fim(u) {
      if (!u) return null;
      gravaSessao(u, verif(u), lembrar === true);
      A.user = u; A.pw = senha;
      anuncia();
      try { document.dispatchEvent(new CustomEvent('sapatao-login')); } catch (e) {}
      return u;
    }
    return bate(A.usuarios).then(function (u) {
      if (u) return fim(u);
      return usuariosFrescos().then(function (l) { A.usuarios = l; return bate(l).then(fim); }).catch(function () { return null; });
    });
  };
  if (APP === 'central') {
    /* a central é aberta: nunca trava; só resolve a sessão, se houver */
    if (s) {
      var uc = null;
      if (s.u) { A.usuarios.forEach(function (x) { if (x.id === s.u && verif(x) === s.h && x.ativo !== false) uc = x; }); }
      if (!uc) uc = achaPorHash(A.usuarios, s.h);
      if (uc) {
        A.user = uc; anuncia();
        usuariosFrescos().then(function (lista) {
          A.usuarios = lista;
          var v2 = null;
          lista.forEach(function (x) { if (verif(x) === s.h && x.ativo !== false) v2 = x; });
          A.user = v2; anuncia();
        }).catch(function () {});
      } else {
        /* a sessão não bate com o cache local (senha trocada há pouco,
           aparelho sem cache): confere a lista fresca antes de desistir */
        usuariosFrescos().then(function (lista) {
          A.usuarios = lista;
          var v2 = null;
          lista.forEach(function (x) { if (verif(x) === s.h && x.ativo !== false) v2 = x; });
          if (v2) { A.user = v2; anuncia(); }
        }).catch(function () {});
      }
    }
    return;
  }
  if (s) {
    var u = null;
    if (s.u) { A.usuarios.forEach(function (x) { if (x.id === s.u && verif(x) === s.h && x.ativo !== false) u = x; }); }
    if (!u) u = achaPorHash(A.usuarios, s.h);
    if (u) {
      A.user = u;
      /* revalida em segundo plano contra a lista fresca (senha trocada,
         usuário desativado, permissão alterada) */
      usuariosFrescos().then(function (lista) {
        A.usuarios = lista;
        var v = null;
        lista.forEach(function (x) { if (verif(x) === s.h && x.ativo !== false) v = x; });
        if (!v) { window.sapataoSair(); return; }
        A.user = v;
        /* sem permissão confirmada na lista fresca: se a tela "Sem acesso" já
           está no ar, fica como está (recarregar aqui fazia a tela piscar em
           loop); se a página estava aberta (acesso revogado agora), recarrega
           uma única vez para limpar o conteúdo — na volta o cache já vem
           atualizado e a tela trava antes de qualquer conteúdo entrar */
        if (!A.temAcesso(APP) || precisaTrocar(v)) {
          if (document.querySelector('.sptx-gate')) return;
          location.reload(); return;
        }
        /* tinha caído na tela "Sem acesso" pelo cache, mas a permissão acabou
           de ser liberada: um único reload destrava (sem loop — na volta há acesso) */
        if (document.querySelector('.sptx-gate')) { location.reload(); return; }
        anuncia();
      }).catch(function () {});
      if (!A.temAcesso(APP)) { bloqueiaSemAcesso(); return; }
      if (precisaTrocar(u)) { bloqueiaTrocaSenha(); return; }
      anuncia();
      return; /* sessão válida — libera a página */
    }
    /* sessão não bate com ninguém do cache: revalida contra a lista fresca
       antes de pedir senha (pode ser troca recente) */
  }


  /* O login agora acontece só na CENTRAL DE ACESSOS.
     Sem sessão válida aqui, a página manda para lá. */
  function vaiParaCentral() { location.replace(MODO_SERVIDOR ? RAIZ_SITE + 'index.html' : '../index.html'); }
  if (s) {
    /* a sessão não bateu com o cache local: confere a lista fresca
       (senha trocada há pouco / usuário novo) antes de redirecionar */
    garanteEstilo();
    document.documentElement.classList.add('sptx-lock');
    usuariosFrescos().then(function (lista) {
      A.usuarios = lista;
      var v = null;
      lista.forEach(function (x) { if (verif(x) === s.h && x.ativo !== false) v = x; });
      if (!v) { vaiParaCentral(); return; }
      A.user = v;
      if (!A.temAcesso(APP)) { document.documentElement.classList.remove('sptx-lock'); bloqueiaSemAcesso(); return; }
      document.documentElement.classList.remove('sptx-lock');
      if (precisaTrocar(v)) { bloqueiaTrocaSenha(); return; }
      anuncia();
      try { document.dispatchEvent(new CustomEvent('sapatao-login')); } catch (e) {}
    }).catch(function () { vaiParaCentral(); });
  } else {
    vaiParaCentral();
  }
  /* ---------- entrada no modo servidor ----------
     A sessão é o cookie HttpOnly; o navegador só pergunta ao servidor quem
     está logado (/api/eu). Nada de verificador de senha no aparelho. */
  function fluxoServidor() {
    A.login = function (usuarioDig, senha, lembrar) {
      A.ultimoErro = '';
      if (!usuarioDig || !senha) return Promise.resolve(null);
      return fetch(API_SITE + 'login', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: usuarioDig, senha: senha, lembrar: lembrar === true })
      }).then(function (r) {
        if (r.status === 429) { A.ultimoErro = 'Muitas tentativas erradas. Espere 15 minutos e tente de novo.'; return null; }
        if (!r.ok) return null;
        return r.json();
      }).then(function (j) {
        if (!j || !j.user) return null;
        try { if (lembrar === true) localStorage.setItem(LS_LEMBRAR, '1'); else localStorage.removeItem(LS_LEMBRAR); } catch (e) {}
        realocaChaves();
        try { sessionStorage.setItem(CHAVE, JSON.stringify({ u: j.user.id, servidor: 1 })); } catch (e) {}
        A.user = j.user; A.usuarios = [j.user]; A.pw = senha;
        anuncia();
        try { document.dispatchEvent(new CustomEvent('sapatao-login')); } catch (e) {}
        return j.user;
      }).catch(function () { A.ultimoErro = 'Sem conexão com o servidor do painel.'; return null; });
    };
    if (APP !== 'central') { garanteEstilo(); document.documentElement.classList.add('sptx-lock'); }
    fetch(API_SITE + 'eu', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { if (r.status === 401) return null; if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        if (!j || !j.user) {
          /* sem sessão no servidor: nenhuma chave fica no aparelho */
          [LS_TOKEN, 'sapatao-dek-v1'].forEach(function (k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (e) {} });
          try { CACHES_CONTEUDO.forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
          if (APP !== 'central') vaiParaCentral();
          return;
        }
        A.user = j.user; A.usuarios = [j.user];
        if (APP === 'central') { anuncia(); return; }
        document.documentElement.classList.remove('sptx-lock');
        if (!A.temAcesso(APP)) { bloqueiaSemAcesso(); return; }
        if (precisaTrocar(A.user)) { bloqueiaTrocaSenha(); return; }
        anuncia();
        try { document.dispatchEvent(new CustomEvent('sapatao-login')); } catch (e) {}
      })
      .catch(function () {
        if (APP === 'central') return;
        document.documentElement.classList.remove('sptx-lock');
        garanteEstilo();
        document.documentElement.classList.add('sptx-lock');
        var d = document.createElement('div');
        d.className = 'sptx-gate';
        d.innerHTML = '<div class="sptx-card"><div class="sptx-eyebrow">Estação Sapatão</div><h1 class="sptx-titulo">Sem <i>conexão</i></h1>'
          + '<p class="sptx-sub">Não consegui falar com o servidor do painel. Confira a internet e recarregue a página.</p>'
          + '<button type="button" class="sptx-btn" onclick="location.reload()">Tentar de novo</button></div>';
        function poe() { document.body.appendChild(d); }
        if (document.body) poe(); else document.addEventListener('DOMContentLoaded', poe);
      });
  }
})();
