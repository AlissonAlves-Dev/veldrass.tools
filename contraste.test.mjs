// Cores e ícones, lendo os arquivos de public/. O contraste de verdade, medido nos pixels, é o do
// ferramentas/conferir-acessibilidade.mjs, que precisa do Chrome; aqui fica o que dá para barrar no npm test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const publico = new URL('./public/', import.meta.url);
const ler = (nome) => readFileSync(new URL(nome, publico), 'utf8');
const arquivos = readdirSync(publico, { recursive: true }).map((nome) => nome.replaceAll('\\', '/')).filter((nome) => /\.(html|js|css)$/.test(nome));
const folhas = arquivos.filter((nome) => nome.endsWith('.css'));

// ---------- ícones ----------
// Emoji não vira ícone: cada sistema desenha o seu, na própria cor, e o leitor de tela lê o nome dele.
// Ficam os símbolos de texto (⚠ ★) e o sino do título da aba, onde não cabe SVG.
const SIMBOLOS = new Set(['⚠', '★', '©', '®', '™']);
const emojis = (texto) => [...texto.replaceAll('"🔔 BOSS!', '').matchAll(/\p{Extended_Pictographic}/gu)].map((achado) => achado[0]).filter((c) => !SIMBOLOS.has(c));

test('ícones: a busca por emoji acha o que deve', () => {
  assert.deepEqual(emojis('<summary>🔔 Alertas</summary> ⚙️ 🔒'), ['🔔', '⚙', '🔒']);
  assert.deepEqual(emojis('▲ 4% ▼ ⚠︎ ✓ ★★ ▸ return "🔔 BOSS! · Veldrass";'), []);
});

test('ícones: nenhum emoji de ícone em public/', () => {
  assert.deepEqual(arquivos.flatMap((nome) => emojis(ler(nome)).map((c) => `${nome}: ${c}`)), []);
});

test('ícones: todo SVG .ico é de 24x24 e fica fora do leitor de tela', () => {
  let total = 0;
  for (const nome of arquivos.filter((n) => !n.endsWith('.css'))) {
    for (const [tag] of ler(nome).matchAll(/<svg class="ico"[^>]*>/g)) {
      total++;
      assert.equal(tag, '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">', nome);
    }
  }
  assert.ok(total >= 5, 'sino, engrenagem e cadeado');
});

// ---------- contraste ----------
// Para cada cor de texto, o fundo mais claro em que ela aparece, medido nos pixels (o script de acessibilidade mostra os
// de hoje, em "mais justos"). Cor que não está aqui é conferida contra o fundo mais claro de todos.
const FUNDO_DA_COR = {
  '#9aa8b6': '#3c392d', // --muted: rótulo no cartão do build ativo
  '#8795a3': '#1c2631', // --faint: dicas e rodapé
  '#8d9caa': '#151e2a', // nota da importação
  '#6f88a2': '#151e2a', // --wait: "Aguardando", no cartão do boss
  '#ef6a62': '#232626', // --battle
  '#d6aa55': '#2e2e28', // --gold
  '#141006': '#d6aa55' // texto escuro do botão principal, no tom mais escuro do dourado
};
const FUNDO_MAIS_CLARO = '#4d4735'; // etiqueta na linha dourada da Forja

const regras = folhas.flatMap((nome) => [...ler(nome).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(([, seletor, corpo]) => ({ nome, seletor: seletor.trim(), corpo })));
const declaracao = (corpo, propriedade) => new RegExp(`(?:^|;)\\s*${propriedade}:\\s*([^;]+)`).exec(corpo)?.[1].trim();

// Os valores que cada variável pode ter (--status-color muda com a fase do boss).
const variaveis = {};
for (const { corpo } of regras) for (const [, nome, valor] of corpo.matchAll(/(--[\w-]+):\s*([^;]+)/g)) (variaveis[nome] ||= new Set()).add(valor.trim());
const cores = (valor) => {
  const variavel = /^var\((--[\w-]+)(?:,\s*([^)]+))?\)$/.exec(valor || '');
  if (variavel) return [...(variaveis[variavel[1]] || [variavel[2]])].flatMap(cores);
  return /^#[0-9a-f]{6}$/i.test(valor) ? [valor] : [];
};

const luz = (hex) => [1, 3, 5].reduce((soma, i, n) => {
  const v = parseInt(hex.slice(i, i + 2), 16) / 255;
  return soma + [0.2126, 0.7152, 0.0722][n] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
}, 0);
const razao = (a, b) => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05);

test('contraste: a conta é a da WCAG', () => {
  assert.equal(razao('#000000', '#ffffff').toFixed(2), '21.00');
  assert.equal(razao('#757575', '#2c2d28').toFixed(2), '3.01'); // o cinza padrão do placeholder do Chrome, no build ativo
});

test('contraste: toda cor de texto do CSS passa de 4,5 no fundo em que fica', () => {
  const ruins = [];
  let pares = 0;
  for (const { nome, seletor, corpo } of regras) {
    const cor = declaracao(corpo, 'color');
    if (!cor || cor === 'inherit') continue;
    const textos = cores(cor);
    assert.ok(textos.length, `${nome}, ${seletor}: não sei ler a cor "${cor}"; use #rrggbb ou uma variável`);
    const proprio = cores(declaracao(corpo, 'background'));
    for (const texto of textos) for (const fundo of proprio.length ? proprio : [FUNDO_DA_COR[texto] || FUNDO_MAIS_CLARO]) {
      pares++;
      if (razao(texto, fundo) < 4.5) ruins.push(`${nome}, ${seletor}: ${texto} sobre ${fundo} = ${razao(texto, fundo).toFixed(2)}`);
    }
  }
  assert.deepEqual(ruins, []);
  assert.ok(pares > 100, 'a busca parou de achar as cores');
});

test('contraste: o texto de exemplo tem cor própria, e botão desligado não usa opacidade', () => {
  assert.ok(regras.some((r) => r.nome === 'styles.css' && r.seletor === '::placeholder' && declaracao(r.corpo, 'color') === 'var(--muted)'), 'sem isto o Chrome usa #757575');
  const desligados = regras.filter((r) => /(:disabled|\[disabled\]|aria-disabled)/.test(r.seletor) && !r.seletor.includes('input'));
  assert.ok(desligados.length);
  assert.deepEqual(desligados.filter((r) => declaracao(r.corpo, 'opacity') && declaracao(r.corpo, 'opacity') !== '1').map((r) => `${r.nome}, ${r.seletor}`), []);
});
