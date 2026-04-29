(function () {
  'use strict';

  class AespSearchView {
    constructor(onChange) {
      this.onChange = typeof onChange === 'function' ? onChange : function () {};
      this.container = null;
      this.isMounted = false;
      this.state = {
        query: '',
        queryTokens: [],
        queryDraft: '',
        groupBy: 'tipoCredito',
        tipoCredito: 'ALL',
        horaInicio: '',
        horaFin: ''
      };
      this.isPanelOpen = false;
      this.handleInput = this.handleInput.bind(this);
      this.handleKeyDown = this.handleKeyDown.bind(this);
      this.handleClick = this.handleClick.bind(this);
      this.handleFocus = this.handleFocus.bind(this);
      this.handleDocumentClick = this.handleDocumentClick.bind(this);
      this.handleDocumentKeyDown = this.handleDocumentKeyDown.bind(this);
    }

    mount(container) {
      if (this.container === container && this.isMounted) {
        return;
      }
      this.container = container;
      this.render();
      this.isMounted = true;
      document.addEventListener('click', this.handleDocumentClick);
      document.addEventListener('keydown', this.handleDocumentKeyDown);
    }

    setState(partial) {
      this.state = {
        ...this.state,
        ...partial
      };
      this.updateActiveFilters();
      this.onChange(this.getState());
    }

    getState() {
      return {
        ...this.state
      };
    }

    clear() {
      this.state = {
        query: '',
        queryTokens: [],
        queryDraft: '',
        groupBy: 'tipoCredito',
        tipoCredito: 'ALL',
        horaInicio: '',
        horaFin: ''
      };
      this.setPanelOpen(false);
      this.syncControlsFromState();
      this.updateActiveFilters();
      this.onChange(this.getState());
    }

    setPanelOpen(isOpen) {
      this.isPanelOpen = !!isOpen;
      if (!this.container) {
        return;
      }
      const panel = this.container.querySelector('.aesp-searchview-panel');
      const toggle = this.container.querySelector('[data-action="toggle-panel"]');
      if (panel) {
        panel.classList.toggle('is-open', this.isPanelOpen);
      }
      if (toggle) {
        toggle.setAttribute('aria-expanded', String(this.isPanelOpen));
      }
    }

    togglePanel() {
      this.setPanelOpen(!this.isPanelOpen);
    }

    syncControlsFromState() {
      if (!this.container) {
        return;
      }
      const queryInput = this.container.querySelector('[data-action="search-query"]');
      if (queryInput) queryInput.value = this.state.queryDraft || '';
      const groupSelect = this.container.querySelector('[data-action="group-by"]');
      if (groupSelect) groupSelect.value = this.state.groupBy;
      const creditSelect = this.container.querySelector('[data-action="tipo-credito"]');
      if (creditSelect) creditSelect.value = this.state.tipoCredito;
      const startInput = this.container.querySelector('[data-action="hora-inicio"]');
      if (startInput) startInput.value = this.state.horaInicio;
      const endInput = this.container.querySelector('[data-action="hora-fin"]');
      if (endInput) endInput.value = this.state.horaFin;
    }

    updateActiveFilters() {
      if (!this.container) {
        return;
      }

      const queryTokens = Array.isArray(this.state.queryTokens) ? this.state.queryTokens : [];
      const queryChipsHost = this.container.querySelector('.aesp-searchview-query-chips');
      if (queryChipsHost) {
        if (queryTokens.length === 0) {
          queryChipsHost.innerHTML = '';
        } else {
          queryChipsHost.innerHTML = queryTokens
            .map((token, index) => `
              <span class="aesp-searchview-chip aesp-searchview-chip-query">
                ${this.escape(token)}
                <button type="button" class="aesp-searchview-chip-close" data-action="remove-query-token" data-token-index="${index}">&times;</button>
              </span>
            `)
            .join('<span class="aesp-searchview-or">OR</span>');
        }
      }

      const showCompact = queryTokens.length > 0 || String(this.state.queryDraft || '').trim().length > 0;
      const searchBox = this.container.querySelector('.aesp-searchview-searchbox');
      if (searchBox) {
        searchBox.classList.toggle('has-query', showCompact);
      }

      const chips = [];
      if (this.state.tipoCredito && this.state.tipoCredito !== 'ALL') {
        chips.push({ key: 'tipoCredito', label: `Tipo: ${this.state.tipoCredito}` });
      }
      if (this.state.horaInicio) {
        chips.push({ key: 'horaInicio', label: `Inicio >= ${this.state.horaInicio}` });
      }
      if (this.state.horaFin) {
        chips.push({ key: 'horaFin', label: `Fin <= ${this.state.horaFin}` });
      }

      const chipsHost = this.container.querySelector('.aesp-searchview-chips');
      if (!chipsHost) {
        return;
      }

      if (chips.length === 0) {
        chipsHost.innerHTML = '';
        return;
      }

      chipsHost.innerHTML = chips
        .map((chip) => `
          <span class="aesp-searchview-chip">
            ${this.escape(chip.label)}
            <button type="button" class="aesp-searchview-chip-close" data-action="remove-chip" data-chip="${this.escape(chip.key)}">&times;</button>
          </span>
        `)
        .join('');
    }

    render() {
      if (!this.container) {
        return;
      }

      this.container.innerHTML = `
          <div class="aesp-searchview">
          <div class="aesp-searchview-topbar">
            <div class="aesp-searchview-searchbox">
              <span class="aesp-searchview-icon">⌕</span>
              <div class="aesp-searchview-query-chips"></div>
              <input type="search" class="aesp-searchview-input" data-action="search-query" placeholder="Buscar..." value="${this.escape(this.state.queryDraft || '')}" />
            </div>
            <button type="button" class="aesp-searchview-toggle" data-action="toggle-panel" aria-expanded="${this.isPanelOpen ? 'true' : 'false'}">▾</button>
          </div>
          <div class="aesp-searchview-chips"></div>
          <div class="aesp-searchview-panel ${this.isPanelOpen ? 'is-open' : ''}">
            <div class="aesp-searchview-col">
              <div class="aesp-searchview-col-title">Filtros</div>
              <label class="aesp-searchview-field">
                <span>Tipo de credito</span>
                <select class="aesp-searchview-select" data-action="tipo-credito">
                  <option value="ALL" ${this.state.tipoCredito === 'ALL' ? 'selected' : ''}>Todos</option>
                  <option value="ITINERARIO" ${this.state.tipoCredito === 'ITINERARIO' ? 'selected' : ''}>ITINERARIO</option>
                  <option value="TEORICO" ${this.state.tipoCredito === 'TEORICO' ? 'selected' : ''}>TEORICO</option>
                  <option value="PRACTICO" ${this.state.tipoCredito === 'PRACTICO' ? 'selected' : ''}>PRACTICO</option>
                  <option value="LABORATORIO" ${this.state.tipoCredito === 'LABORATORIO' ? 'selected' : ''}>LABORATORIO</option>
                  <option value="PROFESIONAL" ${this.state.tipoCredito === 'PROFESIONAL' ? 'selected' : ''}>PROFESIONAL</option>
                  <option value="COMPLEMENTARIA" ${this.state.tipoCredito === 'COMPLEMENTARIA' ? 'selected' : ''}>COMPLEMENTARIA</option>
                  <option value="HUMANIDADES" ${this.state.tipoCredito === 'HUMANIDADES' ? 'selected' : ''}>HUMANIDADES</option>
                </select>
              </label>
              <label class="aesp-searchview-field">
                <span>Hora inicio</span>
                <input type="time" class="aesp-searchview-input-time" data-action="hora-inicio" value="${this.escape(this.state.horaInicio)}" />
              </label>
              <label class="aesp-searchview-field">
                <span>Hora fin</span>
                <input type="time" class="aesp-searchview-input-time" data-action="hora-fin" value="${this.escape(this.state.horaFin)}" />
              </label>
            </div>
            <div class="aesp-searchview-col">
              <div class="aesp-searchview-col-title">Agrupar por</div>
              <label class="aesp-searchview-field">
                <span>Vista</span>
                <select class="aesp-searchview-select" data-action="group-by">
                  <option value="tipoCredito" ${this.state.groupBy === 'tipoCredito' ? 'selected' : ''}>Tipo de credito</option>
                  <option value="none" ${this.state.groupBy === 'none' ? 'selected' : ''}>Sin agrupar</option>
                </select>
              </label>
            </div>
            <div class="aesp-searchview-col">
              <div class="aesp-searchview-col-title">Favoritos</div>
              <button type="button" class="aesp-searchview-clear" data-action="search-clear">Limpiar busqueda actual</button>
              <span class="aesp-searchview-hint">Busqueda, filtros y agrupacion estilo Odoo.</span>
            </div>
          </div>
        </div>
      `;

      const controls = this.container.querySelectorAll('[data-action="search-query"], [data-action="group-by"], [data-action="tipo-credito"], [data-action="hora-inicio"], [data-action="hora-fin"]');
      controls.forEach((element) => {
        element.addEventListener('input', this.handleInput);
        element.addEventListener('change', this.handleInput);
        element.addEventListener('focus', this.handleFocus);
      });

      const root = this.container.querySelector('.aesp-searchview');
      if (root) {
        root.addEventListener('click', this.handleClick);
      }

      const queryInput = this.container.querySelector('[data-action="search-query"]');
      if (queryInput) {
        queryInput.addEventListener('keydown', this.handleKeyDown);
        queryInput.addEventListener('blur', (e) => {
          const val = String(e.target.value || '').trim();
          if (val) {
            this.addQueryToken(val);
          }
        });
      }

      this.updateActiveFilters();
    }

    handleDocumentKeyDown(event) {
      if (!this.container || !event) return;
      const key = event.key;
      if (key !== ' ' && key !== 'Enter') return;
      const input = this.container.querySelector('[data-action="search-query"]');
      if (!input) return;
      if (document.activeElement === input) return; // handled by input itself
      const val = String(input.value || '').trim();
      if (val) {
        this.addQueryToken(val);
      }
    }

    handleInput(event) {
      const target = event.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }

      const action = target.getAttribute('data-action');
      if (action === 'search-query') {
        const nextDraft = String(target.value || '');
        this.setState({ query: nextDraft, queryDraft: nextDraft });
        if (nextDraft.trim().length > 0 || (Array.isArray(this.state.queryTokens) && this.state.queryTokens.length > 0)) {
          this.setPanelOpen(false);
        }
      } else if (action === 'group-by') {
        this.setState({ groupBy: target.value });
      } else if (action === 'tipo-credito') {
        this.setState({ tipoCredito: target.value });
      } else if (action === 'hora-inicio') {
        this.setState({ horaInicio: target.value });
      } else if (action === 'hora-fin') {
        this.setState({ horaFin: target.value });
      }
    }

    handleKeyDown(event) {
      const target = event.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }

      if (target.getAttribute('data-action') !== 'search-query') {
        return;
      }

      const rawValue = String(target.value || '');
      const value = rawValue.trim();

      if (event.key === 'Backspace' && value.length === 0) {
        const tokens = Array.isArray(this.state.queryTokens) ? [...this.state.queryTokens] : [];
        if (tokens.length > 0) {
          event.preventDefault();
          tokens.pop();
          this.setState({
            queryTokens: tokens,
            query: this.state.queryDraft || ''
          });
          this.syncControlsFromState();
        }
        return;
      }

      if (!value) {
        return;
      }

      const commitKeys = ['Enter', 'Tab', ','];
      if (commitKeys.includes(event.key) || (event.key === ' ' && value.length > 1)) {
        event.preventDefault();
        this.addQueryToken(value);
      }
    }

    addQueryToken(rawValue) {
      const token = String(rawValue || '').trim();
      if (!token) {
        return;
      }

      const currentTokens = Array.isArray(this.state.queryTokens) ? [...this.state.queryTokens] : [];
      const exists = currentTokens.some((item) => item.toLowerCase() === token.toLowerCase());
      if (!exists) {
        currentTokens.push(token);
      }

      this.setState({
        queryTokens: currentTokens,
        queryDraft: '',
        query: token
      });
      this.setPanelOpen(false);
      this.syncControlsFromState();
    }

    removeQueryToken(index) {
      const tokens = Array.isArray(this.state.queryTokens) ? [...this.state.queryTokens] : [];
      if (!Number.isInteger(index) || index < 0 || index >= tokens.length) {
        return;
      }

      tokens.splice(index, 1);
      this.setState({
        queryTokens: tokens,
        query: this.state.queryDraft || ''
      });
    }

    handleClick(event) {
      const target = event.target;
      if (!(target instanceof HTMLElement)) {
        return;
      }

      const actionElement = target.closest('[data-action]');
      const action = actionElement ? actionElement.getAttribute('data-action') : null;

      const clickedSearchBox = target.closest('.aesp-searchview-searchbox');
      if (clickedSearchBox && !action) {
        const input = this.container ? this.container.querySelector('[data-action="search-query"]') : null;
        if (input && typeof input.focus === 'function') {
          input.focus();
        }
      }

      if (action === 'search-clear') {
        this.clear();
      }

      if (action === 'toggle-panel') {
        this.togglePanel();
      }

      if (action === 'remove-chip') {
        const key = actionElement ? actionElement.getAttribute('data-chip') : null;
        if (key === 'tipoCredito') {
          this.setState({ tipoCredito: 'ALL' });
        } else if (key === 'horaInicio') {
          this.setState({ horaInicio: '' });
        } else if (key === 'horaFin') {
          this.setState({ horaFin: '' });
        }
        this.syncControlsFromState();
      }

      if (action === 'remove-query-token') {
        const idx = Number(actionElement ? actionElement.getAttribute('data-token-index') : -1);
        this.removeQueryToken(idx);
      }
    }

    handleFocus(event) {
      const target = event && event.target instanceof HTMLElement ? event.target : null;
      const action = target ? target.getAttribute('data-action') : '';
      if (action ) {
        this.setPanelOpen(true);
      }
    }

    handleDocumentClick(event) {
      if (!this.container || !event.target) {
        return;
      }
      if (this.container.contains(event.target)) {
        return;
      }
      this.setPanelOpen(false);
    }

    escape(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }
  }

  window.AespSearchView = AespSearchView;
})();