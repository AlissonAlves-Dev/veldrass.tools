// O que muda de uma página para outra. Depois de editar, rode `npm run paginas`.
// O miolo de cada página fica em conteudo/<nome>.html.

export const SITE = {
  base: 'https://veldrass-tools.vercel.app',

  // Menu das ferramentas: um lugar só para todas as páginas.
  menu: [
    { rota: '/watch/', rotulo: 'Boss Watch' },
    { rota: '/calculadora/', rotulo: 'Calculadora de farm' },
    { rota: '/pets/', rotulo: 'Comparar pets' },
    { rota: '/forja/', rotulo: 'Evoluir a forja' },
    { rota: '/pontos/', rotulo: 'Dicas de pontos' }
  ],

  // Marca do topo; cada página pode trocar o que precisar.
  marca: { nome: 'Veldrass Tools', lema: 'Ferramentas para jogadores' },

  // estilos: além do styles.css, que vai em todas. scripts: na ordem em que têm de rodar.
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
      scripts: ['/bosses.js', '/boss-core.js', '/alerts.js', '/app.js']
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
