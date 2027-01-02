// Interface das dicas de pontos. Usa globais de data.js, calc-core.js e boss.js (ainda scripts comuns), foco.js e anuncio.js.
// O personagem vem do que foi salvo na calculadora; aqui se escolhe o nível, a caçada e a comida.

import { CALC_STORE, readStore, loadCharacter } from '../calculadora/salvo.js';
import { PONTOS, pontosOtimizar, pontosDegrau, pontosCurva, pontosMarcasRanking, pontosMarcasPlano, pontosPvp } from './pontos-core.js';

const $ = id => document.getElementById(id);
const hasCharacter = loadCharacter(readStore(CALC_STORE));
const salvo = { nivel: S.level, hunt: S.hunt, marcas: JSON.parse(JSON.stringify(S.A.marks)),
  atuais: ['A', 'B'].map(id => ({ id, nome: S[id].name || 'Build ' + id, aloc: { atk: S[id].atk, def: S[id].def, hp: S[id].hp, pas: S[id].pas } })) };
const form = { nivel: S.level, hunt: S.hunt, food: S.huntFood, stock: S.stock, orcamento: 900 };
let ocupado = false;

const pct = (v, d = 1) => (v > 0 ? '+' : '') + fmt(v, d) + '%';
const dif = (novo, base) => base ? (novo / base - 1) * 100 : 0;
const nomeAloc = a => [[a.atk, 'ataque'], [a.def, 'defesa'], [a.hp, 'vida'], [a.pas, 'passiva']].filter(([n]) => n > 0).map(([n, t]) => n + ' ' + t).join(' · ') || 'nenhum ponto';
const caixa = (parent, label, control) => { const r = document.createElement('div'); r.className = 'row'; r.style.gridTemplateColumns = '1fr 1fr';
  const l = document.createElement('label'); l.textContent = label; l.htmlFor = control.id; r.append(l, control); parent.appendChild(r); };
const lista = (id, opcoes, valor, aoMudar) => { const s = document.createElement('select'); s.id = id; opcoes.forEach(([v, t]) => s.add(new Option(t, v))); s.value = valor; s.onchange = () => aoMudar(s.value); return s; };
const numero = (id, valor, min, max, aoMudar) => { const i = document.createElement('input'); i.type = 'number'; i.id = id; i.min = min; i.max = max; i.value = valor; i.oninput = () => aoMudar(Number(i.value)); return i; };
const custoMarcas = m => marksCost({ marks: m });
const ditoAloc = a => nomeAloc(a).replace(/ · /g, ', '); // para o anunciador

function desenharSetup() {
  const el = $('setup'), c = CLASSES[S.cls];
  el.innerHTML = '<h2>Seu personagem</h2><p class="hint"></p>';
  el.querySelector('p').innerHTML = (hasCharacter
    ? 'Usando o que está salvo na calculadora: ' + c.nome + ', nível ' + salvo.nivel + '. Itens, skills, pet e comida vêm de lá. '
    : 'Você ainda não preencheu a calculadora: o cálculo usa um personagem de exemplo (' + c.nome + ', nível ' + salvo.nivel + '). ') + '<a href="/calculadora/">Editar na calculadora</a>';
  caixa(el, 'Nível', numero('nivel', form.nivel, 1, 1000, v => { form.nivel = Math.max(1, Math.floor(v) || 1); atualizarPontos(); }));
  caixa(el, 'Caçada', lista('hunt', Object.keys(DATA.hunts).map(k => [k, HUNTNAMES[k] || DATA.hunts[k].name]), form.hunt, v => { form.hunt = v; }));
  caixa(el, 'Comida', lista('food', Object.entries(FOODS).map(([k, f]) => [k, f.name + ' (cura ' + f.heal + ')']), form.food, v => { form.food = v; }));
  caixa(el, 'Estoque de comida (8 h)', numero('stock', form.stock, 0, 1000000, v => { form.stock = Math.max(0, Math.floor(v) || 0); }));
  caixa(el, 'Pontos de Bestiário para marcas', numero('orcamento', form.orcamento, 0, 100000, v => { form.orcamento = Math.max(0, Math.floor(v) || 0); }));
  el.insertAdjacentHTML('beforeend', '<p class="hint" id="pontosinfo"></p><button type="button" id="calcular" class="button button-primary calc-go">Calcular a melhor distribuição</button><p class="hint" id="progresso" role="status"></p>');
  $('calcular').onclick = calcular;
  atualizarPontos();
}
function atualizarPontos() {
  const antes = S.level; S.level = form.nivel; const P = earned(); S.level = antes;
  $('pontosinfo').textContent = 'No nível ' + form.nivel + ' você tem ' + P + ' pontos de atributo (' + RULES.pointsPerStep + ' a cada ' + RULES.levelsPerStep + ' níveis).'
    + (form.nivel !== salvo.nivel ? ' Os itens e as skills continuam os do nível ' + salvo.nivel + ' da calculadora: ajuste lá se mudaram.' : '');
}

// ---------- resultado PvE ----------
function linhaBuild(nome, r, estoque) {
  return '<tr><td role="rowheader">' + nome + '</td><td>' + nomeAloc(r.aloc) + '</td><td>' + fmt(r.xpH) + '</td><td class="' + (r.foods > estoque ? 'neg' : '') + '">' + fmt(Math.ceil(r.foods)) + '</td><td class="' + (r.deathsH > PONTOS.mortesMax ? 'neg' : '') + '">' + (r.deathsH > PONTOS.mortesMax ? fmt(r.deathsH, 1) + '/h' : 'não') + '</td></tr>';
}
function cartaoPve(titulo, nota, r, op = {}) {
  const rec = r.recomendada, a = rec.aloc, P = r.pontos, degrau = pontosDegrau(r.lista), tudo = r.tudoAtaque;
  let h = '<div class="pontos-cartao"><h3>' + titulo + '</h3>' + (nota ? '<p class="hint">' + nota + '</p>' : '');
  h += '<p class="big">' + nomeAloc(a) + '</p>';
  h += '<p class="why">' + fmt(rec.xpH) + ' XP por hora · ' + fmt(Math.ceil(rec.foods)) + ' comidas em 8 h' + (rec.foods > r.estoque ? ' <span class="neg">(mais que o seu estoque de ' + fmt(r.estoque) + ')</span>' : '') + (rec.deathsH > PONTOS.mortesMax ? ' · <span class="neg">o personagem morre</span>' : '') + '</p>';
  const frases = [];
  if (a.atk >= P) frases.push('Nesta caçada os monstros machucam pouco: pôr <b>tudo em ataque</b> rende o máximo de XP.');
  else {
    frases.push('O ataque tem degraus: com <b>' + degrau + ' pontos</b> você já mata em tantos golpes quanto com mais pontos. Acima disso, ataque a mais não rende XP.');
    if (tudo && rec.foods < tudo.foods) frases.push('Os ' + (P - a.atk) + ' pontos restantes vão para ' + (a.def >= a.hp + a.pas ? 'a <b>defesa</b>' : 'vida e passiva') + ': mesmo XP/h que pôr tudo em ataque e <b>' + fmt((1 - rec.foods / tudo.foods) * 100, 0) + '% menos comida</b>.');
  }
  if (r.economica) frases.push('Para gastar ainda menos comida: <b>' + nomeAloc(r.economica.aloc) + '</b> rende ' + fmt(-dif(r.economica.xpH, rec.xpH), 1) + '% menos XP e gasta ' + fmt((1 - r.economica.foods / rec.foods) * 100, 0) + '% menos comida.');
  h += '<ul class="pts-nota">' + frases.map(f => '<li>' + f + '</li>').join('') + '</ul>';
  const base = r.atuais.map(x => linhaBuild(scNome(x.id), x, r.estoque)).join('');
  h += '<div class="forja-wrap"><table class="resumo"><tr><th>Opção</th><th>Pontos</th><th>XP/h</th><th>Comidas (8 h)</th><th>Morre?</th></tr>'
    + linhaBuild('<b>Recomendada</b>', rec, r.estoque) + (r.economica ? linhaBuild('Mais barata', r.economica, r.estoque) : '') + linhaBuild('Tudo em ataque', tudo, r.estoque) + base + '</table></div>';
  const curva = pontosCurva(r.lista);
  h += '<details><summary>Como o XP/h muda com o ataque</summary><div class="forja-wrap"><table><tr><th>Pontos em ataque</th><th>O resto em defesa</th><th>XP/h</th><th>Comidas (8 h)</th></tr>'
    + curva.map(x => '<tr><td role="rowheader">' + x.aloc.atk + '</td><td>' + x.aloc.def + '</td><td>' + fmt(x.xpH) + '</td><td>' + fmt(Math.ceil(x.foods)) + '</td></tr>').join('')
    + '</table></div><p class="hint">Só aparecem os pontos em que o XP/h sobe. A cada degrau os monstros caem em um golpe a menos.</p></details></div>';
  return h;
}
const scNome = id => (salvo.atuais.find(x => x.id === id) || {}).nome || 'Build ' + id;

// ---------- Bestiário ----------
function tabelaMarcas(itens) {
  return '<div class="forja-wrap"><table><tr><th>Monstro</th><th>Marca</th><th>XP/h</th><th>Comida</th><th>Custo</th></tr>'
    + itens.map(i => '<tr><td role="rowheader">' + nm(i.monstro) + '</td><td>' + labelOf(i.tipo) + ' nv' + i.nivel + ' (+' + String(MARK[i.tipo][i.nivel]).replace('.', ',') + '%)</td><td>' + (i.ganhoXp < PONTOS.ganhoMinimoXp ? '—' : pct(i.ganhoXp)) + '</td><td>' + (i.economia < PONTOS.economiaMinima ? '—' : '−' + fmt(i.economia, 0) + '%') + '</td><td>' + i.custo + '</td></tr>').join('') + '</table></div>';
}

// ---------- PvE completo ----------
async function calcular() {
  if (ocupado) return; ocupado = true;
  const botao = $('calcular'), prog = $('progresso'), volta = guardarFoco($('setup')); botao.disabled = true; // desligado, ele perde o foco
  const cena = {};
  try {
    S.level = form.nivel; S.hunt = form.hunt; S.huntFood = form.food; S.stock = form.stock; resetMarks(); applyPet();
    const P = earned(), temSalvas = form.hunt === salvo.hunt && custoMarcas(salvo.marcas) > 0 && Object.values(salvo.marcas).some(m => MARK_TYPES.some(t => m[t] > 0));
    const atuais = form.nivel === salvo.nivel && form.hunt === salvo.hunt ? salvo.atuais.filter(x => x.aloc.atk + x.aloc.def + x.aloc.hp + x.aloc.pas === P).map(x => ({ id: x.id, aloc: x.aloc })) : [];
    const etapas = 3 + (temSalvas ? 1 : 0); let feito = 0;
    const passo = txt => { feito++; prog.textContent = 'Calculando… etapa ' + feito + ' de ' + etapas + ': ' + txt; };
    const op = { estoque: form.stock, atuais };
    $('pve').hidden = false; $('bestiario').hidden = false;
    $('pve').innerHTML = '<h2>Caçada (PvE)</h2><p class="hint">Calculando…</p>'; $('bestiario').innerHTML = '';
    passo('sem marcas');
    const semMarcas = await pontosOtimizar(emptyMarks(), op);
    let comSalvas = null;
    let html = '<h2>Caçada (PvE) · ' + (HUNTNAMES[form.hunt] || form.hunt) + ' · nível ' + form.nivel + '</h2>'
      + '<p class="hint">Estimativa para ' + RULES.maxHuntHours + ' h de caçada, com os seus itens, skills, pet e comida. O critério é: não morrer, XP/h máximo (diferença menor que 0,5% é igual) e, entre essas, a menor comida.</p>'
      + cartaoPve('Sem considerar o Bestiário', 'Sem nenhuma marca.', semMarcas);
    $('pve').innerHTML = html;
    if (temSalvas) {
      passo('com as suas marcas');
      comSalvas = await pontosOtimizar(salvo.marcas, op);
      // Só acrescenta: o que já está na tela (e o foco nele) fica.
      $('pve').insertAdjacentHTML('beforeend', cartaoPve('Com as marcas que você já tem', 'As marcas salvas na calculadora (' + custoMarcas(salvo.marcas) + ' pontos).', comSalvas));
    }
    passo('quais marcas valem mais');
    const rank = await pontosMarcasRanking(semMarcas.recomendada.aloc);
    const plano = pontosMarcasPlano(rank.itens, form.orcamento);
    const top = [...rank.itens].filter(i => i.valor > 0).sort((a, b) => b.valor - a.valor).slice(0, 8);
    let b = '<h2>Bestiário</h2><p class="hint">Cada marca foi testada sozinha na distribuição recomendada acima. O plano escolhe o melhor conjunto que cabe nos seus pontos de Bestiário e gasta todos os que for possível (até 2 marcas por monstro, e cada marca em um monstro só).</p>';
    passo('com o plano de marcas');
    if (plano.itens.length) {
      const comPlano = await pontosOtimizar(plano.marcas, op);
      const antes = semMarcas.recomendada, depois = comPlano.recomendada;
      b += '<h3>Plano com ' + fmt(form.orcamento) + ' pontos de Bestiário</h3>' + tabelaMarcas(plano.itens) + '<p class="hint">Gasta ' + fmt(plano.custo) + ' de ' + fmt(form.orcamento) + ' pontos' + (plano.custo < form.orcamento ? ' (sobram ' + fmt(form.orcamento - plano.custo) + ': a marca mais barata que ainda cabe custa mais que isso)' : '') + '.'
        + (plano.itens.some(i => i.valor === 0) ? ' As marcas com “—” nas duas colunas não mudaram o resultado nesta caçada; ficam só para aproveitar os pontos e não prejudicam.' : '') + '</p>';
      b += cartaoPve('Com o plano de marcas', 'O ataque necessário passa de ' + semMarcas.recomendada.aloc.atk + ' para ' + depois.aloc.atk + ' pontos e o XP/h muda ' + pct(dif(depois.xpH, antes.xpH)) + '.', comPlano);
    } else b += '<p class="hint">Com ' + fmt(form.orcamento) + ' pontos não dá para comprar nenhuma marca (a mais barata custa 50).</p>';
    // Fechada ao abrir a página: quem quer o detalhe clica.
    b += '<details class="marcas-uma"><summary>Marcas que mais valem a pena (uma a uma)</summary>' + (top.length ? tabelaMarcas(top) : '<p class="hint">Nenhuma marca muda o resultado nesta caçada.</p>') + '</details>';
    $('bestiario').innerHTML = b;
    prog.textContent = 'Pronto.';
    const melhor = (comSalvas || semMarcas).recomendada;
    anunciar((comSalvas ? 'Com as suas marcas, a melhor distribuição é ' : 'A melhor distribuição é ') + ditoAloc(melhor.aloc) + ': ' + fmt(melhor.xpH) + ' XP por hora.'
      + (melhor.deathsH > PONTOS.mortesMax ? ' O personagem morre.' : ''), 'resultado');
  } catch (e) {
    console.error(e); prog.textContent = 'Algo deu errado no cálculo. Recarregue a página.';
  } finally { ocupado = false; botao.disabled = false; volta(); }
}

// ---------- PvP ----------
function desenharPvp(r) {
  const el = $('pvp'), m = r.melhor;
  let h = '<h2>Arena (PvP)</h2><p class="hint">Na Grand Arena a passiva da classe e as marcas do Bestiário não valem: só contam ataque, defesa e vida. Cada distribuição luta (melhor de 3) contra todas as outras do seu personagem, com os seus itens e pet.</p>';
  h += '<p class="big">' + nomeAloc(m.aloc) + '</p><p class="why">Vence ' + fmt(m.campo * 100, 0) + '% das lutas contra as outras distribuições. Ataque ' + fmt(m.ataque) + ' · defesa ' + fmt(m.defesa) + ' · vida ' + fmt(m.vida) + '.</p>';
  h += '<div class="forja-wrap"><table><tr><th>Pontos</th><th>Ataque</th><th>Defesa</th><th>Vida</th><th>Vence as outras</th></tr>'
    + r.lista.slice(0, 6).map(x => '<tr><td role="rowheader">' + nomeAloc(x.aloc) + '</td><td>' + fmt(x.ataque) + '</td><td>' + fmt(x.defesa) + '</td><td>' + fmt(x.vida) + '</td><td>' + fmt(x.campo * 100, 0) + '%</td></tr>').join('') + '</table></div>';
  h += '<p class="hint">É a melhor contra outras distribuições do mesmo personagem. Contra jogadores com itens bem melhores, o resultado pode ser outro.</p>';
  el.innerHTML = h + botaoPvp(true);
  $('pvpgo').onclick = calcularPvp;
  anunciar('Arena: ' + ditoAloc(m.aloc) + ' vence ' + fmt(m.campo * 100, 0) + '% das lutas.', 'pvp');
}
const botaoPvp = de => '<button type="button" id="pvpgo" class="button ' + (de ? 'button-muted' : 'button-primary') + ' calc-go">' + (de ? 'Recalcular PvP' : 'Calcular PvP') + '</button><p class="hint" id="pvpprog" role="status"></p>';
async function calcularPvp() {
  if (ocupado) return; ocupado = true; const botao = $('pvpgo'), volta = guardarFoco($('pvp')); botao.disabled = true; $('pvpprog').textContent = 'Calculando as lutas…';
  try {
    S.level = form.nivel; S.hunt = form.hunt; resetMarks(); applyPet();
    desenharPvp(await pontosPvp());
  } catch (e) { console.error(e); $('pvpprog').textContent = 'Algo deu errado no cálculo. Recarregue a página.'; botao.disabled = false; }
  finally { ocupado = false; volta(() => $('pvp').querySelector('h2')); }
}
function desenharPvpInicial() {
  $('pvp').innerHTML = '<h2>Arena (PvP)</h2><p class="hint">Descubra como distribuir os pontos para as lutas da Grand Arena. Leva alguns segundos.</p>' + botaoPvp(false);
  $('pvpgo').onclick = calcularPvp;
}

// ---------- regras de bolso ----------
function desenharRegras() {
  const c = CLASSES, lv = [25, 50, 75, 100, 125, 150, 200].map(n => '<tr><td role="rowheader">' + n + '</td><td>' + Math.floor(n / RULES.levelsPerStep) * RULES.pointsPerStep + '</td></tr>').join('');
  $('regras').innerHTML = '<h2>Regras de bolso</h2><ul class="pts-nota">'
    + '<li><b>Caçada: o ataque tem degraus.</b> O que importa é em quantos golpes cada monstro cai. Passou do ponto em que ele cai em um golpe a menos, ataque extra não rende XP. Ache esse ponto (a calculadora mostra em "Golpes para matar cada monstro") e ponha o resto em defesa.</li>'
    + '<li><b>O resto, em defesa.</b> Nos testes com as três classes, defesa foi sempre igual ou melhor que vida ou passiva para poupar comida. Cada ponto de defesa tira dano de todo golpe; a vida só acrescenta ' + RULES.hpPerPoint + ' HP e a passiva só ' + String(RULES.passivePerPoint).replace('.', ',') + '% de chance por ponto.</li>'
    + '<li><b>Caçadas fáceis, tudo em ataque.</b> Quando os monstros quase não machucam (como a Fortaleza Esquecida para quem já tem boa defesa), defesa não poupa comida e o ataque rende mais.</li>'
    + '<li><b>Caçadas duras pedem defesa.</b> Em Profundezas Infernais, num Mago de nível 115, a defesa cortou cerca de 20% da comida em 8 h sem perder XP.</li>'
    + '<li><b>Bestiário muda a conta.</b> Marcas de dano e de velocidade de ataque baixam o ataque necessário e sobram mais pontos para a defesa. Marcas de XP rendem direto. Marcas de defesa poupam comida. O plano acima escolhe o melhor conjunto para o seu orçamento.</li>'
    + '<li><b>' + c.warrior.nome + ':</b> a passiva (' + c.warrior.passiva.nome + ') só vale com escudo. <b>' + c.archer.nome + ':</b> ' + c.archer.passiva.nome + ' (esquiva) com arco. <b>' + c.wizard.nome + ':</b> ' + c.wizard.passiva.nome + ' (repete o dano nos outros alvos); é a classe com menos vida e que mais sofre dano, então costuma precisar de mais defesa.</li>'
    + '<li><b>Arena (PvP):</b> a passiva da classe não vale. Os pontos de atributo contam como ataque, defesa e vida; veja o resultado acima. Os pontos de arena (2 por nível de arena, separados dos de atributo) rendem mais em esquiva e contra-ataque (0,2% por ponto cada), depois chance crítica (0,1%); dano crítico rende pouco.</li>'
    + '</ul><h3>Pontos por nível</h3><div class="forja-wrap"><table><tr><th>Nível</th><th>Pontos de atributo</th></tr>' + lv + '</table></div>';
}

desenharSetup();
desenharPvpInicial();
desenharRegras();
