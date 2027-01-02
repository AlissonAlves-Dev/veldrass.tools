// Seção "Importar do jogo": assistente em dois passos com uma caixa só, revisão campo a campo, aplicar e desfazer.
// Importa e é importado pelo calc.js: o ciclo funciona porque cada um só chama o outro depois de os dois terem carregado.
// Nada sai do aparelho: o texto colado é apagado da caixa assim que é lido e nunca é guardado.

import { juntarLidos, valoresIniciais, calcularArmaEItens, conferirTotais, montarEstado } from './importar-core.js';
import { IMP_RASCUNHO, IMP_NOMES, lerRascunho, receberColagem } from './importar-guia.js';
import { advBox, button, snapshot, openOwn, viewingLink, timer, STORE } from './calc.js';

const IMP_DESFAZER = 'veldrass-calc-undo-v1';
const IMP_JA = 'veldrass-calc-imported-v1'; // já importou alguma vez: não precisa mais do chamado no topo
const IMP_ROLAR = 'veldrass-calc-import-scroll'; // depois de recarregar, voltar à seção

const impEl = (tag, attrs = {}, texto) => {
  const el = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  if (texto !== undefined) el.textContent = texto;
  return el;
};
const impNum = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

// Ícones que o jogador precisa achar no jogo.
const IMP_ICONES = {
  '{olho}': '<svg class="imp-icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  '{mais}': '<svg class="imp-icone" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5"/><path d="M12 7v10M7 12h10"/></svg>'
};
const IMP_ABA = 'Deixe a aba "Poder" aberta, não "Poder de Combate".';
const IMP_CONFIG = 'Não toque em outra configuração: vale a que abre.';
const IMP_PASSOS = {
  poder: {
    titulo: 'Passo 1: copie o painel Poder',
    celular: ['Na barra de baixo do jogo, toque em "Localização" e depois em "Perfil".', 'No cartão "Poder", toque no ícone de olho {olho} (é pequeno, ao lado do número).', IMP_ABA],
    computador: ['No menu lateral do jogo, abra "Perfil".', 'No cartão "Poder", clique no ícone de olho {olho}, ao lado do número.', IMP_ABA],
    ingles: 'Jogo em inglês: Profile, cartão Power, aba "Power" (não "Combat Power"). A barra do celular diz "Location".'
  },
  atributos: {
    titulo: 'Passo 2: copie a tela de Atributos',
    celular: ['Feche o painel Poder.', 'Na barra de baixo, toque em "Localização".', 'No canto do cartão do personagem, toque no botão {mais}.', IMP_CONFIG],
    computador: ['Feche o painel Poder.', 'No cartão do personagem, no topo do menu lateral, clique no botão {mais}.', IMP_CONFIG],
    ingles: 'Jogo em inglês: a tela se chama "Attributes" e a barra do celular diz "Location".'
  }
};
const IMP_COPIAR = {
  celular: 'Segure o dedo numa palavra (não numa imagem), toque em "Selecionar tudo" e em "Copiar". Volte aqui, segure a caixa abaixo e toque em "Colar".',
  computador: 'Aperte Ctrl+A e Ctrl+C (no Mac, Cmd). Volte aqui, clique na caixa abaixo e aperte Ctrl+V.'
};

const impLer = (chave) => { try { return localStorage.getItem(chave); } catch (e) { return null; } };
function apagarRascunho() { try { localStorage.removeItem(IMP_RASCUNHO); } catch (e) {} }
// Sem armazenamento (ou cheio), o assistente segue funcionando; só não sobrevive a um recarregamento.
function impGuardarRascunho(telas) {
  if (!Object.keys(telas).length) return apagarRascunho();
  try { localStorage.setItem(IMP_RASCUNHO, JSON.stringify({ telas })); } catch (e) {}
}

function impLerGuardado() {
  try { const g = JSON.parse(localStorage.getItem(IMP_DESFAZER)); return g && g.data && typeof g.data === 'object' ? g : null; } catch (e) { return null; }
}

// Grava o registro da calculadora e recarrega, como o "Carregar" dos builds salvos.
function impGravar(estado) {
  clearTimeout(timer); // um render pendente gravaria o estado antigo por cima
  try { localStorage.setItem(STORE, JSON.stringify(estado)); } catch (e) { alert('O navegador não deixou salvar.'); return false; }
  try { sessionStorage.setItem(IMP_ROLAR, '1'); } catch (e) {}
  openOwn();
  return true;
}

// Depois do carregamento, para a volta automática da rolagem não passar por cima.
function impRolarAte(el) {
  history.scrollRestoration = 'manual';
  const rolar = () => setTimeout(() => el.scrollIntoView({ block: 'start' }), 0);
  if (document.readyState === 'complete') rolar(); else window.addEventListener('load', rolar, { once: true });
}

function buildImport() {
  const el = document.getElementById('importbox');
  if (!el || viewingLink) return; // vendo o link de outra pessoa, não há o que importar
  el.hidden = false;
  el.innerHTML = '';
  const corpo = advBox(el, ''), details = corpo.parentElement;
  details.classList.add('adv-section');
  const sumario = details.querySelector('summary');
  sumario.innerHTML = '<h2>Importar do jogo</h2>';
  const guardado = impLerGuardado();
  if (guardado) sumario.appendChild(impEl('span', { class: 'imp-quando' }, 'importado em ' + guardado.quando));

  const rascunho = lerRascunho(impLer(IMP_RASCUNHO), Date.now());
  let telas = rascunho.telas;
  impGuardarRascunho(telas); // apaga o que venceu

  const guia = impEl('div');
  const etapas = impEl('ol', { class: 'imp-etapas', 'aria-label': 'Passos da importação' });
  const itens = [['poder', '1. Poder'], ['atributos', '2. Atributos']].map(([tipo, nome]) => {
    const li = impEl('li'), estado = impEl('span');
    li.append(impEl('b', {}, nome), estado);
    etapas.appendChild(li);
    return { tipo, li, estado };
  });

  // Instruções do passo atual, do aparelho em uso; o outro fica a um toque.
  let aparelho = window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 'celular' : 'computador';
  const instrucao = impEl('div', { class: 'imp-instrucao' });
  const titulo = impEl('h3', { tabindex: '-1' });
  const escolha = impEl('div', { class: 'imp-aparelho', role: 'group', 'aria-label': 'Onde você está jogando' });
  const opcoes = [['celular', 'No celular'], ['computador', 'No computador']].map(([k, nome]) => {
    const b = button(nome, 'button-muted', () => { aparelho = k; desenhar(); });
    escolha.appendChild(b);
    return { k, b };
  });
  const lista = impEl('ol'), ingles = impEl('p', { class: 'hint' });
  instrucao.append(titulo, escolha, lista);

  const aviso = impEl('p', { class: 'imp-aviso', role: 'status' });
  const alerta = impEl('p', { class: 'imp-alerta warn', role: 'alert' });

  const caixa = impEl('label', { class: 'imp-caixa' });
  const rotulo = impEl('span');
  // Sem corretor nem preenchimento automático: o texto tem o nome do personagem e não deve sair da página.
  const area = impEl('textarea', { id: 'impTexto', rows: '4', spellcheck: 'false', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', placeholder: 'Cole aqui: a leitura é automática' });
  caixa.append(rotulo, area);

  const acoes = impEl('div', { class: 'imp-acoes' });
  const recomecar = button('Recomeçar', 'button-muted', () => reiniciar('Comece pelo painel Poder.'));
  acoes.appendChild(recomecar);
  // A explicação fica depois da caixa: em tela estreita ela a empurrava para longe das instruções.
  const privacidade = impEl('p', { class: 'hint' }, 'Preenche nível, habilidades, pet, pontos, arma e itens. Nada é enviado. O texto colado não é guardado; o que foi lido dele (sem o seu nome) fica neste aparelho por até 30 minutos.');
  guia.append(etapas, instrucao, aviso, alerta, caixa, acoes, ingles, privacidade);
  const revisao = impEl('div');

  let revisaoComErro = false;
  function desenhar() {
    const atual = !telas.poder ? 'poder' : !telas.atributos ? 'atributos' : null;
    itens.forEach(({ tipo, li, estado }) => {
      const lido = !!telas[tipo];
      li.classList.toggle('lido', lido);
      if (tipo === atual) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      estado.textContent = lido ? 'lido ✓' : 'falta';
    });
    instrucao.hidden = ingles.hidden = !atual;
    if (atual) {
      const passo = IMP_PASSOS[atual];
      titulo.textContent = passo.titulo;
      opcoes.forEach(({ k, b }) => b.setAttribute('aria-pressed', String(k === aparelho)));
      lista.innerHTML = '';
      [...passo[aparelho], IMP_COPIAR[aparelho]].forEach((t) => {
        const li = impEl('li');
        // Textos fixos deste arquivo; só os marcadores viram ícone.
        li.innerHTML = t.replace(/\{(olho|mais)\}/g, (m) => IMP_ICONES[m]);
        lista.appendChild(li);
      });
      ingles.textContent = passo.ingles;
    }
    rotulo.textContent = atual ? 'Cole aqui ' + IMP_NOMES[atual] : 'Cole de novo a tela que precisa de correção';
    caixa.hidden = !atual && !revisaoComErro;
    acoes.hidden = !atual || !Object.keys(telas).length;
  }

  function reiniciar(mensagem) {
    telas = {};
    revisaoComErro = false;
    apagarRascunho();
    area.value = '';
    revisao.innerHTML = '';
    alerta.textContent = '';
    aviso.textContent = mensagem;
    desenhar();
    titulo.focus();
  }

  function abrirRevisao(r) {
    revisaoComErro = r.erros.length > 0;
    impRevisao(revisao, r, () => reiniciar('Importação cancelada. Nada foi gravado.'));
    desenhar();
  }

  function receber(texto) {
    const r = receberColagem(telas, texto, Date.now());
    telas = r.telas;
    impGuardarRascunho(telas);
    area.value = ''; // o texto tem o nome do personagem: sai da tela assim que é lido
    aviso.textContent = r.aviso || '';
    alerta.textContent = r.erro || '';
    const completo = !!(telas.poder && telas.atributos);
    if (r.erro && completo) return; // a revisão aberta continua valendo
    revisao.innerHTML = '';
    revisaoComErro = false;
    if (r.revisao) {
      abrirRevisao(r.revisao);
      const t = revisao.querySelector('h3');
      t.focus({ preventScroll: true });
      t.scrollIntoView({ block: 'start' });
    } else {
      desenhar();
      if (!r.erro) { titulo.focus({ preventScroll: true }); instrucao.scrollIntoView({ block: 'nearest' }); }
    }
  }

  // Colar lê na hora. Alguns teclados inserem a área de transferência em pedaços, sem avisar que é colagem:
  // aí espera o texto parar de chegar.
  let espera = null;
  const tentar = () => { clearTimeout(espera); if (area.value.trim()) receber(area.value); };
  area.addEventListener('input', (ev) => {
    clearTimeout(espera);
    if (ev.inputType === 'insertFromPaste') espera = setTimeout(tentar, 0);
    else if (area.value.trim().length >= 40) espera = setTimeout(tentar, 600);
  });
  area.addEventListener('change', tentar);

  if (guardado) {
    const feito = impEl('div');
    feito.appendChild(impEl('p', { class: 'hint' }, 'Valores importados em ' + guardado.quando + '.'));
    const botoes = impEl('div', { class: 'imp-acoes' });
    botoes.appendChild(button('Desfazer importação', 'button-muted', () => {
      if (!confirm('Voltar aos valores de antes da importação de ' + guardado.quando + '? O que você mudou depois dela também é descartado.')) return;
      if (impGravar(guardado.data)) { localStorage.removeItem(IMP_DESFAZER); apagarRascunho(); }
    }));
    const deNovo = button('Importar de novo', 'button-primary', () => { guia.hidden = false; deNovo.hidden = true; titulo.focus(); });
    botoes.appendChild(deNovo);
    feito.appendChild(botoes);
    corpo.appendChild(feito);
    const emAndamento = Object.keys(telas).length > 0 || rascunho.expirou;
    guia.hidden = !emAndamento;
    deNovo.hidden = emAndamento;
  }
  corpo.append(guia, revisao);

  // Volta de um recarregamento com o que já tinha sido lido.
  const lidas = Object.keys(telas);
  if (lidas.length === 2) {
    let r;
    try { r = juntarLidos([telas.poder.tela, telas.atributos.tela]); } catch (e) { r = { erro: true }; }
    if (r.erro) { telas = {}; apagarRascunho(); desenhar(); }
    else { aviso.textContent = 'As duas telas já estavam lidas. Confira antes de aplicar.'; abrirRevisao(r); }
  } else {
    if (lidas.length) {
      const minutos = Math.max(0, Math.round((Date.now() - telas[lidas[0]].em) / 60000));
      const falta = lidas[0] === 'poder' ? 'atributos' : 'poder';
      aviso.textContent = 'Já li ' + IMP_NOMES[lidas[0]] + (minutos ? ' (há ' + minutos + ' min)' : '') + '. Falta ' + IMP_NOMES[falta] + '.';
    } else if (rascunho.expirou) aviso.textContent = 'O que você tinha colado passou de 30 minutos e foi apagado. Copie as telas de novo.';
    desenhar();
  }

  // Quem nunca importou vê o chamado junto dos passos, no topo da página.
  const passos = document.querySelector('.calc-hero .steps');
  if (passos && !guardado && !impLer(IMP_JA)) {
    const chamado = impEl('p', { class: 'imp-chamado' });
    chamado.append(impEl('span', {}, 'Não quer preencher à mão?'), button(lidas.length ? 'Continuar a importação' : 'Importar do jogo', 'button-primary', () => {
      details.open = true;
      el.scrollIntoView({ block: 'start' });
      const alvo = revisao.querySelector('h3') || titulo;
      alvo.focus({ preventScroll: true });
    }));
    passos.after(chamado);
  }

  let voltar = false;
  try { voltar = sessionStorage.getItem(IMP_ROLAR) === '1'; sessionStorage.removeItem(IMP_ROLAR); } catch (e) {}
  if (lidas.length || rascunho.expirou) { details.open = true; impRolarAte(el); }
  else if (voltar) impRolarAte(el);
}

// Tabela Campo | Hoje | Depois. A coluna "Depois" é editável; arma e itens são recalculados a cada mudança,
// a menos que tenham sido digitados à mão.
function impRevisao(onde, { dados, erros, avisos }, aoCancelar) {
  const hoje = snapshot(), v = valoresIniciais(dados, hoje), id = hoje.active === 'B' ? 'B' : 'A';
  const manual = {};
  const classe = CLASSES[dados.cls], petHoje = hoje.petRarity !== 'none';
  onde.innerHTML = '';
  onde.append(impEl('h3', { tabindex: '-1' }, 'Confira antes de aplicar'), impEl('p', { class: 'hint' }, 'Nada foi gravado ainda.'));
  erros.forEach((t) => onde.appendChild(impEl('div', { class: 'warn imp-erro', role: 'alert' }, t)));
  avisos.forEach((t) => onde.appendChild(impEl('div', { class: 'warn' }, t)));

  const tabela = impEl('table', { class: 'imp-tabela' });
  tabela.innerHTML = '<caption class="sr-only">Valores de hoje e depois de importar</caption><tr><th scope="col">Campo</th><th scope="col">Hoje</th><th scope="col">Depois</th></tr>';
  const linhas = [];
  let notas = 0;
  // A nota vai numa linha própria, na largura toda: ao lado do nome ela espremia a tabela no celular.
  const linha = (nome, antes, depois, nota) => {
    const tr = impEl('tr'), tdDepois = impEl('td');
    tr.append(impEl('th', { scope: 'row' }, nome), impEl('td', {}, String(antes)), tdDepois);
    tdDepois.append(depois);
    tabela.appendChild(tr);
    if (nota) {
      const trNota = impEl('tr', { class: 'imp-linha-nota' }), td = impEl('td', { colspan: '3', id: 'impNota' + (notas++) }, nota);
      trNota.appendChild(td);
      tabela.appendChild(trNota);
      tr.classList.add('tem-nota');
      if (depois.setAttribute) depois.setAttribute('aria-describedby', td.id);
    }
    return tr;
  };
  const marcar = (tr, mudou) => {
    tr.classList.toggle('mudou', mudou);
    if (tr.classList.contains('tem-nota')) tr.nextElementSibling.classList.toggle('mudou', mudou);
  };
  const texto = (nome, antes, depois) => marcar(linha(nome, antes, String(depois)), String(antes) !== String(depois));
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
  let conferido = null; // o que a conferência mostrava: na primeira vez não se anuncia
  const aproximado = impEl('label', { class: 'imp-aprox' });
  const marca = impEl('input', { type: 'checkbox' });
  aproximado.append(marca, impEl('span', {}, 'Usar valor aproximado (aplicar mesmo sem fechar)'));
  const aplicar = button('Aplicar', 'button-primary', () => {
    const estado = montarEstado(snapshot(), dados, v, v.weapon, v.itemsDef);
    const quando = new Date().toLocaleString('pt-BR');
    try { localStorage.setItem(IMP_DESFAZER, JSON.stringify({ quando, data: snapshot() })); }
    catch (e) { alert('O navegador não deixou salvar.'); return; }
    if (!impGravar(estado)) return;
    apagarRascunho();
    try { localStorage.setItem(IMP_JA, quando); } catch (e) {}
  });
  const cancelar = button('Cancelar', 'button-muted', aoCancelar);
  const botoes = impEl('div', { class: 'imp-acoes' });
  botoes.append(aplicar, cancelar);

  function atualizar() {
    const conta = calcularArmaEItens(dados, v);
    v.weapon = manual.weapon ?? conta.weapon;
    v.itemsDef = manual.itemsDef ?? conta.itemsDef;
    linhas.forEach((l) => {
      if ((l.chave === 'weapon' || l.chave === 'itemsDef') && manual[l.chave] === undefined) l.input.value = v[l.chave];
      marcar(l.tr, Math.abs(v[l.chave] - l.antes) > 0.001);
    });
    const r = conferirTotais(dados, v, v.weapon, v.itemsDef);
    conferencia.innerHTML = '';
    conferencia.appendChild(impEl('p', { class: 'hint' }, 'Com esses valores: ' + r.linhas.map((l) => l.nome + ' ' + fmt(l.calc) + (l.ok ? ' ✓' : ' (no jogo ' + fmt(l.jogo) + ')')).join(' · ')));
    if (!r.ok) conferencia.appendChild(impEl('div', { class: 'warn' }, 'A conta não fecha. Causas prováveis: encanto de Dano % (preencha acima) ou de Defesa %, amuleto com ataque, que a calculadora não modela, ou uma das telas copiada depois de trocar equipamento ou pontos.'));
    aproximado.hidden = r.ok;
    const erradas = r.linhas.filter((l) => !l.ok).map((l) => l.nome + ' ' + fmt(l.calc) + ', no jogo ' + fmt(l.jogo)).join('; ');
    if (conferido !== null && conferido !== conferencia.textContent) anunciar(r.ok ? 'A conta fecha com o jogo.' : 'A conta não fecha: ' + erradas + '.', 'conferencia');
    conferido = conferencia.textContent;
    aplicar.disabled = erros.length > 0 || (!r.ok && !marca.checked);
  }
  marca.onchange = atualizar;
  onde.append(tabela, alvo, conferencia, aproximado, botoes);
  atualizar();
}

export { buildImport, apagarRascunho };
