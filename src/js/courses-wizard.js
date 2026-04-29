(function () {
  'use strict';

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  class AespCoursesWizard {
    constructor() {
      this.overlay = null;
      this.modal = null;
      this.title = null;
      this.subtitle = null;
      this.body = null;
      this.closeButton = null;
      this.currentMateria = null;
      this.currentCourses = [];
      this.onEscKeyDown = this.onEscKeyDown.bind(this);
      this.onBodyClick = this.onBodyClick.bind(this);
    }

    showFeedback(message) {
      if (!this.body) {
        return;
      }

      let feedback = this.body.querySelector('.aesp-wizard-feedback');
      if (!feedback) {
        feedback = document.createElement('div');
        feedback.className = 'aesp-wizard-feedback';
        this.body.prepend(feedback);
      }

      feedback.textContent = message;
    }

    ensure() {
      if (this.overlay) {
        return;
      }

      this.overlay = document.createElement('div');
      this.overlay.className = 'aesp-wizard-overlay';
      this.overlay.setAttribute('aria-hidden', 'true');

      this.modal = document.createElement('div');
      this.modal.className = 'aesp-wizard-modal';
      this.modal.setAttribute('role', 'dialog');
      this.modal.setAttribute('aria-modal', 'true');

      this.modal.innerHTML = [
        '<div class="aesp-wizard-header">',
        '  <div class="aesp-wizard-header-text">',
        '    <div class="aesp-wizard-title">Cursos</div>',
        '    <div class="aesp-wizard-subtitle"></div>',
        '  </div>',
        '  <button class="aesp-wizard-close" type="button" aria-label="Cerrar">&times;</button>',
        '</div>',
        '<div class="aesp-wizard-body"></div>'
      ].join('');

      this.title = this.modal.querySelector('.aesp-wizard-title');
      this.subtitle = this.modal.querySelector('.aesp-wizard-subtitle');
      this.body = this.modal.querySelector('.aesp-wizard-body');
      this.closeButton = this.modal.querySelector('.aesp-wizard-close');
      this.body.addEventListener('click', this.onBodyClick);

      this.overlay.addEventListener('click', (event) => {
        if (event.target === this.overlay) {
          this.close();
        }
      });

      this.closeButton.addEventListener('click', () => this.close());

      this.overlay.appendChild(this.modal);
      document.body.appendChild(this.overlay);
    }

    onBodyClick(event) {
      if (!(event.target instanceof Element)) {
        return;
      }

      const addButton = event.target.closest('[data-action="wizard-add-course"]');
      if (!addButton) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const index = Number(addButton.getAttribute('data-course-index'));
      if (!Number.isInteger(index) || index < 0 || index >= this.currentCourses.length) {
        return;
      }

      const course = this.currentCourses[index];
      const addEvent = new CustomEvent('aesp:add-course-to-schedule', {
        cancelable: true,
        detail: {
          materia: this.currentMateria,
          course,
          error: ''
        }
      });
      const accepted = window.dispatchEvent(addEvent);

      if (!accepted) {
        this.showFeedback(addEvent.detail?.error || 'No se pudo agregar al horario.');
        return;
      }

      this.close();
    }

    onEscKeyDown(event) {
      if (event.key === 'Escape') {
        this.close();
      }
    }

    open(materia) {
      this.ensure();
      this.currentMateria = materia;

      this.subtitle.textContent = materia
        ? `${materia.codigo || ''} - ${materia.nombre || ''}`.trim()
        : '';

      this.overlay.classList.add('is-visible');
      this.overlay.setAttribute('aria-hidden', 'false');
      document.body.classList.add('aesp-modal-open');
      document.addEventListener('keydown', this.onEscKeyDown);
    }

    close() {
      if (!this.overlay) {
        return;
      }

      this.overlay.classList.remove('is-visible');
      this.overlay.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('aesp-modal-open');
      document.removeEventListener('keydown', this.onEscKeyDown);
    }

    renderLoading() {
      if (!this.body) {
        return;
      }

      this.body.innerHTML = '<div class="aesp-wizard-loading">Cargando cursos y cupos...</div>';
    }

    renderError(message) {
      if (!this.body) {
        return;
      }

      this.body.innerHTML = `
        <div class="aesp-wizard-error">
          <strong>Error:</strong> ${escapeHtml(message || 'No se pudo cargar la información')}
        </div>
      `;
    }

    renderEmpty(message) {
      if (!this.body) {
        return;
      }

      this.body.innerHTML = `<div class="aesp-wizard-empty">${escapeHtml(message || 'No se encontraron paralelos para esta materia.')}</div>`;
    }

    renderCourses(courses, options = {}) {
      if (!Array.isArray(courses) || courses.length === 0) {
        const hasTotalCourses = Number.isInteger(options.totalCourses) && options.totalCourses > 0;
        this.renderEmpty(
          hasTotalCourses
            ? 'No hay paralelos que coincidan con el filtro de hora seleccionado.'
            : 'No se encontraron paralelos para esta materia.'
        );
        return;
      }

      this.currentCourses = courses;

      const cards = courses
            .map((course, index) => {
          const cupoDisponible = Number.isInteger(course.cupoDisponible) ? course.cupoDisponible : 'N/A';
          const cupoMaximo = Number.isInteger(course.cupoMaximo) ? course.cupoMaximo : 'N/A';
          const horarios = Array.isArray(course.horarios) ? course.horarios : [];
          const horariosHtml = horarios.length > 0
            ? horarios
                .map((horario) => `
                  <div class="aesp-course-schedule-item">
                    <strong>${escapeHtml(horario.dia || 'N/A')}:</strong>
                    ${escapeHtml(horario.horaInicio || 'N/A')} - ${escapeHtml(horario.horaFin || 'N/A')}
                    ${horario.aula ? ` <span>(${escapeHtml(horario.aula)})</span>` : ''}
                  </div>
                `)
                .join('')
            : '<div class="aesp-course-schedule-item">N/A</div>';

          const practicos = Array.isArray(course.paralelosPracticos) ? course.paralelosPracticos : [];
          const practicosHtml = practicos.length > 0
            ? `<div class="aesp-course-card-line" style="margin-top:8px;"><strong>Horarios prácticos:</strong></div>` + practicos.map((p) => `
                <div class="aesp-course-schedule-list" style="margin-top:6px;">
                  ${p.horarios && p.horarios.length > 0 ? p.horarios.map(h => `<div class="aesp-course-schedule-item">${escapeHtml(h.dia || 'N/A')}: ${escapeHtml(h.horaInicio || 'N/A')} - ${escapeHtml(h.horaFin || 'N/A')}</div>`).join('') : '<div class="aesp-course-schedule-item">N/A</div>'}
                  <div class="aesp-course-schedule-item" style="font-weight:600; font-size:0.82rem; color:#475569;">Profesor: ${escapeHtml(p.nombreProfesor || 'N/A')} (PRACTICO)</div>
                </div>
              `).join('')
            : '';

          return `
            <article class="aesp-course-card">
              <header class="aesp-course-card-header">
                <span class="aesp-course-card-title">Paralelo ${escapeHtml(course.numero || 'N/A')}</span>
              </header>
              <div class="aesp-course-card-line"><strong>Cupos:</strong> ${cupoDisponible} / ${cupoMaximo}</div>
              <div class="aesp-course-card-line"><strong>Profesor:</strong> ${escapeHtml(course.profesor || 'N/A')}</div>
              <div class="aesp-course-card-line"><strong>Horarios:</strong></div>
              <div class="aesp-course-schedule-list">${horariosHtml}</div>
              ${practicosHtml}
              <button type="button" class="aesp-course-add-btn" data-action="wizard-add-course" data-course-index="${index}">Agregar al horario</button>
            </article>
          `;
        })
        .join('');

      this.body.innerHTML = `
        <p class="aesp-wizard-hint">Desliza horizontalmente para revisar los cursos disponibles.</p>
        <section class="aesp-courses-strip">${cards}</section>
      `;
    }
  }
  window.AespCoursesWizard = AespCoursesWizard;
})();
