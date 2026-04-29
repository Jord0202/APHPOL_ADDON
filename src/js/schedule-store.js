(function () {
  'use strict';

  const STORAGE_KEY = 'aesp_schedule_entries';

  class AespScheduleStore {
    constructor(storageKey = STORAGE_KEY) {
      this.storageKey = storageKey;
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

    loadEntries() {
      if (typeof localStorage === 'undefined') {
        return [];
      }

      try {
        const raw = localStorage.getItem(this.storageKey);
        if (!raw) {
          return [];
        }
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) {
          return [];
        }
        return parsed;
      } catch (error) {
        return [];
      }
    }

    saveEntries(entries) {
      if (typeof localStorage === 'undefined') {
        return;
      }

      try {
        localStorage.setItem(this.storageKey, JSON.stringify(entries));
      } catch (error) {
      }
    }

    hasDuplicate(entries, codigoMateria, numeroParalelo) {
      if (typeof numeroParalelo !== 'undefined' && numeroParalelo !== null) {
        return entries.some(
          (entry) => entry.codigoMateria === codigoMateria && String(entry.numeroParalelo) === String(numeroParalelo)
        );
      }
      return entries.some(
        (entry) => entry.codigoMateria === codigoMateria
      );
    }

    parseExamSlot(value) {
      const match = String(value || '').match(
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
      const startMinutes = this.parseTimeToMinutes(startText);
      const endMinutes = this.parseTimeToMinutes(endText);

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

      const dateKey = `${String(day).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`;
      return {
        dateKey,
        startMinutes,
        endMinutes,
        label: String(value || '').trim()
      };
    }

    getExamSlotsFromEntry(entry) {
      const examenes = entry?.examenes || {};
      const rawItems = [
        { type: 'Parcial', value: examenes.parcial },
        { type: 'Final', value: examenes.final },
        { type: 'Mejoramiento', value: examenes.mejoramiento || examenes.mejora }
      ];

      const slots = [];
      rawItems.forEach((item) => {
        const parsed = this.parseExamSlot(item.value);
        if (!parsed) {
          return;
        }
        slots.push({
          type: item.type,
          ...parsed
        });
      });

      return slots;
    }

    buildEntry(materia, course) {
      const horarios = Array.isArray(course.horarios) && course.horarios.length > 0
        ? course.horarios
        : [{ dia: 'N/A', horaInicio: 'N/A', horaFin: 'N/A', aula: 'N/A', bloque: 'N/A' }];

      const examenesRaw = course.examenes || {};
      const examenes = {
        parcial: String(examenesRaw.parcial || '').trim(),
        final: String(examenesRaw.final || '').trim(),
        mejoramiento: String(examenesRaw.mejoramiento || examenesRaw.mejora || '').trim()
      };

      return {
        codigoMateria: materia.codigo,
        nombreMateria: materia.nombre || 'N/A',
        numeroParalelo: String(course.numero),
        profesor: course.profesor || 'N/A',
        examenes,
        horarios
      };
    }

    findConflict(entries, candidate) {
      for (let i = 0; i < entries.length; i += 1) {
        const existing = entries[i];
        const horariosExistentes = Array.isArray(existing.horarios) ? existing.horarios : [];
        const horariosNuevos = Array.isArray(candidate.horarios) ? candidate.horarios : [];

        for (let j = 0; j < horariosExistentes.length; j += 1) {
          const a = horariosExistentes[j];
          const dayA = this.normalizeDay(a.dia);
          const startA = this.parseTimeToMinutes(a.horaInicio);
          const endA = this.parseTimeToMinutes(a.horaFin);
          if (!Number.isInteger(startA) || !Number.isInteger(endA) || endA <= startA) {
            continue;
          }

          for (let k = 0; k < horariosNuevos.length; k += 1) {
            const b = horariosNuevos[k];
            const dayB = this.normalizeDay(b.dia);
            const startB = this.parseTimeToMinutes(b.horaInicio);
            const endB = this.parseTimeToMinutes(b.horaFin);
            if (!Number.isInteger(startB) || !Number.isInteger(endB) || endB <= startB) {
              continue;
            }

            const overlaps = dayA === dayB && startA < endB && startB < endA;
            if (overlaps) {
              return {
                existing,
                candidate,
                day: dayA,
                existingRange: `${a.horaInicio} - ${a.horaFin}`,
                candidateRange: `${b.horaInicio} - ${b.horaFin}`
              };
            }
          }
        }
      }

      return null;
    }

    findExamConflict(entries, candidate) {
      const candidateSlots = this.getExamSlotsFromEntry(candidate);
      if (candidateSlots.length === 0) {
        return null;
      }

      for (let i = 0; i < entries.length; i += 1) {
        const existing = entries[i];
        const existingSlots = this.getExamSlotsFromEntry(existing);
        for (let j = 0; j < existingSlots.length; j += 1) {
          const a = existingSlots[j];
          for (let k = 0; k < candidateSlots.length; k += 1) {
            const b = candidateSlots[k];
            const overlaps =
              a.dateKey === b.dateKey &&
              a.startMinutes < b.endMinutes &&
              b.startMinutes < a.endMinutes;

            if (overlaps) {
              return {
                existing,
                candidate,
                date: a.dateKey,
                existingExam: `${a.type} (${a.label})`,
                candidateExam: `${b.type} (${b.label})`
              };
            }
          }
        }
      }

      return null;
    }

    addCourse(entries, materia, course) {
      if (!materia?.codigo || !course?.numero) {
        return {
          ok: false,
          message: 'Datos incompletos para agregar al horario'
        };
      }
      const buildCandidate = (m, c) => this.buildEntry(m, c);

      const mainCandidate = buildCandidate(materia, course);

      const practicos = Array.isArray(course.paralelosPracticos) ? course.paralelosPracticos : [];
      if (practicos.length === 0) {
        const numeroParalelo = String(course.numero);
        if (this.hasDuplicate(entries, materia.codigo, numeroParalelo)) {
          return {
            ok: false,
            message: `El paralelo ${numeroParalelo} de la materia ${materia.codigo} ya fue agregada.`
          };
        }

        const conflict = this.findConflict(entries, mainCandidate);
        if (conflict) {
          return {
            ok: false,
            message: `Choque detectado el ${conflict.day}: ${conflict.existing.codigoMateria} (${conflict.existingRange}) con ${mainCandidate.codigoMateria} (${conflict.candidateRange}).`,
            conflict
          };
        }

        const examConflict = this.findExamConflict(entries, mainCandidate);
        if (examConflict) {
          return {
            ok: false,
            message: `Choque de examenes el ${examConflict.date}: ${examConflict.existing.codigoMateria} ${examConflict.existingExam} con ${mainCandidate.codigoMateria} ${examConflict.candidateExam}.`,
            conflict: examConflict
          };
        }

        const nextEntries = [...entries, mainCandidate];
        this.saveEntries(nextEntries);

        return {
          ok: true,
          entries: nextEntries,
          added: mainCandidate
        };
      }

      const practCandidates = practicos.map((p) => {
        const practCourse = {
          numero: String(course.numero) + ' (PRACTICO)',
          horarios: Array.isArray(p.horarios) ? p.horarios : [],
          profesor: p.nombreProfesor || course.profesor || 'N/A',
          examenes: course.examenes || {}
        };
        return buildCandidate(materia, practCourse);
      });

      const allCandidates = [mainCandidate, ...practCandidates];

      for (let i = 0; i < allCandidates.length; i += 1) {
        const cand = allCandidates[i];
        if (this.hasDuplicate(entries, cand.codigoMateria, cand.numeroParalelo)) {
          return {
            ok: false,
            message: `El paralelo ${cand.numeroParalelo} de la materia ${cand.codigoMateria} ya fue agregada.`
          };
        }
      }

      for (let i = 0; i < allCandidates.length; i += 1) {
        const cand = allCandidates[i];
        const conflict = this.findConflict(entries, cand);
        if (conflict) {
          return {
            ok: false,
            message: `Choque detectado el ${conflict.day}: ${conflict.existing.codigoMateria} (${conflict.existingRange}) con ${cand.codigoMateria} (${conflict.candidateRange}).`,
            conflict
          };
        }
        const examConflict = this.findExamConflict(entries, cand);
        if (examConflict) {
          return {
            ok: false,
            message: `Choque de examenes el ${examConflict.date}: ${examConflict.existing.codigoMateria} ${examConflict.existingExam} con ${cand.codigoMateria} ${examConflict.candidateExam}.`,
            conflict: examConflict
          };
        }
      }

      for (let i = 0; i < allCandidates.length; i += 1) {
        for (let j = i + 1; j < allCandidates.length; j += 1) {
          const a = allCandidates[i];
          const b = allCandidates[j];
          const conflict = this.findConflict([a], b) || this.findConflict([b], a);
          if (conflict) {
            return {
              ok: false,
              message: `Choque entre paralelos nuevos: ${a.codigoMateria} ${a.numeroParalelo} con ${b.codigoMateria} ${b.numeroParalelo}.`,
              conflict
            };
          }
        }
      }

      const nextEntries = [...entries, ...allCandidates];
      this.saveEntries(nextEntries);

      return {
        ok: true,
        entries: nextEntries,
        added: mainCandidate
      };
    }

    removeCourse(entries, codigoMateria, numeroParalelo) {
      const normalizeBase = (num) => String(num || '').replace(/\s*\(PRACTICO\)\s*$/i, '').trim();
      const targetBase = normalizeBase(numeroParalelo);
      const nextEntries = entries.filter(
        (entry) => {
          if (entry.codigoMateria !== codigoMateria) return true;
          const entryBase = normalizeBase(entry.numeroParalelo);
          return entryBase !== targetBase;
        }
      );
      this.saveEntries(nextEntries);
      return nextEntries;
    }

    clear() {
      this.saveEntries([]);
    }
  }

  window.AespScheduleStore = AespScheduleStore;
})();
