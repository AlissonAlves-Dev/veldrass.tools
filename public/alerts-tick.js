// Relógio em um worker: o navegador atrasa os timers de abas em segundo plano, os de um worker bem menos.
setInterval(() => postMessage(0), 1000);
