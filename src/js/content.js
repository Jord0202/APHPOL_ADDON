(function () {
  'use strict';

  const UI_EVENT_CLICK = 'aesp:planificar-click';

  function renderLoading() {
    window.dispatchEvent(
      new CustomEvent('aesp:render', {
        detail: { state: 'loading' }
      })
    );
  }

  function renderError(message) {
    window.dispatchEvent(
      new CustomEvent('aesp:render', {
        detail: { state: 'error', error: message }
      })
    );
  }

  function renderMaterias(materias) {
    window.dispatchEvent(
      new CustomEvent('aesp:render', {
        detail: { state: 'success', materias }
      })
    );
  }

  async function handlePlanificar() {
    renderLoading();
    try {
      if (!window.AespScraper?.fetchMateriasDisponibles) {
        throw new Error('Servicio de scraping no inicializado');
      }
      const materias = await window.AespScraper.fetchMateriasDisponibles();
      renderMaterias(materias);
    } catch (error) {
      renderError(String(error.message || error));
    }
  }

  function init() {
    window.addEventListener(UI_EVENT_CLICK, handlePlanificar);
  }

  init();
})();
