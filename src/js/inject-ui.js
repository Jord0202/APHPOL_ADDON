(function () {
  'use strict';

  const MENU_ROOT_SELECTOR = '#ctl00_smenu > li.dropdown > ul.nav.nav-pills.nav-stacked';
  const MAIN_VIEW_ID = 'aesp-main-view';
  const MAIN_BODY_SELECTOR = '.aesp-main-body';
  const SEARCH_BODY_SELECTOR = '.aesp-search-body';
  const MENU_ITEM_ID = 'aesp-planificador-item';
  const PAGE_SIZE = 15;
  const TAB_MATERIAS = 'materias';
  const TAB_HORARIO = 'horario';
  const TAB_EXAMENES = 'examenes';
  const EXAM_SLOT_MINUTES = 30;
  const EXAM_SLOT_HEIGHT = 40;
  const EXAM_COLOR_PALETTE = ['#d9e8f5', '#c9ddf0', '#b8d2ea', '#a7c6e3', '#e8dfc8', '#efe8d6', '#e2e8f0', '#f1f5f9'];
  const EXAM_TYPE_PAGES = ['Parcial', 'Final', 'Mejoramiento'];
  const EXAM_TIME_COLUMN_WIDTH = 62;
  const MENU_SELECTED_CLASS = 'aesp-menu-selected';
  const MENU_STYLE_ID = 'aesp-menu-style';
  let examExportMenu = null;
  let currentMaterias = [];
  let currentPage = 1;
  let coursesWizard = null;
  let scheduleManager = null;
  let searchView = null;
  let groupPageByName = {};
  let collapsedGroups = {};
  let searchState = {
    query: '',
    queryTokens: [],
    queryDraft: '',
    groupBy: 'tipoCredito',
    tipoCredito: 'ALL',
    horaInicio: '',
    horaFin: ''
  };
  let examTypePageIndex = 0;
  let activeTab = TAB_MATERIAS;

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function ensureMenuStyles() {
    if (document.getElementById(MENU_STYLE_ID)) {
      return;
    }

    const style = document.createElement('style');
    style.id = MENU_STYLE_ID;
    style.textContent = `
      #${MENU_ITEM_ID} > a {
        display: block;
        padding: 6px 12px;
        border-radius: 6px;
        color: #00447b;
        font-weight: 700;
        transition: color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease;
      }

      #${MENU_ITEM_ID} > a:hover,
      #${MENU_ITEM_ID}.${MENU_SELECTED_CLASS} > a {
        color: #f4b400 !important;
      }

      #${MENU_ITEM_ID} > a:hover {
        background: #f3f4f6 !important;
        box-shadow: 0 4px 10px rgba(15, 23, 42, 0.12);
        transform: translateY(-1px);
      }

      #${MENU_ITEM_ID}.${MENU_SELECTED_CLASS} > a {
        background: transparent !important;
      }

      #${MENU_ITEM_ID} > a:focus {
        background: transparent !important;
        outline: none;
      }

      #${MENU_ITEM_ID}.${MENU_SELECTED_CLASS} > a {
        box-shadow: none !important;
      }
      /* Make inputs inside the injected UI more readable */
      .aesp-main-view input, .aesp-main-view select, .aesp-main-view textarea, .aesp-searchview-input {
        font-size: 12px !important;
      }
    `;

    document.head.appendChild(style);
  }

  /**
   * MODIFICACIÓN 1: Identificar el contenedor central.
   * Buscamos el div que contiene la tabla original para poder sobreescribirlo.
   */
  function findRightHost() {
    return document.getElementById('ctl00_contenido_UpdatePanel1') || 
           document.getElementById('ctl00_contenido') ||
           document.querySelector('.col-md-9'); 
  }

  function ensureMainView() {
    let view = document.getElementById(MAIN_VIEW_ID);
    if (view) return view;

    const host = findRightHost();
    if (!host) return null;

    host.innerHTML = ''; 

    const newView = document.createElement('div');
    newView.id = MAIN_VIEW_ID;
    newView.className = 'aesp-main-view';
    
    newView.innerHTML = `
      <div style="padding: 20px; background: white; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
        <h2 style="color: #00447b; font-weight: bold; margin-top: 0;">Planificador de Horario</h2>
        <hr />
        <div class="aesp-tabs">
          <button type="button" class="aesp-tab is-active" data-action="switch-tab" data-tab="materias">Materias</button>
          <button type="button" class="aesp-tab" data-action="switch-tab" data-tab="horario">Horario</button>
          <button type="button" class="aesp-tab" data-action="switch-tab" data-tab="examenes">Horario de Examenes</button>
        </div>
        <div class="aesp-tab-panel is-active" data-panel="materias">
          <div class="aesp-search-body"></div>
          <div class="aesp-main-body">Seleccione una opción para comenzar...</div>
        </div>
        <div class="aesp-tab-panel" data-panel="horario">
          <div class="aesp-horario-body"></div>
        </div>
        <div class="aesp-tab-panel" data-panel="examenes">
          <div class="aesp-examenes-body"></div>
        </div>
      </div>
    `;

    host.appendChild(newView);
    ensureScheduleManager();
    return newView;
  }

  function ensureSearchView() {
    const view = document.getElementById(MAIN_VIEW_ID);
    if (!view || !window.AespSearchView) {
      return;
    }

    const searchBody = view.querySelector(SEARCH_BODY_SELECTOR);
    if (!searchBody) {
      return;
    }

    if (!searchView) {
      searchView = new window.AespSearchView((state) => {
        searchState = state;
        if (scheduleManager) {
          scheduleManager.setTimeFilter({
            horaInicio: state.horaInicio,
            horaFin: state.horaFin
          });
        }
        currentPage = 1;
        groupPageByName = {};
        renderMateriasContent();
      });
      searchView.mount(searchBody);
      return;
    }

    if (searchView.container !== searchBody) {
      searchView.mount(searchBody);
    }
    if (scheduleManager) {
      scheduleManager.setTimeFilter({
        horaInicio: searchState.horaInicio,
        horaFin: searchState.horaFin
      });
    }
  }
  function ensureScheduleManager() {
    const view = document.getElementById(MAIN_VIEW_ID);
    if (!view) {
      return;
    }

      if (!scheduleManager) {
      if (!window.AespScheduleManager) {
        return;
      }
      scheduleManager = new window.AespScheduleManager();
    }

    const horarioBody = view.querySelector('.aesp-horario-body');
    if (horarioBody) {
      scheduleManager.mount(horarioBody);
    }
  }

  function setActiveTab(tabName) {
    activeTab = tabName;
    const view = ensureMainView();
    if (!view) {
      return;
    }

    const tabs = view.querySelectorAll('.aesp-tab');
    tabs.forEach((tab) => {
      const isActive = tab.getAttribute('data-tab') === tabName;
      tab.classList.toggle('is-active', isActive);
    });

    const panels = view.querySelectorAll('.aesp-tab-panel');
    panels.forEach((panel) => {
      const isActive = panel.getAttribute('data-panel') === tabName;
      panel.classList.toggle('is-active', isActive);
    });

    if (tabName === TAB_HORARIO) {
      ensureScheduleManager();
      return;
    }

    if (tabName === TAB_EXAMENES) {
      ensureScheduleManager();
      renderExamenesContent();
    }
  }

  function parseExamSlot(examValue) {
    const match = String(examValue || '').match(
      /(\d{1,2})\/(\d{1,2})\/(\d{4})\s*-\s*(\d{1,2}:\d{2})\s*[aA]\s*(\d{1,2}:\d{2})/
    );
    if (!match) {
      return null;
    }

    const day = parseInt(match[1], 10);
    const month = parseInt(match[2], 10) - 1;
    const year = parseInt(match[3], 10);
    const startText = match[4];
    const endText = match[5];
    const startMinutes = parseTimeToMinutes(startText);
    const endMinutes = parseTimeToMinutes(endText);
    if (
      !Number.isInteger(day) ||
      !Number.isInteger(month) ||
      !Number.isInteger(year) ||
      !Number.isInteger(startMinutes) ||
      !Number.isInteger(endMinutes) ||
      endMinutes <= startMinutes
    ) {
      return null;
    }

    const dateObj = new Date(year, month, day);
    return {
      dateObj,
      dateKey: `${String(day).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`,
      startMinutes,
      endMinutes,
      startText,
      endText,
      label: String(examValue || '').trim()
    };
  }

  function floorToExamSlot(minutes) {
    return Math.floor(minutes / EXAM_SLOT_MINUTES) * EXAM_SLOT_MINUTES;
  }

  function ceilToExamSlot(minutes) {
    return Math.ceil(minutes / EXAM_SLOT_MINUTES) * EXAM_SLOT_MINUTES;
  }

  function formatExamMinutes(totalMinutes) {
    const hour = Math.floor(totalMinutes / 60);
    const minute = totalMinutes % 60;
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }

  function formatExamDayHeader(dateObj, dateKey) {
    const names = ['Domingo', 'Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes', 'Sabado'];
    const dayName = names[dateObj.getDay()] || '';
    return `${dayName} ${dateKey}`;
  }

  function formatExamDayShort(dateObj, dateKey) {
    const names = ['Dom', 'Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab'];
    const dayName = names[dateObj.getDay()] || '';
    return `${dayName} ${dateKey}`;
  }

  function buildDateRange(startDate, endDate) {
    const dates = [];
    const current = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    const limit = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
    while (current.getTime() <= limit.getTime()) {
      dates.push(new Date(current.getFullYear(), current.getMonth(), current.getDate()));
      current.setDate(current.getDate() + 1);
    }
    return dates;
  }

  function renderExamenesContent() {
    const view = ensureMainView();
    if (!view) {
      return;
    }

    const host = view.querySelector('.aesp-examenes-body');
    if (!host) {
      return;
    }

    ensureScheduleManager();
    if (!scheduleManager) {
      host.innerHTML = '<div class="aesp-schedule-empty">No se pudo inicializar el horario de examenes.</div>';
      return;
    }

    const entries = typeof scheduleManager.getEntries === 'function'
      ? scheduleManager.getEntries()
      : (Array.isArray(scheduleManager.entries) ? scheduleManager.entries : []);

    if (entries.length === 0) {
      host.innerHTML = '<div class="aesp-schedule-empty">Agrega materias para ver el horario de examenes.</div>';
      return;
    }

    const examEvents = [];
    entries.forEach((entry) => {
      const examenes = entry?.examenes || {};
      const pairs = [
        { tipo: 'Parcial', valor: String(examenes.parcial || '').trim() },
        { tipo: 'Final', valor: String(examenes.final || '').trim() },
        { tipo: 'Mejoramiento', valor: String(examenes.mejoramiento || examenes.mejora || '').trim() }
      ];

      pairs.forEach((item) => {
        if (!item.valor || item.valor.toLowerCase() === 'no disponible' || item.valor.toLowerCase() === 'n/a') {
          return;
        }

        const slot = parseExamSlot(item.valor);
        if (!slot) {
          return;
        }

        const colorSeed = `${entry.codigoMateria || ''}${entry.numeroParalelo || ''}`;
        const colorIndex = Math.abs(colorSeed.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)) % EXAM_COLOR_PALETTE.length;

        examEvents.push({
          id: `${entry.codigoMateria}-${entry.numeroParalelo}-${item.tipo}`,
          tipo: item.tipo,
          horario: item.valor,
          ...slot,
          codigoMateria: entry.codigoMateria || 'N/A',
          nombreMateria: entry.nombreMateria || 'N/A',
          paralelo: entry.numeroParalelo || 'N/A',
          profesor: entry.profesor || 'N/A',
          color: EXAM_COLOR_PALETTE[colorIndex]
        });
      });
    });

    if (examEvents.length === 0) {
      host.innerHTML = '<div class="aesp-schedule-empty">No hay informacion de examenes disponible para las materias agregadas.</div>';
      return;
    }

    if (examTypePageIndex < 0 || examTypePageIndex >= EXAM_TYPE_PAGES.length) {
      examTypePageIndex = 0;
    }

    const currentExamType = EXAM_TYPE_PAGES[examTypePageIndex];
    const examEventsFiltered = examEvents.filter((event) => event.tipo === currentExamType);

    if (examEventsFiltered.length === 0) {
      host.innerHTML = `
        <div class="aesp-schedule-header">
          <div class="aesp-schedule-title">Horario de Examenes</div>
          <div class="aesp-schedule-actions">
            <span class="aesp-schedule-type-label">${escapeHtml(currentExamType)}</span>
            <div style="display:flex; border:1px solid #cbd5e1; border-radius:6px; overflow:hidden;">
              <button type="button" data-action="exam-type-prev" ${examTypePageIndex <= 0 ? 'disabled' : ''} style="width:28px; height:28px; border:none; border-right:1px solid #cbd5e1; background:${examTypePageIndex <= 0 ? '#f1f5f9' : '#334155'}; color:${examTypePageIndex <= 0 ? '#94a3b8' : '#ffffff'}; cursor:${examTypePageIndex <= 0 ? 'not-allowed' : 'pointer'};">&#8249;</button>
              <button type="button" data-action="exam-type-next" ${examTypePageIndex >= EXAM_TYPE_PAGES.length - 1 ? 'disabled' : ''} style="width:28px; height:28px; border:none; background:${examTypePageIndex >= EXAM_TYPE_PAGES.length - 1 ? '#f1f5f9' : '#334155'}; color:${examTypePageIndex >= EXAM_TYPE_PAGES.length - 1 ? '#94a3b8' : '#ffffff'}; cursor:${examTypePageIndex >= EXAM_TYPE_PAGES.length - 1 ? 'not-allowed' : 'pointer'};">&#8250;</button>
            </div>
            <div class="aesp-exam-export-host" data-exam-export-host></div>
          </div>
        </div>
        <div class="aesp-schedule-empty">No hay examenes para la vista ${escapeHtml(currentExamType)}.</div>
      `;
      ensureExamExportMenu(view, currentExamType, []);
      return;
    }

    examEventsFiltered.sort((a, b) => {
      const byDate = a.dateObj.getTime() - b.dateObj.getTime();
      if (byDate !== 0) {
        return byDate;
      }
      const byStart = a.startMinutes - b.startMinutes;
      if (byStart !== 0) {
        return byStart;
      }
      const byCode = String(a.codigoMateria).localeCompare(String(b.codigoMateria), 'es');
      if (byCode !== 0) {
        return byCode;
      }
      return String(a.tipo).localeCompare(String(b.tipo), 'es');
    });

    const dateMap = new Map();
    examEventsFiltered.forEach((event) => {
      if (!dateMap.has(event.dateKey)) {
        dateMap.set(event.dateKey, event.dateObj);
      }
    });

    const allDates = buildDateRange(
      new Date(Math.min(...examEventsFiltered.map((e) => e.dateObj.getTime()))),
      new Date(Math.max(...examEventsFiltered.map((e) => e.dateObj.getTime())))
    );

    const dateKeys = allDates.map((dateObj) => {
      const key = `${String(dateObj.getDate()).padStart(2, '0')}/${String(dateObj.getMonth() + 1).padStart(2, '0')}/${dateObj.getFullYear()}`;
      if (!dateMap.has(key)) {
        dateMap.set(key, dateObj);
      }
      return key;
    });

    const minStart = Math.min(...examEventsFiltered.map((e) => e.startMinutes));
    const maxEnd = Math.max(...examEventsFiltered.map((e) => e.endMinutes));
    const calendarStart = Math.max(6 * 60, floorToExamSlot(minStart));
    const calendarEnd = Math.min(23 * 60, ceilToExamSlot(maxEnd));
    const slotCount = Math.max(1, (calendarEnd - calendarStart) / EXAM_SLOT_MINUTES);

    const timeLabels = [];
    for (let t = calendarStart; t < calendarEnd; t += EXAM_SLOT_MINUTES) {
      timeLabels.push(`<div class="aesp-calendar-time-cell">${escapeHtml(formatExamMinutes(t))}</div>`);
    }

    const dayHeaders = dateKeys
      .map((dateKey) => `<div class="aesp-calendar-day-head">${escapeHtml(formatExamDayShort(dateMap.get(dateKey), dateKey))}</div>`)
      .join('');

    const dayColumns = dateKeys
      .map((dateKey) => {
        const dayEvents = examEventsFiltered.filter((event) => event.dateKey === dateKey);
        const blocks = dayEvents
          .map((event) => {
            const top = ((event.startMinutes - calendarStart) / EXAM_SLOT_MINUTES) * EXAM_SLOT_HEIGHT;
            const height = Math.max(30, ((event.endMinutes - event.startMinutes) / EXAM_SLOT_MINUTES) * EXAM_SLOT_HEIGHT - 4);

            return `
              <article class="aesp-calendar-event" style="top:${top}px;height:${height}px;background:${escapeHtml(event.color)};">
                <button type="button" class="aesp-calendar-remove" data-action="remove-schedule-course" data-codigo="${escapeHtml(event.codigoMateria)}" data-paralelo="${escapeHtml(event.paralelo)}">&times;</button>
                <div class="aesp-calendar-event-title">${escapeHtml(event.nombreMateria)}</div>
                <div class="aesp-calendar-event-line">${escapeHtml(event.tipo)}</div>
                <div class="aesp-calendar-event-line">${escapeHtml(event.startText)} - ${escapeHtml(event.endText)}</div>
                <div class="aesp-calendar-event-line">Par: ${escapeHtml(event.paralelo)}</div>
              </article>
            `;
          })
          .join('');

        return `
          <div class="aesp-calendar-day-col" style="height:${slotCount * EXAM_SLOT_HEIGHT}px;">
            <div class="aesp-calendar-lines"></div>
            ${blocks}
          </div>
        `;
      })
      .join('');

    host.innerHTML = `
      <div class="aesp-schedule-header">
        <div class="aesp-schedule-title">Horario de Examenes</div>
        <div class="aesp-schedule-actions">
          <span class="aesp-schedule-type-label">${escapeHtml(currentExamType)}</span>
          <div style="display:flex; border:1px solid #cbd5e1; border-radius:6px; overflow:hidden;">
            <button type="button" data-action="exam-type-prev" ${examTypePageIndex <= 0 ? 'disabled' : ''} style="width:28px; height:28px; border:none; border-right:1px solid #cbd5e1; background:${examTypePageIndex <= 0 ? '#f1f5f9' : '#334155'}; color:${examTypePageIndex <= 0 ? '#94a3b8' : '#ffffff'}; cursor:${examTypePageIndex <= 0 ? 'not-allowed' : 'pointer'};">&#8249;</button>
            <button type="button" data-action="exam-type-next" ${examTypePageIndex >= EXAM_TYPE_PAGES.length - 1 ? 'disabled' : ''} style="width:28px; height:28px; border:none; background:${examTypePageIndex >= EXAM_TYPE_PAGES.length - 1 ? '#f1f5f9' : '#334155'}; color:${examTypePageIndex >= EXAM_TYPE_PAGES.length - 1 ? '#94a3b8' : '#ffffff'}; cursor:${examTypePageIndex >= EXAM_TYPE_PAGES.length - 1 ? 'not-allowed' : 'pointer'};">&#8250;</button>
          </div>
          <div class="aesp-exam-export-host" data-exam-export-host></div>
        </div>
      </div>
      <div class="aesp-calendar-wrap">
        <div class="aesp-calendar-head" style="grid-template-columns: ${EXAM_TIME_COLUMN_WIDTH}px repeat(${dateKeys.length}, minmax(0, 1fr));">
          <div class="aesp-calendar-time-head">Hora</div>
          ${dayHeaders}
        </div>
        <div class="aesp-calendar-body" style="grid-template-columns: ${EXAM_TIME_COLUMN_WIDTH}px repeat(${dateKeys.length}, minmax(0, 1fr)); height:${slotCount * EXAM_SLOT_HEIGHT}px;">
          <div class="aesp-calendar-time-col">${timeLabels.join('')}</div>
          ${dayColumns}
        </div>
      </div>
    `;

    const exportDayHeaders = dateKeys.map((dateKey) => formatExamDayShort(dateMap.get(dateKey), dateKey));

    ensureExamExportMenu(view, currentExamType, examEventsFiltered, {
      days: exportDayHeaders,
      dayKeys: dateKeys,
      dayHeaders: exportDayHeaders,
      timeLabels: Array.from({ length: slotCount }, (_, index) => formatExamMinutes(calendarStart + (index * EXAM_SLOT_MINUTES))),
      calendarStart,
      calendarEnd,
      slotMinutes: EXAM_SLOT_MINUTES
    });
  }

  function ensureExamExportMenu(view, examType, examEvents, calendarInfo) {
    const exportHost = view.querySelector('[data-exam-export-host]');
    if (!exportHost || !window.AespExportMenu) {
      return;
    }

    const dayKeys = Array.isArray(calendarInfo?.dayKeys) ? calendarInfo.dayKeys : (Array.isArray(calendarInfo?.days) ? calendarInfo.days : []);
    const dayHeaders = Array.isArray(calendarInfo?.dayHeaders) && calendarInfo.dayHeaders.length === dayKeys.length
      ? calendarInfo.dayHeaders
      : dayKeys;
    const timeLabels = Array.isArray(calendarInfo?.timeLabels) ? calendarInfo.timeLabels : [];
    const calendarStart = Number.isFinite(calendarInfo?.calendarStart) ? calendarInfo.calendarStart : 0;
    const slotMinutes = Number.isFinite(calendarInfo?.slotMinutes) ? calendarInfo.slotMinutes : EXAM_SLOT_MINUTES;
    const cells = {};
    examEvents.forEach((event) => {
      const startIndex = Math.max(0, Math.round((event.startMinutes - calendarStart) / slotMinutes));
      const endIndex = Math.max(startIndex + 1, Math.round((event.endMinutes - calendarStart) / slotMinutes));
      const duration = Math.max(1, endIndex - startIndex);
      const text = [event.nombreMateria, `Paralelo ${event.paralelo}`, event.profesor].filter(Boolean).join('\n');
      for (let index = 0; index < duration; index += 1) {
        const timeLabel = timeLabels[startIndex + index];
        if (!timeLabel) {
          break;
        }
        const key = `${event.dateKey}::${timeLabel}`;
        if (index === 0) {
          cells[key] = { text, rowspan: duration, color: event.color };
        } else {
          cells[key] = null;
        }
      }
    });

    const dataProvider = () => ({
      title: `Horario de Examenes - ${examType}`,
      fileBaseName: `horario_examenes_${String(examType || 'vista').toLowerCase()}`,
      layout: 'calendar',
      days: dayHeaders,
      dayKeys,
      dayHeaders,
      timeLabels,
      cells
    });

    if (!examExportMenu) {
      examExportMenu = new window.AespExportMenu();
    }

    examExportMenu.mount(exportHost, dataProvider);
  }

  function setBodyHtml(html) {
    const view = ensureMainView();
    if (!view) return;
    const body = view.querySelector(MAIN_BODY_SELECTOR);
    if (!body) return;
    body.innerHTML = html;
  }

  // --- Funciones de Renderizado ---
  function renderLoading() {
    setActiveTab(TAB_MATERIAS);
    setBodyHtml('<div style="text-align:center; padding: 20px;"><strong>Cargando materias...</strong></div>');
  }

  function renderError(error) {
    setActiveTab(TAB_MATERIAS);
    setBodyHtml(`<div style="color: red; padding: 20px;">Error al cargar materias: ${error}</div>`);
  }

  function sortMaterias(materias) {
    return [...materias].sort((a, b) => {
      const codigoA = String(a?.codigo || '');
      const codigoB = String(b?.codigo || '');
      const byCodigo = codigoA.localeCompare(codigoB, 'es');
      if (byCodigo !== 0) {
        return byCodigo;
      }
      return String(a?.nombre || '').localeCompare(String(b?.nombre || ''), 'es');
    });
  }

  function normalizeCreditType(value) {
    const normalized = String(value || '').toUpperCase();
    if (normalized.includes('LAB')) return 'LABORATORIO';
    if (normalized.includes('PRACT')) return 'PRACTICO';
    if (normalized.includes('PROF')) return 'PROFESIONAL';
    if (normalized.includes('COMP')) return 'COMPLEMENTARIA';
    if (normalized.includes('HUM')) return 'HUMANIDADES';
    if (normalized.includes('ITER')) return 'ITINERARIO';
    if (normalized.includes('TEOR')) return 'TEORICO';
    return normalized || 'N/A';
  }

  function parseTimeToMinutes(value) {
    const match = String(value || '').match(/(\d{1,2}):(\d{2})/);
    if (!match) {
      return null;
    }

    const hour = parseInt(match[1], 10);
    const minute = parseInt(match[2], 10);
    if (!Number.isInteger(hour) || !Number.isInteger(minute)) {
      return null;
    }

    return hour * 60 + minute;
  }

  function courseMatchesHourFilter(course) {
    const filterStart = parseTimeToMinutes(searchState.horaInicio);
    const filterEnd = parseTimeToMinutes(searchState.horaFin);
    if (!Number.isInteger(filterStart) && !Number.isInteger(filterEnd)) {
      return true;
    }

    const horarios = Array.isArray(course?.horarios) ? course.horarios : [];
    if (horarios.length === 0) {
      return true;
    }

    return horarios.some((horario) => {
      const start = parseTimeToMinutes(horario?.horaInicio);
      const end = parseTimeToMinutes(horario?.horaFin);
      if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) {
        return false;
      }

      if (Number.isInteger(filterStart) && end <= filterStart) {
        return false;
      }

      if (Number.isInteger(filterEnd) && start >= filterEnd) {
        return false;
      }

      return true;
    });
  }

  function matchesTextAndCreditFilters(materia) {
    const query = String(searchState.query || '').trim().toLowerCase();
    const tokens = Array.isArray(searchState.queryTokens) ? searchState.queryTokens : [];
    const selectedTipo = String(searchState.tipoCredito || 'ALL').toUpperCase();
    const codigo = String(materia?.codigo || '').toLowerCase();
    const nombre = String(materia?.nombre || '').toLowerCase();
    const tipoCredito = normalizeCreditType(materia?.tipoCredito);
    const source = `${codigo} ${nombre} ${tipoCredito.toLowerCase()}`;

    let matchesQuery = !query || source.includes(query);
    if (tokens.length > 0) {
      matchesQuery = tokens.some((token) => source.includes(String(token || '').toLowerCase()));
    }
    const matchesTipo = selectedTipo === 'ALL' || tipoCredito === selectedTipo;

    return matchesQuery && matchesTipo;
  }

  function groupMateriasByType(materias) {
    const groups = new Map();
    materias.forEach((materia) => {
      const key = normalizeCreditType(materia?.tipoCredito);
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key).push(materia);
    });
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }

  function getGroupPageInfo(groupName, totalItems) {
    const safeName = String(groupName || 'N/A');
    const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    const current = Math.min(Math.max(1, Number(groupPageByName[safeName] || 1)), totalPages);
    groupPageByName[safeName] = current;
    return {
      safeName,
      current,
      totalPages,
      collapsed: !!collapsedGroups[safeName]
    };
  }

  function renderMateriaRows(materias) {
    return materias
      .map((m) => `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px; border-bottom: 1px solid #eee;">
          <div>
            <span style="background: #00447b; color: white; padding: 2px 6px; border-radius: 4px; font-size: 0.85em; margin-right: 10px;">${escapeHtml(m.codigo)}</span>
            <span style="font-weight: 500;">${escapeHtml(m.nombre)}</span>
            <span style="display:inline-block; margin-left: 10px; background:#f1f5f9; color:#334155; border:1px solid #cbd5e1; padding:2px 6px; border-radius: 999px; font-size:0.78em;">${escapeHtml(normalizeCreditType(m.tipoCredito))}</span>
          </div>
          <button type="button" data-action="open-courses" data-codigo="${escapeHtml(m.codigo)}" style="border: 1px solid #00447b; color: #00447b; background: transparent; padding: 4px 12px; border-radius: 4px; cursor: pointer;">
            Agregar
          </button>
        </div>`)
      .join('');
  }

  function renderMateriasContent() {
    const filtered = currentMaterias.filter(matchesTextAndCreditFilters);
    if (filtered.length === 0) {
      setBodyHtml('<div>No se encontraron materias con los filtros seleccionados.</div>');
      return;
    }

    const groupBy = searchState.groupBy || 'tipoCredito';
    if (groupBy === 'tipoCredito') {
      const groups = groupMateriasByType(filtered);
      const groupedHtml = groups
        .map(([groupName, materias]) => `
          <div style="margin-bottom: 16px;">
            ${(() => {
              const pageInfo = getGroupPageInfo(groupName, materias.length);
              const startIndex = (pageInfo.current - 1) * PAGE_SIZE;
              const endExclusive = Math.min(startIndex + PAGE_SIZE, materias.length);
              const pageMaterias = materias.slice(startIndex, endExclusive);
              const rangeStart = materias.length === 0 ? 0 : startIndex + 1;
              const rangeEnd = endExclusive;
              const prevDisabled = pageInfo.current <= 1;
              const nextDisabled = pageInfo.current >= pageInfo.totalPages;

              return `
                <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom: 8px;">
                  <button type="button" data-action="toggle-group" data-group="${escapeHtml(pageInfo.safeName)}" style="display:flex; align-items:center; gap:8px; border:none; background:transparent; padding:0; cursor:pointer; font-weight:700; color:#1f2937;">
                    <span style="font-size:0.95rem; color:#64748b;">${pageInfo.collapsed ? '&#9656;' : '&#9662;'}</span>
                    <span>${escapeHtml(groupName)}</span>
                  </button>
                  <div style="display:flex; align-items:center; gap:10px;">
                    <span style="font-size:0.85em; color:#64748b;">${rangeStart}-${rangeEnd} / ${materias.length}</span>
                    <div style="display:flex; border:1px solid #cbd5e1; border-radius:6px; overflow:hidden;">
                      <button type="button" data-action="group-page-prev" data-group="${escapeHtml(pageInfo.safeName)}" ${prevDisabled ? 'disabled' : ''} style="width:28px; height:28px; border:none; border-right:1px solid #cbd5e1; background:${prevDisabled ? '#f1f5f9' : '#334155'}; color:${prevDisabled ? '#94a3b8' : '#ffffff'}; cursor:${prevDisabled ? 'not-allowed' : 'pointer'};">&#8249;</button>
                      <button type="button" data-action="group-page-next" data-group="${escapeHtml(pageInfo.safeName)}" ${nextDisabled ? 'disabled' : ''} style="width:28px; height:28px; border:none; background:${nextDisabled ? '#f1f5f9' : '#334155'}; color:${nextDisabled ? '#94a3b8' : '#ffffff'}; cursor:${nextDisabled ? 'not-allowed' : 'pointer'};">&#8250;</button>
                    </div>
                  </div>
                </div>
                ${pageInfo.collapsed ? '' : `<div style="border:1px solid #e5e7eb; border-radius:8px; overflow:hidden; background:#fff;">${renderMateriaRows(pageMaterias)}</div>`}
              `;
            })()}
          </div>
        `)
        .join('');

      setBodyHtml(groupedHtml);
      return;
    }

    const totalMaterias = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalMaterias / PAGE_SIZE));
    if (currentPage > totalPages) {
      currentPage = totalPages;
    }

    const startIndex = (currentPage - 1) * PAGE_SIZE;
    const endExclusive = Math.min(startIndex + PAGE_SIZE, totalMaterias);
    const pageMaterias = filtered.slice(startIndex, endExclusive);
    const rangeStart = startIndex + 1;
    const rangeEnd = endExclusive;
    const prevDisabled = currentPage <= 1;
    const nextDisabled = currentPage >= totalPages;

    setBodyHtml(`
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 8px;">
        <p style="color: #666; margin: 0;">Materias filtradas</p>
        <div style="display:flex; align-items:center; gap: 10px;">
          <span style="font-size: 0.9em; color:#334155; font-weight: 500;">${rangeStart}-${rangeEnd} / ${totalMaterias}</span>
          <div style="display:flex; border:1px solid #cbd5e1; border-radius:6px; overflow:hidden;">
            <button type="button" data-action="page-prev" ${prevDisabled ? 'disabled' : ''} style="width:30px; height:30px; border:none; border-right:1px solid #cbd5e1; background:${prevDisabled ? '#f1f5f9' : '#334155'}; color:${prevDisabled ? '#94a3b8' : '#ffffff'}; cursor:${prevDisabled ? 'not-allowed' : 'pointer'};">&#8249;</button>
            <button type="button" data-action="page-next" ${nextDisabled ? 'disabled' : ''} style="width:30px; height:30px; border:none; background:${nextDisabled ? '#f1f5f9' : '#334155'}; color:${nextDisabled ? '#94a3b8' : '#ffffff'}; cursor:${nextDisabled ? 'not-allowed' : 'pointer'};">&#8250;</button>
          </div>
        </div>
      </div>
      <div style="margin-top: 10px; border:1px solid #e5e7eb; border-radius:8px; overflow:hidden; background:#fff;">${renderMateriaRows(pageMaterias)}</div>
    `);
  }

  function renderMaterias(materias, options = {}) {
    currentMaterias = Array.isArray(materias) ? sortMaterias(materias) : [];

    if (options.resetPage !== false) {
      currentPage = 1;
      groupPageByName = {};
    }

    ensureSearchView();

    if (currentMaterias.length === 0) {
      setBodyHtml('<div>No se encontraron materias disponibles.</div>');
      return;
    }

    setActiveTab(TAB_MATERIAS);
    renderMateriasContent();
  }

  function getCoursesWizard() {
    if (coursesWizard) {
      return coursesWizard;
    }

    if (!window.AespCoursesWizard) {
      return null;
    }

    coursesWizard = new window.AespCoursesWizard();
    return coursesWizard;
  }

  async function openCoursesWizard(codigoMateria) {
    const materia = currentMaterias.find((item) => item.codigo === codigoMateria);
    if (!materia) {
      return;
    }

    const wizard = getCoursesWizard();
    if (!wizard) {
      setBodyHtml('<div style="color: red; padding: 12px;">No se pudo inicializar el popup de cursos.</div>');
      return;
    }

    wizard.open(materia);
    wizard.renderLoading();

    try {
      if (!window.AespScraper?.getCourses) {
        throw new Error('Servicio de cursos no inicializado');
      }

      const courses = await window.AespScraper.getCourses(materia);
      const filteredCourses = courses.filter(courseMatchesHourFilter);
      wizard.renderCourses(filteredCourses, {
        totalCourses: courses.length
      });
    } catch (error) {
      wizard.renderError(String(error.message || error));
    }
  }

  function onMainViewClick(event) {
    if (!(event.target instanceof Element)) {
      return;
    }

    const switchTabButton = event.target.closest('[data-action="switch-tab"]');
    if (switchTabButton) {
      event.preventDefault();
      event.stopPropagation();
      const tabName = switchTabButton.getAttribute('data-tab');
      if (tabName === TAB_MATERIAS || tabName === TAB_HORARIO || tabName === TAB_EXAMENES) {
        setActiveTab(tabName);
      }
      return;
    }

    const examTypePrevButton = event.target.closest('[data-action="exam-type-prev"]');
    if (examTypePrevButton) {
      event.preventDefault();
      event.stopPropagation();
      if (examTypePageIndex > 0) {
        examTypePageIndex -= 1;
        renderExamenesContent();
      }
      return;
    }

    const examTypeNextButton = event.target.closest('[data-action="exam-type-next"]');
    if (examTypeNextButton) {
      event.preventDefault();
      event.stopPropagation();
      if (examTypePageIndex < EXAM_TYPE_PAGES.length - 1) {
        examTypePageIndex += 1;
        renderExamenesContent();
      }
      return;
    }

    const prevButton = event.target.closest('[data-action="page-prev"]');
    if (prevButton) {
      event.preventDefault();
      event.stopPropagation();
      if (currentPage > 1) {
        currentPage -= 1;
        renderMateriasContent();
      }
      return;
    }

    const nextButton = event.target.closest('[data-action="page-next"]');
    if (nextButton) {
      event.preventDefault();
      event.stopPropagation();
      const totalPages = Math.max(1, Math.ceil(currentMaterias.filter(matchesTextAndCreditFilters).length / PAGE_SIZE));
      if (currentPage < totalPages) {
        currentPage += 1;
        renderMateriasContent();
      }
      return;
    }

    const toggleGroupButton = event.target.closest('[data-action="toggle-group"]');
    if (toggleGroupButton) {
      event.preventDefault();
      event.stopPropagation();
      const groupName = String(toggleGroupButton.getAttribute('data-group') || '');
      if (groupName) {
        collapsedGroups[groupName] = !collapsedGroups[groupName];
        renderMateriasContent();
      }
      return;
    }

    const groupPrevButton = event.target.closest('[data-action="group-page-prev"]');
    if (groupPrevButton) {
      event.preventDefault();
      event.stopPropagation();
      const groupName = String(groupPrevButton.getAttribute('data-group') || '');
      if (groupName) {
        const current = Number(groupPageByName[groupName] || 1);
        if (current > 1) {
          groupPageByName[groupName] = current - 1;
          renderMateriasContent();
        }
      }
      return;
    }

    const groupNextButton = event.target.closest('[data-action="group-page-next"]');
    if (groupNextButton) {
      event.preventDefault();
      event.stopPropagation();
      const groupName = String(groupNextButton.getAttribute('data-group') || '');
      if (groupName) {
        const filtered = currentMaterias.filter(matchesTextAndCreditFilters);
        const groups = groupMateriasByType(filtered);
        const selectedGroup = groups.find(([name]) => String(name) === groupName);
        const totalItems = selectedGroup ? selectedGroup[1].length : 0;
        const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
        const current = Number(groupPageByName[groupName] || 1);
        if (current < totalPages) {
          groupPageByName[groupName] = current + 1;
          renderMateriasContent();
        }
      }
      return;
    }

    const openButton = event.target.closest('[data-action="open-courses"]');
    if (openButton) {
      event.preventDefault();
      event.stopPropagation();
      const codigo = openButton.getAttribute('data-codigo');
      if (codigo) {
        openCoursesWizard(codigo);
      }
      return;
    }

    const removeButton = event.target.closest('[data-action="remove-schedule-course"]');
    if (removeButton) {
      event.preventDefault();
      event.stopPropagation();
      const codigo = removeButton.getAttribute('data-codigo') || '';
      const paralelo = removeButton.getAttribute('data-paralelo') || '';
      if (scheduleManager) {
        scheduleManager.removeCourse(codigo, paralelo);
        if (activeTab === TAB_EXAMENES) {
          renderExamenesContent();
        }
      }
    }
  }

  function onCourseAddedToSchedule(event) {
    const { materia, course } = event.detail || {};
    if (!materia || !course) {
      return;
    }
    ensureScheduleManager();
    if (!scheduleManager) {
      return;
    }
    const result = scheduleManager.addCourse(materia, course);
    if (!result?.ok) {
      event.preventDefault();
      if (event.detail) {
        event.detail.error = result?.message || 'No se pudo agregar al horario';
      }
      return;
    }
    setActiveTab(TAB_HORARIO);
  }

  function onRenderEvent(event) {
    const { state, error, materias } = event.detail || {};
    if (state === 'loading') renderLoading();
    else if (state === 'error') renderError(error);
    else if (state === 'success') renderMaterias(materias);
  }


  function addMenuOption() {
    const menuList = document.querySelector(MENU_ROOT_SELECTOR);
    if (!menuList || document.getElementById(MENU_ITEM_ID)) return;

    ensureMenuStyles();

    const item = document.createElement('li');
    item.id = MENU_ITEM_ID;
    item.className = 'dropdown';

    const link = document.createElement('a');
    link.href = '#';
    link.textContent = 'Planificar tu horario';

    link.addEventListener('click', (event) => {
      event.preventDefault();

      document.querySelectorAll(`#ctl00_smenu li.${MENU_SELECTED_CLASS}`).forEach((li) => li.classList.remove(MENU_SELECTED_CLASS));
      item.classList.add(MENU_SELECTED_CLASS);

      ensureMainView();

      window.dispatchEvent(new CustomEvent('aesp:planificar-click'));
    });

    item.appendChild(link);
    menuList.appendChild(item);
  }

  function init() {
    addMenuOption();
    window.addEventListener('aesp:render', onRenderEvent);
    window.addEventListener('aesp:add-course-to-schedule', onCourseAddedToSchedule);
    document.addEventListener('click', (event) => {
      const view = document.getElementById(MAIN_VIEW_ID);
      if (!view || !view.contains(event.target)) {
        return;
      }
      onMainViewClick(event);
    });

    const observer = new MutationObserver(() => addMenuOption());
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  init();
})();