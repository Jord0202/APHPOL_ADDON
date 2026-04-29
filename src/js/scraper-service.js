(function () {
  'use strict';

  const MATERIAS_REGULARES_URL = 'https://www.academico.espol.edu.ec/UI/Registros/materiasdisponibles.aspx';
  const MATERIAS_ITINERARIO_URL = 'https://www.academico.espol.edu.ec/UI/Registros/materiasitinerariodisponibles.aspx';
  const TABLE_SELECTOR = '#ctl00_contenido_tbMateriasDisp';

  function normalize(text) {
    return (text || '').replace(/\s+/g, ' ').trim();
  }

  function parseMateriasFromHtml(html, sourceType) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const table = doc.querySelector(TABLE_SELECTOR) || doc.querySelector('table');
    const isItinerario = sourceType === 'itinerario';

    if (!table) {
      return [];
    }

    const rows = Array.from(table.querySelectorAll('tbody > tr, tr'));
    const materias = [];

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (i === 0 && row.querySelector('th')) {
        continue;
      }

      const cells = row.querySelectorAll('td');
      const offset = isItinerario ? 2 : 0;
      if (cells.length < 2 + offset) {
        continue;
      }

      const codigo = normalize(cells[0 + offset]?.textContent);
      const nombre = normalize(cells[1 + offset]?.textContent);
      const tipoCreditoRaw = normalize(cells[3 + offset]?.textContent);
      const tipoCredito = isItinerario ? 'ITINERARIO' : (tipoCreditoRaw || 'N/A');

      if (!codigo || !nombre || codigo === 'DISPONIBLE' || nombre === 'DISPONIBLE') {
        continue;
      }

      const enlacesParalelos = Array.from(row.querySelectorAll('a.myLink'))
        .filter((link) => link instanceof HTMLAnchorElement && !!link.href)
        .map((link) => ({
          url: link.href,
          nombre: normalize(link.textContent) || 'Paralelo'
        }));

      materias.push({
        codigo,
        nombre,
        tipoCredito,
        sourceType,
        enlacesParalelos
      });
    }

    return materias;
  }

  function dedupeMaterias(materias) {
    const map = new Map();

    materias.forEach((materia) => {
      if (!materia?.codigo) {
        return;
      }

      const existing = map.get(materia.codigo);
      if (!existing) {
        map.set(materia.codigo, { ...materia });
        return;
      }

      const mergedLinks = [
        ...(Array.isArray(existing.enlacesParalelos) ? existing.enlacesParalelos : []),
        ...(Array.isArray(materia.enlacesParalelos) ? materia.enlacesParalelos : [])
      ];

      const dedupedLinks = [];
      const seenUrls = new Set();
      mergedLinks.forEach((item) => {
        const key = String(item?.url || '');
        if (!key || seenUrls.has(key)) {
          return;
        }
        seenUrls.add(key);
        dedupedLinks.push(item);
      });

      map.set(materia.codigo, {
        ...existing,
        nombre: existing.nombre || materia.nombre,
        tipoCredito:
          existing.tipoCredito && existing.tipoCredito !== 'N/A'
            ? existing.tipoCredito
            : materia.tipoCredito,
        sourceType: existing.sourceType || materia.sourceType,
        enlacesParalelos: dedupedLinks
      });
    });

    return Array.from(map.values());
  }

  function parseIntegerFromText(value) {
    const match = String(value || '').match(/\d+/);
    return match ? parseInt(match[0], 10) : null;
  }

  function parseCourseFromHtml(html, fallbackNombreParalelo) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    const numero =
      normalize(doc.querySelector('#ctl00_contenido_LabelParalelo')?.textContent) ||
      normalize(fallbackNombreParalelo) ||
      'N/A';

    const cupoMaximoRaw = normalize(doc.querySelector('#ctl00_contenido_LabelCupo')?.textContent);
    const cupoDisponibleRaw = normalize(doc.querySelector('#ctl00_contenido_LabelDisponible')?.textContent);
    const profesor = normalize(doc.querySelector('#ctl00_contenido_LabelProfesor')?.textContent) || 'N/A';

    const cupoMaximo = parseIntegerFromText(cupoMaximoRaw);
    const cupoDisponible = parseIntegerFromText(cupoDisponibleRaw);
    const cupoOcupado =
      typeof cupoMaximo === 'number' && typeof cupoDisponible === 'number'
        ? Math.max(0, cupoMaximo - cupoDisponible)
        : null;

    const examenes = {
      parcial: normalize(doc.querySelector('#ctl00_contenido_LabelParcial')?.textContent) || '',
      final: normalize(doc.querySelector('#ctl00_contenido_LabelFinal')?.textContent) || '',
      mejoramiento: normalize(doc.querySelector('#ctl00_contenido_LabelMejora')?.textContent) || ''
    };

    const horarios = [];
    const tablaHorarios = doc.querySelector('#ctl00_contenido_TableHorarios');
    if (tablaHorarios) {
      const filas = Array.from(tablaHorarios.querySelectorAll('tbody tr, tr'));
      for (let i = 0; i < filas.length; i += 1) {
        const fila = filas[i];
        if (i === 0 && fila.querySelector('th')) {
          continue;
        }
        const celdas = fila.querySelectorAll('td');
        if (celdas.length < 3) {
          continue;
        }
        horarios.push({
          dia: normalize(celdas[0]?.textContent),
          horaInicio: normalize(celdas[1]?.textContent),
          horaFin: normalize(celdas[2]?.textContent),
          aula: normalize(celdas[3]?.textContent),
          bloque: normalize(celdas[4]?.textContent)
        });
      }
    }

    return {
      numero,
      cupoMaximo,
      cupoDisponible,
      cupoOcupado,
      profesor,
      examenes,
      horarios,
      paralelosPracticos: (function () {
        try {
          const extras = [];
          const enlacesPracticos = doc.querySelectorAll('a.mostrar');
          enlacesPracticos.forEach((enlacePractico) => {
            const idPractico = enlacePractico.id;
            const divPractico = doc.getElementById(`tabla_${idPractico}`);
            if (!divPractico) return;
            let nombreProfesorPractico = 'N/A';
            let cupoMaximoPractico = 'N/A';
            let cupoDisponiblePractico = 'N/A';
            const bTags = Array.from(divPractico.querySelectorAll('b'));
            bTags.forEach((bTag) => {
              const textoBold = (bTag.textContent || '').trim();
              const valor = (bTag.nextSibling && bTag.nextSibling.textContent) ? String(bTag.nextSibling.textContent).trim() : 'N/A';
              if (textoBold.includes('Profesor')) {
                nombreProfesorPractico = valor;
              } else if (textoBold.includes('Capacidad')) {
                cupoMaximoPractico = valor;
              } else if (textoBold.includes('Cupo disponible')) {
                cupoDisponiblePractico = valor;
              }
            });

            const practicoHorarios = [];
            const tablaPracticoHorarios = divPractico.querySelector('table.display');
            if (tablaPracticoHorarios) {
              const filasPracticoHorario = Array.from(tablaPracticoHorarios.querySelectorAll('tbody tr, tr'));
              filasPracticoHorario.forEach((filaHorario) => {
                const celdas = filaHorario.querySelectorAll('td');
                if (celdas.length >= 3) {
                  practicoHorarios.push({
                    dia: normalize(celdas[0]?.textContent),
                    horaInicio: normalize(celdas[1]?.textContent),
                    horaFin: normalize(celdas[2]?.textContent),
                    aula: normalize(celdas[3]?.textContent),
                    bloque: normalize(celdas[4]?.textContent),
                    tipo: 'practico'
                  });
                }
              });
            }

            extras.push({
              nombreParalelo: idPractico,
              nombreProfesor: nombreProfesorPractico,
              cupoMaximo: cupoMaximoPractico,
              cupoDisponible: cupoDisponiblePractico,
              horarios: practicoHorarios
            });
          });
          return extras;
        } catch (e) {
          return [];
        }
      })()
    };
  }

  async function getCourses(materia) {
    if (!materia || !materia.codigo) {
      throw new Error('Materia inválida para consultar cursos');
    }

    let enlacesParalelos = Array.isArray(materia.enlacesParalelos) ? materia.enlacesParalelos : [];

    if (enlacesParalelos.length === 0) {
      const materias = await fetchMateriasDisponibles();
      const found = materias.find((item) => item.codigo === materia.codigo);
      enlacesParalelos = found?.enlacesParalelos || [];
    }

    const courses = [];

    for (const enlace of enlacesParalelos) {
      try {
        const response = await fetch(enlace.url, {
          method: 'GET',
          credentials: 'include'
        });

        if (!response.ok) {
          continue;
        }

        const html = await response.text();
        const parsed = parseCourseFromHtml(html, enlace.nombre);
        courses.push(parsed);
      } catch (error) {
      }
    }

    return courses;
  }

  async function fetchMateriasFromUrl(url, sourceType) {
    const response = await fetch(url, {
      method: 'GET',
      credentials: 'include'
    });

    if (!response.ok) {
      throw new Error(`No se pudo consultar materias (${sourceType})`);
    }

    const html = await response.text();
    return parseMateriasFromHtml(html, sourceType);
  }

  async function fetchMateriasRegulares() {
    return fetchMateriasFromUrl(MATERIAS_REGULARES_URL, 'regular');
  }

  async function fetchMateriasItinerario() {
    return fetchMateriasFromUrl(MATERIAS_ITINERARIO_URL, 'itinerario');
  }

  async function fetchMateriasDisponibles() {
    const [regulares, itinerario] = await Promise.all([
      fetchMateriasRegulares(),
      fetchMateriasItinerario()
    ]);

    return dedupeMaterias([...regulares, ...itinerario]);
  }

  window.AespScraper = {
    fetchMateriasDisponibles,
    fetchMateriasRegulares,
    fetchMateriasItinerario,
    getCourses
  };
})();
