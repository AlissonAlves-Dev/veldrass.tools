// Interface de "Evoluir a forja" (depende de data.js e forja-core.js).
const FORJA_STORE = 'veldrass-forja-v1';
const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const fmtN = n => nf.format(Math.round(n));
const nomeItem = k => FORJA.itens[k][0];
const $ = id => document.getElementById(id);
const limpar = (v, min, max, pad) => { const n = Math.floor(Number(v)); return isFinite(n) ? Math.min(max, Math.max(min, n)) : pad; };

let estado = { nivel: 1, falta: '', alvo: 50, extra: 0, estrategia: 'arco', fixoId: 'arco:iron' };
try {
  const salvo = JSON.parse(localStorage.getItem(FORJA_STORE));
  if (salvo && typeof salvo === 'object') {
    estado.nivel = limpar(salvo.nivel, 1, FORJA_NIVEL_MAX - 1, 1);
    estado.falta = salvo.falta === '' || salvo.falta == null ? '' : limpar(salvo.falta, 1, 1e9, '');
    estado.alvo = limpar(salvo.alvo, estado.nivel + 1, FORJA_NIVEL_MAX, Math.min(FORJA_NIVEL_MAX, estado.nivel + 10));
    estado.extra = limpar(salvo.extra, 0, 70, 0);
    if (['arco', 'rapido', 'fixo'].includes(salvo.estrategia)) estado.estrategia = salvo.estrategia;
    if (forjaMetodo(salvo.fixoId)) estado.fixoId = salvo.fixoId;
  }
} catch (e) { /* sem dados salvos */ }
const salvar = () => { try { localStorage.setItem(FORJA_STORE, JSON.stringify(estado)); } catch (e) { /* sem armazenamento */ } };

function campo(pai, rotulo, controle, dica) {
  const r = document.createElement('div'); r.className = 'row'; r.style.gridTemplateColumns = '1fr 1fr';
  const l = document.createElement('label'); l.textContent = rotulo; l.htmlFor = controle.id;
  r.append(l, controle); pai.appendChild(r);
  if (dica) pai.insertAdjacentHTML('beforeend', '<p class="hint">' + dica + '</p>');
}
function numero(id, valor, min, max, aoMudar) {
  const i = document.createElement('input'); i.type = 'number'; i.id = id; i.min = min; i.max = max; i.value = valor; i.inputMode = 'numeric';
  i.oninput = () => aoMudar(i.value); return i;
}
function seletor(id, opcoes, valor, aoMudar) {
  const s = document.createElement('select'); s.id = id; opcoes.forEach(([v, t]) => s.add(new Option(t, v))); s.value = valor;
  s.onchange = () => aoMudar(s.value); return s;
}

function montarSetup() {
  const el = $('setup'); el.innerHTML = '<h2>Seu progresso</h2>';
  campo(el, 'Nível atual da forja', numero('nivel', estado.nivel, 1, FORJA_NIVEL_MAX - 1, v => { estado.nivel = limpar(v, 1, FORJA_NIVEL_MAX - 1, 1); if (estado.alvo <= estado.nivel) estado.alvo = Math.min(FORJA_NIVEL_MAX, estado.nivel + 1); $('alvo').value = estado.alvo; desenhar(); }));
  campo(el, 'XP que falta para o próximo nível', numero('falta', estado.falta, 1, 1000000000, v => { estado.falta = v === '' ? '' : limpar(v, 1, 1e9, ''); desenhar(); }), 'Opcional: o número que o jogo mostra na habilidade. Em branco, conta o nível inteiro.');
  campo(el, 'Nível desejado', numero('alvo', estado.alvo, 2, FORJA_NIVEL_MAX, v => { estado.alvo = limpar(v, 2, FORJA_NIVEL_MAX, 2); desenhar(); }));
  campo(el, 'Eficiência extra (%)', numero('extra', estado.extra, 0, 70, v => { estado.extra = limpar(v, 0, 70, 0); desenhar(); }),
    'Fogueira da comunidade e bônus da propriedade, se tiver. A eficiência da própria forja (0,2% por nível, até 20%) já é somada.');
  campo(el, 'Estratégia', seletor('estrategia', [['arco', 'Arco ou cajado (recomendada)'], ['rapido', 'Mais rápido (usa barra de ouro)'], ['fixo', 'Escolher um método']], estado.estrategia, v => { estado.estrategia = v; $('fixoId').closest('.row').hidden = v !== 'fixo'; desenhar(); }));
  campo(el, 'Método', seletor('fixoId', FORJA_METODOS.filter(m => m.tipo !== 'pedra').map(m => [m.id, 'Nível ' + m.nivel + ' · ' + forjaRotulo(m)]), estado.fixoId, v => { estado.fixoId = v; desenhar(); }));
  $('fixoId').closest('.row').hidden = estado.estrategia !== 'fixo';
}

// O jogo mostra o que falta para o próximo nível; o cálculo usa o XP já feito no nível.
const xpNoNivel = () => (estado.falta === '' ? 0 : Math.max(0, Math.min(forjaLimite(estado.nivel) - 1, forjaLimite(estado.nivel) - estado.falta)));

function desenharResumo(p) {
  const total = forjaAcumulado(estado.alvo) - forjaAcumulado(estado.nivel) - xpNoNivel();
  $('resumo').innerHTML = '<h2>Quanto falta</h2><p class="hint">Do nível ' + estado.nivel + ' ao ' + estado.alvo + '.</p><div class="tiles">' +
    '<div class="tile"><span>XP necessário</span><b>' + fmtN(total) + '</b></div>' +
    '<div class="tile"><span>Tempo de forja</span><b>' + forjaHoras(p.segundos) + '</b></div>' +
    '<div class="tile"><span>Fabricações</span><b>' + fmtN(p.fabricacoes) + '</b></div>' +
    '<div class="tile"><span>Valor dos itens feitos</span><b>' + fmtN(p.venda) + '</b></div></div>' +
    '<p class="hint">Cada sessão da forja dura até ' + FORJA.sessaoMaxHoras + ' h no jogo, então esse tempo se divide em ' + Math.ceil(p.segundos / 3600 / FORJA.sessaoMaxHoras) + ' sessões ou mais. ' +
    'O tempo já conta a fundição de cada barra. O valor é o valor base dos itens no jogo, e o gasto em materiais é ' + fmtN(p.gasto) + ' (pelo mesmo valor).</p>';
}

function desenharEtapas(p) {
  const linhas = p.etapas.map(e => '<tr><td>' + (e.ate - e.de > 1 ? e.de + ' → ' + e.ate : e.de + ' → ' + e.ate) + '</td><td>' + forjaRotulo(e.metodo) + '<small>' + (e.metodo.ex.length ? e.metodo.ex.slice(0, 2).join(' / ').replace(/_/g, ' ') : '') + '</small></td><td>' + fmtN(e.fabricacoes) + '</td><td>' + forjaHoras(e.segundos) + '</td></tr>').join('');
  $('etapas').innerHTML = '<h2>Roteiro</h2><p class="hint">O método de cada faixa de níveis na estratégia escolhida.</p><div class="forja-wrap"><table><tr><th>Níveis</th><th>Faça</th><th>Fabricações</th><th>Tempo</th></tr>' + linhas + '</table></div>';
}

function desenharMateriais(p) {
  const ordem = Object.keys(FORJA.itens), itens = Object.entries(p.mats).sort((a, b) => ordem.indexOf(a[0]) - ordem.indexOf(b[0]));
  const linhas = itens.map(([k, q]) => '<tr><td>' + nomeItem(k) + '</td><td>' + fmtN(q) + '</td></tr>').join('');
  $('materiais').innerHTML = '<h2>Materiais necessários</h2><p class="hint">Minério, carvão e madeira (ou galho e pedra) para todas as fabricações do roteiro. As barras já estão contadas como minério e carvão.</p>' +
    '<div class="forja-wrap"><table><tr><th>Material</th><th>Quantidade</th></tr>' + linhas + '</table></div>';
}

function desenharMetodos(usadoId) {
  const livres = forjaDisponiveis(estado.nivel).map(m => ({ m, c: forjaCusto(m, estado.nivel, estado.extra) }));
  const maisRapido = Math.max(...livres.map(x => x.c.xph)), maisPoupa = Math.max(...livres.filter(x => x.c.xpPorMinerio).map(x => x.c.xpPorMinerio));
  const linhas = livres.sort((a, b) => b.c.xph - a.c.xph).map(({ m, c }) => '<tr class="' + (m.id === usadoId ? 'usado' : '') + '"><td>' + forjaRotulo(m) +
    (c.xph === maisRapido ? '<span class="tag">mais rápido</span>' : '') + (c.xpPorMinerio === maisPoupa ? '<span class="tag">poupa minério</span>' : '') +
    '<small>nível ' + m.nivel + (m.ex.length ? ' · ' + m.ex.slice(0, 2).join(' / ').replace(/_/g, ' ') : '') + '</small></td><td>' + fmtN(c.xph) + '</td><td>' + (c.xpPorMinerio ? nf1.format(c.xpPorMinerio) : '—') +
    '</td><td>' + (c.minerios || '—') + '</td><td>' + fmtN(c.s) + ' s</td><td>' + fmtN(c.venda) + '</td><td>' + fmtN(c.gasto) + '</td></tr>').join('');
  $('metodos').innerHTML = '<h2>Métodos no seu nível (' + estado.nivel + ')</h2><p class="hint">Cada linha é uma fabricação completa, com as fundições das barras. Em destaque, o que o roteiro usa agora.</p>' +
    '<div class="forja-wrap"><table><tr><th>Método</th><th>XP/h</th><th>XP por minério</th><th>Minérios</th><th>Tempo</th><th>Valor do item</th><th>Valor dos materiais</th></tr>' + linhas + '</table></div>';
}

function desenharDicas() {
  const arco = forjaCusto(forjaMetodo('arco:iron'), 10, 0), espada = forjaCusto(forjaMetodo('espada:iron'), 10, 0);
  const pedra = forjaCusto(forjaMetodo('pedra:stone_pickaxe'), 1, 0), cobre = forjaCusto(forjaMetodo('barra:copper'), 1, 0), ouro = forjaCusto(forjaMetodo('barra:gold'), 10, 0);
  const perdem = FORJA.metodos.filter(m => m.tipo === 'arco' && forjaCusto(m, m.nivel, 0).venda < forjaCusto(m, m.nivel, 0).gasto).map(m => forjaNomeMetal(m.metal));
  $('dicas').innerHTML = '<h2>Dicas para evoluir</h2><ul>' +
    '<li><b>Níveis 1 a 4:</b> faça ferramentas de pedra (só galho e pedra). Rendem ' + fmtN(pedra.xph) + ' XP/h, quase o dobro de fundir cobre (' + fmtN(cobre.xph) + ').</li>' +
    '<li><b>Arco ou cajado em vez de espada (exemplo do ferro, sem eficiência extra):</b> dão o mesmo XP por peça e usam <b>metade das barras</b> (5 em vez de 10) mais 10 madeiras. No ferro, rendem ' + nf1.format(arco.xpPorMinerio) + ' XP por minério contra ' + nf1.format(espada.xpPorMinerio) + ' da espada, e ' + fmtN(arco.xph) + ' contra ' + fmtN(espada.xph) + ' XP/h. A peça ainda vende pelo mesmo valor da espada.</li>' +
    '<li><b>Use os trabalhadores da taverna:</b> um na madeira e outro no minério abastecem o arco/cajado, e a venda das peças vira ouro. (Relato de jogadores; confira no jogo.)</li>' +
    '<li><b>Barra de ouro (a partir do nível 10):</b> ' + fmtN(ouro.xp) + ' XP em ' + ouro.s + ' s, ou ' + fmtN(ouro.xph) + ' XP/h, de longe o mais rápido. Mas cada barra gasta 10 minérios de ouro (' + fmtN(ouro.gasto) + ' de valor). Escolha "Mais rápido" se o gargalo for tempo e não minério.</li>' +
    (perdem.length ? '<li><b>Cuidado com o preço:</b> o arco/cajado de ' + perdem.join(', ') + ' vale menos que os materiais. Só compensa se você mesmo juntou os materiais.</li>' : '') +
    '<li><b>A forja acelera sozinha:</b> cada nível dá 0,2% de eficiência (até 20% no nível 100), que encurta cada fabricação. Fogueira da comunidade e propriedade somam por cima.</li>' +
    '<li><b>Não incluído nos cálculos:</b> peças lendárias (5.000 XP cada, mas pedem a receita lendária, barras de ouro e centenas de barras) e armaduras (pedem drops de monstros). Confira as receitas no jogo.</li>' +
    '</ul><p class="hint">Valores e receitas lidos do jogo. Assume o multiplicador de XP de habilidade padrão (1,0) e que cada nível libera os métodos a partir do nível da receita.</p>';
}

function desenharNiveis() {
  let linhas = '';
  for (let L = 1; L <= FORJA_NIVEL_MAX; L++) {
    linhas += '<tr id="nv' + L + '"><td>' + L + '</td><td>' + fmtN(forjaLimite(L)) + '</td><td>' + fmtN(forjaAcumulado(L)) + '</td><td>' + forjaLibera(L).join(', ') + '</td></tr>';
  }
  $('niveis').innerHTML = '<h2>XP de cada nível</h2><p class="hint">"XP para subir" é o que falta para ir do nível da linha ao seguinte. "Acumulado" é o total desde o nível 1 até chegar ao nível da linha.</p>' +
    '<div class="scroll"><table><thead><tr><th>Nível</th><th>XP para subir</th><th>Acumulado</th><th>Libera</th></tr></thead><tbody>' + linhas + '</tbody></table></div>';
}
function marcarNiveis() {
  document.querySelectorAll('#niveis tr.atual, #niveis tr.alvo').forEach(r => r.classList.remove('atual', 'alvo'));
  $('nv' + estado.nivel)?.classList.add('atual'); $('nv' + estado.alvo)?.classList.add('alvo');
}

function desenhar() {
  estado.nivel = limpar(estado.nivel, 1, FORJA_NIVEL_MAX - 1, 1);
  if (estado.alvo <= estado.nivel) { marcarNiveis(); $('resumo').innerHTML = '<h2>Quanto falta</h2><p class="hint">Escolha um nível desejado maior que o atual.</p>'; ['etapas', 'materiais'].forEach(i => { $(i).innerHTML = ''; }); desenharMetodos(''); return; }
  const p = forjaPlano({ nivel: estado.nivel, xpAtual: xpNoNivel(), alvo: estado.alvo, estrategia: estado.estrategia, fixoId: estado.fixoId, extra: estado.extra });
  desenharResumo(p); desenharEtapas(p); desenharMateriais(p);
  desenharMetodos(forjaEscolher(estado.estrategia, estado.fixoId, estado.nivel, estado.extra).id);
  desenharDicas(); marcarNiveis(); salvar();
}

montarSetup(); desenharNiveis(); desenhar();
