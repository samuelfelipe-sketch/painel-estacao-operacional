/* Publicação do painel DRE a partir da planilha "DRE Gerencial Grupo Sapatão".

   Faz o mesmo que o botão "Atualizar planilha" do painel (admin) faz no
   navegador: lê os valores já calculados do .xlsx (dre/dre-xlsx.js, o mesmo
   leitor), confere as somas e grava dre/dados.enc.json CIFRADO com a chave dos
   dados (SAPATAO_DEK do ambiente — nunca em argumento, log ou arquivo).

   Uso:
     node scripts/dre-importa.mjs publica --xlsx <fora-do-repo>/DRE.xlsx [--saida dre/dados.enc.json] [--mesmo-assim]
     node scripts/dre-importa.mjs confere --xlsx <fora-do-repo>/DRE.xlsx      (só confere, não grava)
     node scripts/dre-importa.mjs abre --para <pasta-fora-do-repo>            (decifra a versão no ar → dre.json)

   A planilha NUNCA entra no repositório (é dado de negócio em claro).
   Os logs dizem só abas, contagens e "ok"; nenhum valor. */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { resolve, join, basename } from 'path';
import { inflateRawSync, gzipSync, gunzipSync } from 'zlib';
import { chave, cifra, decifra, falha } from './vendas-lib.mjs';
import '../dre/dre-xlsx.js';

const X = globalThis.dreXlsx;
const args = process.argv.slice(2), modo = args[0];
function opt(nome, padrao) { const i = args.indexOf('--' + nome); return i >= 0 && args[i + 1] ? args[i + 1] : padrao; }

async function leModelo() {
  const arq = opt('xlsx'); if (!arq) falha('informe --xlsx <arquivo>.');
  const bytes = new Uint8Array(readFileSync(resolve(arq)));
  const pasta = await X.le(bytes, async b => new Uint8Array(inflateRawSync(b)));
  const M = X.monta(pasta, { arquivo: basename(arq) });
  const c = X.confere(M);
  console.log(`abas lidas: ${Object.keys(M.abas).length} de DRE/intercompany + ${Object.keys(M.bases).length} de base`);
  console.log(`conferência: ${c.batem} de ${c.contas} linhas de conta batem com a Base`);
  c.avisos.forEach(a => console.log('AVISO: ' + a));
  return { M, c };
}

if (modo === 'confere') {
  const { c } = await leModelo();
  console.log(c.ok ? 'ok' : 'há divergências (ver avisos)');
  process.exit(c.ok ? 0 : 2);
} else if (modo === 'publica') {
  const k = chave();
  const { M, c } = await leModelo();
  if (!c.ok && !args.includes('--mesmo-assim')) falha('a planilha não passou na conferência — corrija ou use --mesmo-assim.');
  const gz = gzipSync(Buffer.from(JSON.stringify(M), 'utf8')).toString('base64');
  const saida = resolve(opt('saida', 'dre/dados.enc.json'));
  writeFileSync(saida, JSON.stringify(cifra({ v: 1, em: M.em, gz }, k)));
  console.log('publicado (cifrado): ' + opt('saida', 'dre/dados.enc.json'));
} else if (modo === 'abre') {
  const para = opt('para'); if (!para) falha('informe --para <pasta fora do repositório>.');
  if (resolve(para).startsWith(resolve('.') + '/') || resolve(para) === resolve('.')) falha('a pasta de destino precisa ficar FORA do repositório.');
  const d = decifra(JSON.parse(readFileSync(resolve(opt('entrada', 'dre/dados.enc.json')), 'utf8')), chave());
  mkdirSync(resolve(para), { recursive: true });
  writeFileSync(join(resolve(para), 'dre.json'), gunzipSync(Buffer.from(d.gz, 'base64')));
  console.log('aberto em ' + join(para, 'dre.json'));
} else {
  falha('modo desconhecido — use publica, confere ou abre.');
}
