// Liga o service worker (offline e notificações). O template põe este arquivo em todas as páginas.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => console.error('Não foi possível ativar o modo offline:', error));
  });
}
