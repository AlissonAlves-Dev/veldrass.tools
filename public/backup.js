// Seção "Backup dos seus dados" da página inicial: exportar, conferir o arquivo, aplicar e desfazer.
// As regras vêm de backup-core.js. Nada sai do aparelho: o arquivo é criado e lido no navegador.

import { BK_DESFAZER, BK_MAX_CHARS, BK_NAO_E, bkExportar, bkNomeArquivo, bkLer, bkAplicar, bkLerDesfazer, bkDesfazer, bkRevisao, bkAvisosDeAlerta } from './backup-core.js';

(() => {
  const secao = document.getElementById('backup');
  if (!secao) return;
  const caixa = secao.querySelector('details');
  const resultado = () => status; // quando o botão usado some, o foco vai para a mensagem do que aconteceu
  const [exportar, importar, entrada, status, revisao, desfazer] =
    ['exportar', 'importar', 'arquivo', 'status', 'revisao', 'desfazer'].map((id) => document.getElementById('backup-' + id));

  const el = (tag, texto, classe) => {
    const e = document.createElement(tag);
    if (texto !== undefined) e.textContent = texto;
    if (classe) e.className = classe;
    return e;
  };
  const botao = (texto, classe, aoClicar) => {
    const b = el('button', texto, 'button ' + classe);
    b.type = 'button';
    b.onclick = aoClicar;
    return b;
  };
  const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const falar = (frases, erro) => {
    status.innerHTML = '';
    frases.forEach((t) => status.appendChild(el('p', t, erro ? 'backup-erro' : '')));
  };
  // Lida uma vez só: pelo foco, quando ele vai para a mensagem (o nome do grupo é o texto dela); senão, pelo anunciador.
  // Por isso a mensagem não é região anunciada: com o foco, sairia duas vezes.
  const dizer = () => {
    if (document.activeElement !== status) anunciar([...status.children].map((e) => e.textContent).join(' '), 'backup');
  };

  // Com o armazenamento bloqueado, só o acesso já lança erro.
  let armazem = null;
  try { armazem = window.localStorage; armazem.getItem(BK_DESFAZER); } catch (e) { armazem = null; }

  function baixar(nome, texto) {
    const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    const a = el('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function desenharDesfazer() {
    desfazer.innerHTML = '';
    const guardado = bkLerDesfazer(armazem);
    if (!guardado) return;
    desfazer.appendChild(el('p', 'Você importou um backup em ' + quando(guardado.quando) + '.'));
    const acoes = el('div', undefined, 'backup-acoes');
    acoes.appendChild(botao('Desfazer a importação do backup', 'button-muted', () => {
      if (!confirm('Voltar aos dados de antes da importação de ' + quando(guardado.quando) + '? O que você mudou depois dela também é descartado.')) return;
      const r = bkDesfazer(armazem), volta = guardarFoco(desfazer);
      revisao.innerHTML = '';
      falar([r.erro || 'Pronto: voltaram os dados de antes da importação.'], !!r.erro);
      desenharDesfazer();
      volta(resultado);
      dizer();
    }));
    desfazer.appendChild(acoes);
  }

  function desenharRevisao(backup) {
    const { linhas, somem } = bkRevisao(armazem, backup);
    const permissao = 'Notification' in window ? Notification.permission : null;
    const avisos = bkAvisosDeAlerta(armazem, backup, permissao);
    revisao.innerHTML = '';
    const titulo = el('h3', 'Confira antes de aplicar');
    titulo.tabIndex = -1;
    revisao.append(titulo, el('p', 'Backup de ' + quando(backup.exportadoEm) + '. Nada foi mudado ainda.'));

    const tabela = el('table');
    const cabecalho = el('tr');
    ['Parte', 'No backup', 'Aqui hoje'].forEach((t) => { const th = el('th', t); th.scope = 'col'; cabecalho.appendChild(th); });
    tabela.appendChild(cabecalho);
    linhas.forEach((l) => {
      const tr = el('tr'), th = el('th', l.nome);
      th.scope = 'row';
      tr.append(th, el('td', l.vem ? l.backup : 'não vem: o daqui fica como está', l.vem ? '' : 'backup-fica'), el('td', l.aqui));
      tabela.appendChild(tr);
    });
    revisao.appendChild(tabela);

    if (somem.length) revisao.appendChild(el('p', 'Estes builds só existem neste aparelho e vão sair: ' + somem.join(', ') + '.', 'backup-erro'));
    avisos.forEach((t) => revisao.appendChild(el('p', t)));
    revisao.appendChild(el('p', 'O que vem no backup substitui o que está aqui. Feche as outras abas do site antes, para elas não regravarem os dados antigos.'));

    const acoes = el('div', undefined, 'backup-acoes');
    acoes.append(
      botao('Substituir e aplicar', 'button-primary', () => {
        const r = bkAplicar(armazem, backup, Date.now());
        if (r.erro) { falar([r.erro], true); dizer(); return; }
        const volta = guardarFoco(revisao);
        revisao.innerHTML = '';
        falar(['Backup aplicado.', ...avisos]);
        const links = el('p');
        [['/calculadora/', 'Abrir a calculadora'], ['/watch/', 'Abrir o Boss Watch']].forEach(([href, texto]) => {
          const a = el('a', texto);
          a.href = href;
          links.append(a, ' ');
        });
        status.appendChild(links);
        desenharDesfazer();
        volta(resultado);
        dizer();
      }),
      botao('Cancelar', 'button-muted', () => { revisao.innerHTML = ''; falar(['Importação cancelada. Nada foi mudado.']); importar.focus(); dizer(); })
    );
    revisao.appendChild(acoes);
    titulo.focus({ preventScroll: true });
    titulo.scrollIntoView({ block: 'start' });
  }

  exportar.onclick = () => {
    const agora = Date.now();
    const { arquivo, avisos } = bkExportar(armazem, agora);
    revisao.innerHTML = '';
    if (!arquivo) { falar(['Não há nada salvo neste aparelho para exportar.', ...avisos], true); dizer(); return; }
    const nome = bkNomeArquivo(agora);
    baixar(nome, JSON.stringify(arquivo, null, 2));
    falar(['Arquivo ' + nome + ' criado. Procure em Downloads (no iPhone, no app Arquivos).', ...avisos]);
    dizer();
  };

  // Sem filtro de tipo no seletor: alguns celulares escondem um .json recebido por mensagem.
  importar.onclick = () => entrada.click();
  entrada.onchange = async () => {
    const arquivo = entrada.files[0];
    entrada.value = ''; // para poder escolher o mesmo arquivo de novo
    if (!arquivo) return;
    let lido;
    try { lido = arquivo.size > BK_MAX_CHARS * 2 ? { erro: BK_NAO_E } : bkLer(await arquivo.text()); }
    catch (e) { lido = { erro: 'Não consegui abrir o arquivo. Nada foi mudado.' }; }
    revisao.innerHTML = '';
    if (lido.erro) { falar([lido.erro], true); dizer(); return; }
    falar([]);
    desenharRevisao(lido.backup);
  };

  if (armazem) desenharDesfazer();
  else {
    exportar.disabled = importar.disabled = true;
    falar(['Este navegador está bloqueando o armazenamento do site, então não há o que exportar nem onde importar.'], true);
  }

  // Quem chega pelo link "/#backup" já encontra a seção aberta.
  const abrirPeloLink = () => { if (location.hash === '#backup') { caixa.open = true; secao.scrollIntoView({ block: 'start' }); } };
  window.addEventListener('hashchange', abrirPeloLink);
  abrirPeloLink();
})();
