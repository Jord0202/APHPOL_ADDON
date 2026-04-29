(function () {
	'use strict';

	const DEFAULT_DAYS = ['Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes'];
	const SLOT_MINUTES = 30;
	const SLOT_HEIGHT = 40;
	const CALENDAR_TIME_COLUMN_WIDTH = 62;
	const COLOR_PALETTE = ['#d9e8f5', '#c9ddf0', '#b8d2ea', '#a7c6e3', '#e8dfc8', '#efe8d6', '#e2e8f0', '#f1f5f9'];

	function darkenHex(hex, amount) {
 		if (!hex || typeof hex !== 'string') return hex;
 		hex = hex.replace('#', '');
 		if (hex.length === 3) {
 			hex = hex.split('').map((c) => c + c).join('');
 		}
 		const num = parseInt(hex, 16);
 		let r = (num >> 16) & 0xff;
 		let g = (num >> 8) & 0xff;
 		let b = num & 0xff;
 		r = Math.max(0, Math.min(255, Math.round(r * (1 - amount))));
 		g = Math.max(0, Math.min(255, Math.round(g * (1 - amount))));
 		b = Math.max(0, Math.min(255, Math.round(b * (1 - amount))));
 		return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
 	}

	function escapeHtml(value) {
		return String(value ?? '')
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#039;');
	}

	class AespScheduleManager {
		constructor() {
			this.store = window.AespScheduleStore ? new window.AespScheduleStore() : null;
			this.entries = this.store ? this.store.loadEntries() : [];
			this.container = null;
			this.exportMenu = null;
			this.lastExportRows = [];
			this.filterState = {
				horaInicio: '',
				horaFin: ''
			};
		}

		setTimeFilter(filterState = {}) {
			this.filterState = {
				horaInicio: filterState.horaInicio || '',
				horaFin: filterState.horaFin || ''
			};
			this.render();
		}

		normalizeDay(value) {
			const source = String(value || '').toLowerCase();
			const normalized = source
				.normalize('NFD')
				.replace(/[\u0300-\u036f]/g, '')
				.trim();

			if (normalized.includes('lun')) return 'Lunes';
			if (normalized.includes('mar')) return 'Martes';
			if (normalized.includes('mie')) return 'Miercoles';
			if (normalized.includes('jue')) return 'Jueves';
			if (normalized.includes('vie')) return 'Viernes';
			if (normalized.includes('sab')) return 'Sabado';
			if (normalized.includes('dom')) return 'Domingo';

			return value || 'N/A';
		}

		parseTimeToMinutes(value) {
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

		formatMinutes(totalMinutes) {
			const hour = Math.floor(totalMinutes / 60);
			const minute = totalMinutes % 60;
			return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
		}

		floorToSlot(minutes) {
			return Math.floor(minutes / SLOT_MINUTES) * SLOT_MINUTES;
		}

		ceilToSlot(minutes) {
			return Math.ceil(minutes / SLOT_MINUTES) * SLOT_MINUTES;
		}

		buildCalendarEvents() {
			const events = [];
			this.entries.forEach((entry) => {
				entry.horarios.forEach((horario, idx) => {
					const start = this.parseTimeToMinutes(horario.horaInicio);
					const end = this.parseTimeToMinutes(horario.horaFin);
					if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start) {
						return;
					}

					events.push({
						id: `${entry.codigoMateria}-${entry.numeroParalelo}-${idx}`,
						codigoMateria: entry.codigoMateria,
						nombreMateria: entry.nombreMateria,
						numeroParalelo: entry.numeroParalelo,
						profesor: entry.profesor,
						dia: this.normalizeDay(horario.dia),
						horaInicio: horario.horaInicio || 'N/A',
						horaFin: horario.horaFin || 'N/A',
						aula: horario.aula || 'N/A',
						bloque: horario.bloque || 'N/A',
						start,
						end,
						color: (function () {
							const isPract = /\(PRACTICO\)/i.test(String(entry.numeroParalelo || ''));
							if (!isPract) {
								return COLOR_PALETTE[Math.abs((entry.codigoMateria + entry.numeroParalelo).split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)) % COLOR_PALETTE.length];
							}
							const basePar = String(entry.numeroParalelo || '').replace(/\s*\(PRACTICO\)\s*$/i, '');
							const baseSeed = `${entry.codigoMateria || ''}${basePar}`;
							const baseIndex = Math.abs(baseSeed.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)) % COLOR_PALETTE.length;
							const baseColor = COLOR_PALETTE[baseIndex];
							return darkenHex(baseColor, 0.12);
						})()
					});
				});
			});

			return events;
		}

		isEventVisible(event) {
			const filterStart = this.parseTimeToMinutes(this.filterState.horaInicio);
			const filterEnd = this.parseTimeToMinutes(this.filterState.horaFin);
			if (!Number.isInteger(filterStart) && !Number.isInteger(filterEnd)) {
				return true;
			}

			if (Number.isInteger(filterStart) && event.end <= filterStart) {
				return false;
			}

			if (Number.isInteger(filterEnd) && event.start >= filterEnd) {
				return false;
			}

			return true;
		}

		mount(container) {
			this.container = container;
			this.render();
		}

		getExportData() {
			return {
				title: 'Horario de Clases',
				fileBaseName: 'horario_clases',
				layout: 'calendar',
				days: Array.isArray(this.lastExportDays) ? [...this.lastExportDays] : [],
				timeLabels: Array.isArray(this.lastExportTimeLabels) ? [...this.lastExportTimeLabels] : [],
				cells: { ...(this.lastExportCells || {}) },
				columns: ['Dia', 'Hora inicio', 'Hora fin', 'Codigo', 'Materia', 'Paralelo', 'Profesor', 'Aula'],
				rows: Array.isArray(this.lastExportRows) ? [...this.lastExportRows] : []
			};
		}

		getEntries() {
			return Array.isArray(this.entries) ? [...this.entries] : [];
		}

		hasEntry(codigoMateria, numeroParalelo) {
			return this.entries.some(
				(entry) => entry.codigoMateria === codigoMateria && entry.numeroParalelo === numeroParalelo
			);
		}

		addCourse(materia, course) {
			if (this.store) {
				const result = this.store.addCourse(this.entries, materia, course);
				if (!result.ok) {
					return result;
				}
				this.entries = result.entries;
				this.render();
				return result;
			}

			if (!materia?.codigo || !course?.numero) {
				return { ok: false, message: 'Datos incompletos para agregar al horario' };
			}

			if (this.hasEntry(materia.codigo, String(course.numero))) {
				return { ok: false, message: 'La materia ya fue agregada al horario' };
			}

			const horarios = Array.isArray(course.horarios) && course.horarios.length > 0
				? course.horarios
				: [{ dia: 'N/A', horaInicio: 'N/A', horaFin: 'N/A', aula: 'N/A', bloque: 'N/A' }];

			const examenesRaw = course.examenes || {};
			const examenes = {
				parcial: String(examenesRaw.parcial || '').trim(),
				final: String(examenesRaw.final || '').trim(),
				mejoramiento: String(examenesRaw.mejoramiento || examenesRaw.mejora || '').trim()
			};

			this.entries.push({
				codigoMateria: materia.codigo,
				nombreMateria: materia.nombre || 'N/A',
				numeroParalelo: String(course.numero),
				profesor: course.profesor || 'N/A',
				examenes,
				horarios
			});

			if (Array.isArray(course.paralelosPracticos) && course.paralelosPracticos.length > 0) {
				course.paralelosPracticos.forEach((p, pi) => {
					const practHorario = Array.isArray(p.horarios) && p.horarios.length > 0 ? p.horarios : [];
					this.entries.push({
						codigoMateria: materia.codigo,
						nombreMateria: materia.nombre || 'N/A',
						numeroParalelo: String(course.numero) + ' (PRACTICO)',
						profesor: p.nombreProfesor || (course.profesor || 'N/A'),
						examenes,
						horarios: practHorario
					});
				});
			}

			this.render();
			return { ok: true };
		}

		removeCourse(codigoMateria, numeroParalelo) {
			if (this.store) {
				this.entries = this.store.removeCourse(this.entries, codigoMateria, numeroParalelo);
			} else {
				this.entries = this.entries.filter(
					(entry) => !(entry.codigoMateria === codigoMateria && entry.numeroParalelo === numeroParalelo)
				);
			}
			this.render();
		}

		render() {
			if (!this.container) {
				return;
			}

			if (this.entries.length === 0) {
				this.container.innerHTML = `
					<div class="aesp-schedule-empty">Aún no hay materias agregadas al horario.</div>
				`;
				return;
			}

			const events = this.buildCalendarEvents();
			if (events.length === 0) {
				this.container.innerHTML = `
					<div class="aesp-schedule-empty">No hay bloques válidos de horario para mostrar.</div>
				`;
				return;
			}

			const extraDays = [];
			events.forEach((event) => {
				if (!DEFAULT_DAYS.includes(event.dia) && !extraDays.includes(event.dia)) {
					extraDays.push(event.dia);
				}
			});
			const visibleEvents = events.filter((event) => this.isEventVisible(event));
			if (visibleEvents.length === 0) {
				this.container.innerHTML = `
					<div class="aesp-schedule-empty">No hay bloques que coincidan con el filtro de hora seleccionado.</div>
				`;
				return;
			}
			const days = [...DEFAULT_DAYS, ...extraDays];

			const minStart = Math.min(...visibleEvents.map((e) => e.start));
			const maxEnd = Math.max(...visibleEvents.map((e) => e.end));
			const calendarStart = Math.max(6 * 60, this.floorToSlot(minStart));
			const calendarEnd = Math.min(23 * 60, this.ceilToSlot(maxEnd));
			const slotCount = Math.max(1, (calendarEnd - calendarStart) / SLOT_MINUTES);
			let actualSlotHeight = SLOT_HEIGHT;
			try {
				const tempCell = document.createElement('div');
				tempCell.className = 'aesp-calendar-time-cell';
				tempCell.style.visibility = 'hidden';
				tempCell.style.position = 'absolute';
				tempCell.style.left = '-10000px';
				document.body.appendChild(tempCell);
				const hs = window.getComputedStyle(tempCell).height;
				if (hs) actualSlotHeight = Math.max(8, Math.round(parseFloat(hs) || SLOT_HEIGHT));
				tempCell.remove();
			} catch (e) {
				actualSlotHeight = SLOT_HEIGHT;
			}

			const occupancy = new Array(slotCount).fill(false);
			visibleEvents.forEach((event) => {
				const s = Math.max(0, Math.round((event.start - calendarStart) / SLOT_MINUTES));
				const e = Math.max(s + 1, Math.round((event.end - calendarStart) / SLOT_MINUTES));
				for (let i = s; i < e && i < slotCount; i++) occupancy[i] = true;
			});

			let normalSlotH = SLOT_HEIGHT;
			let emptySlotH = Math.max(12, Math.round(SLOT_HEIGHT * 0.6));
			try {
				const t1 = document.createElement('div');
				t1.className = 'aesp-calendar-time-cell';
				t1.style.visibility = 'hidden'; t1.style.position = 'absolute'; t1.style.left = '-10000px';
				const t2 = document.createElement('div');
				t2.className = 'aesp-calendar-time-cell aesp-time-cell-empty';
				t2.style.visibility = 'hidden'; t2.style.position = 'absolute'; t2.style.left = '-10000px';
				document.body.appendChild(t1); document.body.appendChild(t2);
				const hs1 = window.getComputedStyle(t1).height;
				const hs2 = window.getComputedStyle(t2).height;
				if (hs1) normalSlotH = Math.max(8, Math.round(parseFloat(hs1)));
				if (hs2) emptySlotH = Math.max(6, Math.round(parseFloat(hs2)));
				t1.remove(); t2.remove();
			} catch (e) {
				normalSlotH = SLOT_HEIGHT;
				emptySlotH = Math.max(12, Math.round(SLOT_HEIGHT * 0.6));
			}

			const prefixHeights = new Array(slotCount + 1);
			prefixHeights[0] = 0;
			for (let i = 0; i < slotCount; i++) {
				prefixHeights[i + 1] = prefixHeights[i] + (occupancy[i] ? normalSlotH : emptySlotH);
			}

			const timeLabels = [];
			for (let i = 0, t = calendarStart; i < slotCount; i += 1, t += SLOT_MINUTES) {
				const emptyCls = occupancy[i] ? '' : ' aesp-time-cell-empty';
				timeLabels.push(`<div class="aesp-calendar-time-cell${emptyCls}">${escapeHtml(this.formatMinutes(t))}</div>`);
			}

			const exportTimeLabels = [];
			for (let t = calendarStart; t < calendarEnd; t += SLOT_MINUTES) {
				exportTimeLabels.push(this.formatMinutes(t));
			}

			const exportCells = {};
			days.forEach((day) => {
				const dayEvents = visibleEvents.filter((event) => event.dia === day);
				dayEvents.forEach((event) => {
					const startIndex = Math.max(0, Math.round((event.start - calendarStart) / SLOT_MINUTES));
					const endIndex = Math.max(startIndex + 1, Math.round((event.end - calendarStart) / SLOT_MINUTES));
					const durationSlots = Math.max(1, endIndex - startIndex);
					const label = `${event.nombreMateria}\nParalelo ${event.numeroParalelo}\n${event.profesor}`;
					for (let rowIndex = startIndex; rowIndex < startIndex + durationSlots; rowIndex += 1) {
						const key = `${day}::${this.formatMinutes(calendarStart + rowIndex * SLOT_MINUTES)}`;
						if (rowIndex === startIndex) {
							exportCells[key] = {
								text: label,
								rowspan: durationSlots,
								color: event.color
							};
						} else {
							exportCells[key] = null;
						}
					}
				});
			});

			let rowsHtml = '';
			for (let i = 0; i < slotCount; i++) {
				const h = occupancy[i] ? normalSlotH : emptySlotH;
				rowsHtml += `<div class="aesp-calendar-slot" data-slot-index="${i}" style="height:${h}px"></div>`;
			}

			const dayColumns = days
				.map((day) => {
					const dayEvents = visibleEvents.filter((event) => event.dia === day);
					const blocks = dayEvents
						.map((event) => {
							const sIdx = Math.max(0, Math.round((event.start - calendarStart) / SLOT_MINUTES));
							const eIdx = Math.max(sIdx + 1, Math.round((event.end - calendarStart) / SLOT_MINUTES));
							const top = prefixHeights[Math.min(sIdx, slotCount)];
							const height = Math.max(20, prefixHeights[Math.min(eIdx, slotCount)] - prefixHeights[Math.min(sIdx, slotCount)] - 4);

							return `
								<article class="aesp-calendar-event" style="top:${top}px;height:${height}px;background:${escapeHtml(event.color)};">
									<button type="button" class="aesp-calendar-remove" data-action="remove-schedule-course" data-codigo="${escapeHtml(event.codigoMateria)}" data-paralelo="${escapeHtml(event.numeroParalelo)}">&times;</button>
									<div class="aesp-calendar-event-title">${escapeHtml(event.nombreMateria)}</div>
									<div class="aesp-calendar-event-line">Par: ${escapeHtml(event.numeroParalelo)}</div>
									<div class="aesp-calendar-event-line">${escapeHtml(event.horaInicio)} - ${escapeHtml(event.horaFin)}</div>
									<div class="aesp-calendar-event-line">${escapeHtml(event.profesor)}</div>
								</article>
							`;
						})
						.join('');

					return `
						<div class="aesp-calendar-day-col" style="height:${prefixHeights[slotCount]}px;">
							${rowsHtml}
							${blocks}
						</div>
					`;
				})
				.join('');

			const dayHeaders = days
				.map((day) => `<div class="aesp-calendar-day-head">${escapeHtml(day)}</div>`)
				.join('');

			this.lastExportRows = visibleEvents.map((event) => [
				event.dia,
				event.horaInicio,
				event.horaFin,
				event.codigoMateria,
				event.nombreMateria,
				event.numeroParalelo,
				event.profesor,
				event.aula
			]);
			this.lastExportDays = days;
			this.lastExportTimeLabels = exportTimeLabels;
			this.lastExportCells = exportCells;

			this.container.innerHTML = `
					<div class="aesp-schedule-header">
						<div class="aesp-schedule-title">Horario de Clases</div>
							<div class="aesp-schedule-actions">
							<div class="aesp-schedule-count">${this.entries.length} materia(s)</div>
							<div class="aesp-schedule-export-host" data-schedule-export-host></div>
							
						</div>
					</div>
					<div class="aesp-calendar-wrap">
						<div class="aesp-calendar-head" style="grid-template-columns: ${CALENDAR_TIME_COLUMN_WIDTH}px repeat(${days.length}, minmax(0, 1fr));">
							<div class="aesp-calendar-time-head">Hora</div>
							${dayHeaders}
						</div>
							<div class="aesp-calendar-body" style="grid-template-columns: ${CALENDAR_TIME_COLUMN_WIDTH}px repeat(${days.length}, minmax(0, 1fr)); height:${prefixHeights[slotCount]}px;">
							<div class="aesp-calendar-time-col">${timeLabels.join('')}</div>
							${dayColumns}
						</div>
					</div>
				`;

			this.ensureExportMenu();


		}

		ensureExportMenu() {
			if (!this.container || !window.AespExportMenu) {
				return;
			}

			const exportHost = this.container.querySelector('[data-schedule-export-host]');
			if (!exportHost) {
				return;
			}

			if (!this.exportMenu) {
				this.exportMenu = new window.AespExportMenu();
			}

			this.exportMenu.mount(exportHost, () => this.getExportData());
		}
	}

	window.AespScheduleManager = AespScheduleManager;
})();
