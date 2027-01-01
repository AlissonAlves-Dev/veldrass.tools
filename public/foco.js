// Para quem navega pelo teclado: o foco de volta quando um pedaço da tela é redesenhado, e o link de pular para o conteúdo.
// Vai em todas as páginas.

// Redesenhar troca os elementos, e o foco que estava num deles cai no começo da página.
// Chame antes de redesenhar, e a função devolvida depois. O foco volta ao mesmo controle (o mesmo elemento ou o de mesmo id);
// se ele sumiu, ficou desligado ou o novo nasceu fora da tela (a tela não rola), vai para o que "reserva" devolver: um título ou um resumo, nunca um campo de texto,
// para o celular não abrir o teclado sozinho.
function guardarFoco(bloco) {
  const antes = document.activeElement;
  if (!antes || antes === document.body || !bloco || !bloco.contains(antes)) return () => {};
  const id = antes.id;
  return (reserva) => {
    const agora = document.activeElement;
    // Quem já foi para outro lugar (um cálculo demora) não é puxado de volta.
    if (agora && agora !== document.body && agora !== antes) return;
    const mesmo = antes.isConnected ? antes : id && document.getElementById(id);
    const naTela = (e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
    if (mesmo && !mesmo.disabled && mesmo.getClientRects().length && (mesmo === antes || naTela(mesmo))) {
      if (mesmo !== agora) mesmo.focus({ preventScroll: true });
      return;
    }
    const outro = reserva && reserva();
    if (!outro) return;
    if (!outro.matches('a[href], button, input, select, textarea, summary, [tabindex]')) outro.tabIndex = -1;
    outro.focus({ preventScroll: true });
  };
}

// O clique não muda o endereço: na calculadora, o # é do link compartilhado e mudar ele recarrega a página.
document.addEventListener('click', (evento) => {
  if (!evento.target.closest?.('a.pular')) return;
  evento.preventDefault();
  const conteudo = document.getElementById('conteudo');
  conteudo.focus({ preventScroll: true });
  conteudo.scrollIntoView({ block: 'start' });
});
