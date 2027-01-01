// O que muda de uma página para outra. Depois de editar, rode `npm run paginas`.
// O miolo de cada página fica em conteudo/<nome>.html.

export const SITE = {
  base: 'https://veldrass-tools.vercel.app',

  // Menu das ferramentas: um lugar só para todas as páginas.
  // nome: a ferramenta; o cartão da home pede o desenho dela com {{icone_<nome>}}.
  // curto: o nome na barra do celular; tem de estar dentro do rotulo, que é o que o leitor de tela fala.
  // icone: o miolo de um SVG de 24x24, só com traço.
  menu: [
    {
      nome: 'watch', rota: '/watch/', rotulo: 'Boss Watch', curto: 'Boss',
      icone: '<path d="M6 3h12M6 21h12M7 3v3a5 5 0 0 0 10 0V3M7 21v-3a5 5 0 0 1 10 0v3" />'
    },
    {
      nome: 'calculadora', rota: '/calculadora/', rotulo: 'Calculadora de farm', curto: 'Farm',
      icone: '<path d="M4 4v16h16M8 16v-4M12 16V8M16 16V9" />'
    },
    {
      nome: 'pets', rota: '/pets/', rotulo: 'Comparar pets', curto: 'Pets',
      icone: '<circle cx="5.5" cy="11" r="1.8" /><circle cx="9" cy="6" r="1.8" /><circle cx="15" cy="6" r="1.8" /><circle cx="18.5" cy="11" r="1.8" /><path d="M12 11c-2.5 0-5 3.5-5 6 0 3 3 2 5 1.5 2 .5 5 1.5 5-1.5 0-2.5-2.5-6-5-6Z" />'
    },
    {
      nome: 'forja', rota: '/forja/', rotulo: 'Evoluir a forja', curto: 'Forja',
      icone: '<path d="M8 6h13v2c0 2-3 3.5-6 3.5V16h2v3H8v-3h2v-4.5C6.5 11.5 4 9.5 3 7h5Z" />'
    },
    {
      nome: 'pontos', rota: '/pontos/', rotulo: 'Dicas de pontos', curto: 'Pontos',
      icone: '<circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="0.8" />'
    }
  ],

  // Marca do topo; cada página pode trocar o que precisar.
  marca: { nome: 'Veldrass Tools', lema: 'Ferramentas para jogadores' },

  // estilos: além do styles.css, que vai em todas. scripts: na ordem em que têm de rodar; a ordem vale para os comuns
  // (os de CLASSICOS, em ferramentas/modulos.mjs), que têm de vir antes dos módulos que usam os globais deles.
  // trechos: partes que só algumas páginas têm, em conteudo/<nome>.<trecho>.html
  // (relogio: no topo; nota: no rodapé; aviso: depois do conteúdo).
  // ferramenta: começo do rodapé; só a home, que fala do site todo, usa o plural.
  // dadosDoJogo: a página usa os dados gerados do jogo e mostra no rodapé de quando eles são.
  paginas: [
    {
      nome: 'home',
      rota: '/',
      titulo: 'Veldrass Tools',
      descricao: 'Veldrass Tools: ferramentas de fã para o Veldrass. Boss Watch com alertas, calculadora de farm, comparar pets, evoluir a forja e dicas de pontos.',
      estilos: ['/home.css'],
      ferramenta: 'Ferramentas',
      scripts: ['/calculadora/data.js', '/calculadora/calc-core.js', '/backup-core.js', '/backup.js', '/bosses.js', '/boss-core.js', '/home.js']
    },
    {
      nome: 'watch',
      rota: '/watch/',
      titulo: 'Boss Watch · Veldrass',
      descricao: 'Bosses de Veldrass no horário de Brasília: contagem regressiva, próximos surgimentos e alertas antes da entrada, inclusive com o site fechado.',
      marca: { nome: 'Boss Watch · Veldrass', lema: 'Horário de Brasília' },
      trechos: ['relogio', 'nota', 'aviso'],
      estilos: ['/watch/watch.css'],
      scripts: ['/bosses.js', '/boss-core.js', '/watch/watch-core.js', '/watch/agenda-core.js', '/watch/share-core.js', '/alerts.js', '/app.js']
    },
    {
      nome: 'calculadora',
      dadosDoJogo: true,
      rota: '/calculadora/',
      titulo: 'Calculadora de farm · Veldrass',
      descricao: 'Calculadora de farm do Veldrass: compare builds por XP/h, ouro/h e horas por item, e calcule a comida para world boss.',
      classe: 'calc-page',
      estilos: ['/ferramentas.css', '/calculadora/calc.css'],
      trechos: ['nota'],
      scripts: ['/calculadora/data.js', '/calculadora/calc-core.js', '/calculadora/boss.js', '/calculadora/importar-core.js',
        '/calculadora/importar-guia.js', '/calculadora/importar.js', '/calculadora/calc.js']
    },
    {
      nome: 'pets',
      dadosDoJogo: true,
      rota: '/pets/',
      titulo: 'Comparar pets · Veldrass',
      descricao: 'Compare dois pets do Veldrass e veja qual é melhor na caçada (PvE) e na arena (PvP).',
      classe: 'calc-page',
      estilos: ['/ferramentas.css', '/pets/pets.css'],
      scripts: ['/calculadora/data.js', '/calculadora/calc-core.js', '/calculadora/boss.js', '/pets/pets-core.js',
        '/calculadora/salvo.js', '/pets/pets.js']
    },
    {
      nome: 'forja',
      dadosDoJogo: true,
      rota: '/forja/',
      titulo: 'Evoluir a forja · Veldrass',
      descricao: 'Planeje a evolução da forja do Veldrass: XP de cada nível, materiais, tempo e o melhor método para subir.',
      classe: 'calc-page',
      estilos: ['/ferramentas.css', '/forja/forja.css'],
      scripts: ['/forja/data.js', '/forja/forja-core.js', '/forja/forja.js']
    },
    {
      nome: 'pontos',
      dadosDoJogo: true,
      rota: '/pontos/',
      titulo: 'Dicas de pontos · Veldrass',
      descricao: 'Descubra como distribuir os pontos de atributo do seu personagem no Veldrass: caçada (PvE), arena (PvP) e marcas do Bestiário.',
      classe: 'calc-page',
      estilos: ['/ferramentas.css', '/pontos/pontos.css'],
      scripts: ['/calculadora/data.js', '/calculadora/calc-core.js', '/calculadora/boss.js', '/pets/pets-core.js',
        '/calculadora/salvo.js', '/pontos/pontos-core.js', '/pontos/pontos.js']
    }
  ]
};
