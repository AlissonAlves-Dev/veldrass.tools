// Seção "Importar do jogo": duas caixas de texto, revisão campo a campo, aplicar e desfazer.
// Depende de importar-core.js e calc.js (S, snapshot, advBox, button, openOwn, viewingLink).
// Nada sai do aparelho: o texto colado fica só nas caixas e é apagado depois da leitura.
const IMP_DESFAZER = 'veldrass-calc-undo-v1';

const impEl = (tag, attrs = {}, texto) => {
  const el = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  if (texto !== undefined) el.textContent = texto;
  return el;
};
const impNum = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function impLerGuardado() {
  try { const g = JSON.parse(localStorage.getItem(IMP_DESFAZER)); return g && g.data && typeof g.data === 'object' ? g : null; } catch (e) { return null; }
}

// Grava o registro da calculadora e recarrega, como o "Carregar" dos builds salvos.
function impGravar(estado) {
  clearTimeout(timer); // um render pendente gravaria o estado antigo por cima
  try { localStorage.setItem(STORE, JSON.stringify(estado)); } catch (e) { alert('O navegador não deixou salvar.'); return false; }
  openOwn();
  return true;
}

function buildImport() {
  const el = document.getElementById('importbox');
  if (!el || viewingLink) return; // vendo o link de outra pessoa, não há o que importar
  el.hidden = false;
  el.innerHTML = '';
  const corpo = advBox(el, ''), details = corpo.parentElement;
  details.classList.add('adv-section');
  details.querySelector('summary').innerHTML = '<h2>Importar do jogo (colar o texto)</h2>';
  const guardado = impLerGuardado();

  corpo.appendChild(impEl('p', { class: 'hint' }, 'Copie duas telas do jogo e cole aqui: o nível, as habilidades, o pet e os pontos são preenchidos, e o ataque da arma e a defesa dos itens saem de conta. O texto é lido no seu aparelho, não é enviado nem guardado.'));
  const passos = impEl('ul', { class: 'hint imp-passos' });
  ['Poder: no Perfil, toque no olho do cartão "Poder" e deixe a aba "Poder" aberta (não "Poder de Combate").',
    'Atributos: botão "+" no cartão do personagem. Não toque em outra configuração: vale a que abre.',
    'No computador: Ctrl+A, Ctrl+C. No celular: segure uma palavra, "Selecionar tudo", "Copiar".'
  ].forEach((t) => passos.appendChild(impEl('li', {}, t)));
  corpo.appendChild(passos);

  const caixas = impEl('div', { class: 'imp-caixas' });
  const areas = ['1. Poder (com o painel aberto)', '2. Atributos'].map((titulo, i) => {
    const bloco = impEl('label', { class: 'imp-caixa' });
    // Sem corretor nem preenchimento automático: o texto tem o nome do personagem e não deve sair da página.
    const area = impEl('textarea', { id: 'impTexto' + i, rows: '5', spellcheck: 'false', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', placeholder: 'Cole aqui' });
    bloco.append(impEl('span', {}, titulo), area);
    caixas.appendChild(bloco);
    return area;
  });
  corpo.appendChild(caixas);

  const acoes = impEl('div', { class: 'imp-acoes' });
  const status = impEl('div', { role: 'status' });
  const revisao = impEl('div');
  acoes.appendChild(button('Ler textos', 'button-primary', () => {
    revisao.innerHTML = '';
    status.innerHTML = '';
    const r = juntarColados(areas[0].value, areas[1].value);
    if (r.erro) { status.appendChild(impEl('div', { class: 'warn' }, r.erro)); return; }
    areas.forEach((a) => { a.value = ''; });
    status.appendChild(impEl('p', { class: 'hint' }, 'Li: Poder ✓ Atributos ✓. Confira abaixo antes de aplicar; nada foi gravado.'));
    impRevisao(revisao, r);
  }));
  if (guardado) {
    acoes.appendChild(button('Desfazer importação', 'button-muted', () => {
      if (!confirm('Voltar aos valores de antes da importação de ' + guardado.quando + '? O que você mudou depois dela também é descartado.')) return;
      if (impGravar(guardado.data)) localStorage.removeItem(IMP_DESFAZER);
    }));
    details.open = true;
    status.appendChild(impEl('p', { class: 'hint' }, 'Valores importados em ' + guardado.quando + '.'));
  }
  corpo.append(acoes, status, revisao);
}

// Tabela Campo | Hoje | Depois. A coluna "Depois" é editável; arma e itens são recalculados a cada mudança,
// a menos que tenham sido digitados à mão.
function impRevisao(onde, { dados, erros, avisos }) {
  const hoje = snapshot(), v = valoresIniciais(dados, hoje), id = hoje.active === 'B' ? 'B' : 'A';
  const manual = {};
  const classe = CLASSES[dados.cls], petHoje = hoje.petRarity !== 'none';
  onde.innerHTML = '';
  erros.forEach((t) => onde.appendChild(impEl('div', { class: 'warn imp-erro' }, t)));
  avisos.forEach((t) => onde.appendChild(impEl('div', { class: 'warn' }, t)));

  const tabela = impEl('table', { class: 'imp-tabela' });
  tabela.innerHTML = '<tr><th>Campo</th><th>Hoje</th><th>Depois</th></tr>';
  const linhas = [];
  const linha = (nome, antes, depois, nota) => {
    const tr = impEl('tr'), td = impEl('td', {}, nome), tdDepois = impEl('td');
    if (nota) td.appendChild(impEl('small', { class: 'imp-nota' }, nota));
    tr.append(td, impEl('td', {}, String(antes)), tdDepois);
    tdDepois.append(depois);
    tabela.appendChild(tr);
    return tr;
  };
  const texto = (nome, antes, depois) => { const tr = linha(nome, antes, String(depois)); tr.classList.toggle('mudou', String(antes) !== String(depois)); };
  const campo = (nome, chave, antes, nota) => {
    const input = impEl('input', { type: 'number', step: 'any', min: '0', 'aria-label': nome + ' depois de importar' });
    input.value = v[chave];
    const tr = linha(nome, impNum(Number(antes) || 0), input, nota);
    input.oninput = () => {
      v[chave] = parseFloat(input.value) || 0;
      if (chave === 'weapon' || chave === 'itemsDef') manual[chave] = v[chave];
      atualizar();
    };
    linhas.push({ chave, antes: Number(antes) || 0, input, tr });
  };

  texto('Classe', CLASSES[hoje.cls].nome, classe.nome);
  campo('Nível do personagem', 'level', hoje.level);
  campo('Ataque da arma', 'weapon', hoje.weapon, 'calculado');
  campo('Nível de ' + classe.skill, 'magic', hoje.magic);
  campo('Bônus de skill (itens)', 'magicBonus', hoje.magicBonus);
  campo('Nível de Escudo (com itens)', 'shield', hoje.shield);
  campo('Defesa dos itens', 'itemsDef', hoje.itemsDef, 'calculado');
  campo('Dano % extra (encantos)', 'dmgPct', hoje.dmgPct, 'não aparece no texto: mantido o seu valor');
  campo('Chance de crítico % (sem o pet)', 'critChance', hoje.critChance, 'No jogo, aba "Poder": ' + impNum(dados.painel.critChance) + '%. Muda na aba "Poder de Combate".');
  campo('Dano crítico % (sem o pet)', 'critMult', hoje.critMult, 'No jogo, aba "Poder": ' + impNum(dados.painel.critDmg) + '%. Muda na aba "Poder de Combate".');
  campo('Velocidade de ataque % (sem o pet)', 'atkSpeed', hoje.atkSpeed);
  campo('Eficiência de Caça %', 'huntEff', hoje.huntEff);
  texto('Pet', petHoje ? PETS[hoje.petRarity].nome : 'Sem pet', dados.pet ? PETS[dados.pet.rarity].nome : 'Sem pet');
  if (dados.pet) {
    campo('Nível do pet', 'petLevel', hoje.petLevel);
    campo('Estrelas do pet', 'petStars', hoje.petStars);
    const nomes = (keys) => (keys || []).map((k) => PET_BONUS[k].nome).join(', ') || '—';
    texto('Bônus do pet', nomes(hoje.petKeys), nomes(dados.pet.keys));
  }
  const atual = hoje[id];
  const conjunto = dados.conjunto ? 'Conjunto ativo no jogo: "' + dados.conjunto + '". Confira que era ele que estava aberto.' : 'Confira que a configuração aberta era a ativa.';
  campo('Pontos em Ataque', 'atk', atual.atk, conjunto);
  campo('Pontos em Defesa', 'def', atual.def);
  campo('Pontos em Vida', 'hp', atual.hp);
  campo('Pontos na Passiva', 'pas', atual.pas);

  const alvo = impEl('p', { class: 'hint' }, 'Os pontos vão para o conjunto ativo da calculadora (' + (String(atual.name || '').trim() || 'Build ' + id) + '). O outro não muda.');
  const conferencia = impEl('div', { class: 'imp-conf' });
  const aproximado = impEl('label', { class: 'imp-aprox' });
  const marca = impEl('input', { type: 'checkbox' });
  aproximado.append(marca, impEl('span', {}, 'Usar valor aproximado (aplicar mesmo sem fechar)'));
  const aplicar = button('Aplicar', 'button-primary', () => {
    const estado = montarEstado(snapshot(), dados, v, v.weapon, v.itemsDef);
    try { localStorage.setItem(IMP_DESFAZER, JSON.stringify({ quando: new Date().toLocaleString('pt-BR'), data: snapshot() })); }
    catch (e) { alert('O navegador não deixou salvar.'); return; }
    impGravar(estado);
  });
  const cancelar = button('Cancelar', 'button-muted', () => { onde.innerHTML = ''; });
  const botoes = impEl('div', { class: 'imp-acoes' });
  botoes.append(aplicar, cancelar);

  function atualizar() {
    const conta = calcularArmaEItens(dados, v);
    v.weapon = manual.weapon ?? conta.weapon;
    v.itemsDef = manual.itemsDef ?? conta.itemsDef;
    linhas.forEach((l) => {
      if ((l.chave === 'weapon' || l.chave === 'itemsDef') && manual[l.chave] === undefined) l.input.value = v[l.chave];
      l.tr.classList.toggle('mudou', Math.abs(v[l.chave] - l.antes) > 0.001);
    });
    const r = conferirTotais(dados, v, v.weapon, v.itemsDef);
    conferencia.innerHTML = '';
    conferencia.appendChild(impEl('p', { class: 'hint' }, 'Com esses valores: ' + r.linhas.map((l) => l.nome + ' ' + fmt(l.calc) + (l.ok ? ' ✓' : ' (no jogo ' + fmt(l.jogo) + ')')).join(' · ')));
    if (!r.ok) conferencia.appendChild(impEl('div', { class: 'warn' }, 'A conta não fecha. Causas prováveis: encanto de Dano % (preencha acima) ou de Defesa %, amuleto com ataque, que a calculadora não modela, ou uma das telas copiada depois de trocar equipamento ou pontos.'));
    aproximado.hidden = r.ok;
    aplicar.disabled = erros.length > 0 || (!r.ok && !marca.checked);
  }
  marca.onchange = atualizar;
  onde.append(tabela, alvo, conferencia, aproximado, botoes);
  atualizar();
}
