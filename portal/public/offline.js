(function () {
  var retryBtn = document.getElementById('offline-retry-btn');
  var statusEl = document.getElementById('offline-status');

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  window.addEventListener('online', function () {
    setStatus('Conexão restabelecida. Recarregando o Rit Painel...');
    window.location.reload();
  });

  if (retryBtn) {
    retryBtn.addEventListener('click', function () {
      setStatus('Verificando conexão com o servidor...');
      if (navigator.onLine === false) {
        setStatus('Sem sinal no momento. Assim que a internet voltar, a página recarrega automaticamente.');
        return;
      }
      fetch('/manifest.webmanifest', { cache: 'no-store' })
        .then(function (res) {
          if (res && res.ok) {
            window.location.reload();
          } else {
            setStatus('Servidor ainda indisponível. Tente novamente em instantes.');
          }
        })
        .catch(function () {
          setStatus('Sem conexão no momento. Assim que a internet voltar, a página recarrega automaticamente.');
        });
    });
  }
})();
