// Um anunciador por página: o texto escondido #anuncio, o que o leitor de tela fala. Ele espera 1 s sem digitação e fala
// uma vez só. As seções de resultado não são regiões anunciadas: o leitor leria tudo de novo a cada tecla.
// Vai em todas as páginas.

const anuncios = new Map(); // assunto -> frase que espera a pausa; no mesmo assunto, vale a última
const mostrados = new Map(); // assunto -> o que a tela mostrava da última vez
let anuncioEspera = 0, anuncioLimpeza = 0;

function anunciar(frase, assunto = 'aviso') {
  anuncios.set(assunto, frase);
  esperarPausa();
}

// Para um resultado que é redesenhado a toda hora: só anuncia quando o que está na tela muda, e nunca na abertura da página.
function anunciarMudanca(assunto, naTela, frase) {
  const antes = mostrados.get(assunto);
  mostrados.set(assunto, naTela);
  if (antes !== undefined && antes !== naTela) anunciar(frase, assunto);
}

function esperarPausa() {
  window.clearTimeout(anuncioEspera);
  anuncioEspera = window.setTimeout(falarAnuncios, 1000);
}

function falarAnuncios() {
  anuncioEspera = 0;
  const alvo = document.getElementById('anuncio');
  const texto = [...anuncios.values()].join(' ').trim().replace(/\s+/g, ' ');
  anuncios.clear();
  if (!alvo || !texto) return;
  window.clearTimeout(anuncioLimpeza);
  alvo.textContent = ''; // esvazia antes: uma frase igual à anterior também precisa ser falada
  window.setTimeout(() => {
    alvo.textContent = texto;
    // Depois sai da página, para quem a percorre não topar com um texto velho.
    anuncioLimpeza = window.setTimeout(() => { alvo.textContent = ''; }, 10000);
  }, 50);
}

// Quem ainda está digitando adia a fala.
document.addEventListener('input', () => { if (anuncios.size) esperarPausa(); });
