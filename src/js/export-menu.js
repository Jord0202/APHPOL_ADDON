(function () {
  'use strict';

  class AespExportMenu {
    constructor() {
      this.container = null;
      this.dataProvider = null;
      this.isOpen = false;
      this.handleClick = this.handleClick.bind(this);
      this.handleDocumentClick = this.handleDocumentClick.bind(this);
    }

    mount(container, dataProvider) {
      this.container = container;
      this.dataProvider = typeof dataProvider === 'function' ? dataProvider : null;
      this.render();
      document.removeEventListener('click', this.handleDocumentClick);
      document.addEventListener('click', this.handleDocumentClick);
    }

    getData() {
      if (!this.dataProvider) return null;
      try { return this.dataProvider(); } catch (e) { return null; }
    }

    setOpen(isOpen) {
      this.isOpen = !!isOpen;
      if (!this.container) return;
      const menu = this.container.querySelector('.aesp-export-menu');
      const button = this.container.querySelector('[data-action="toggle-export-menu"]');
      if (menu) menu.classList.toggle('is-open', this.isOpen);
      if (button) button.setAttribute('aria-expanded', String(this.isOpen));
    }

    toggleOpen() { this.setOpen(!this.isOpen); }

    render() {
      if (!this.container) return;
      this.container.innerHTML = `
        <div class="aesp-export-wrapper">
          <button type="button" class="aesp-export-button" data-action="toggle-export-menu">
            Exportar ▾
          </button>
          <div class="aesp-export-menu">
            <button type="button" class="aesp-export-item" data-action="export-pdf">PDF</button>
            <button type="button" class="aesp-export-item" data-action="export-excel">Excel</button>
          </div>
        </div>
      `;
      this.container.querySelectorAll('[data-action]').forEach(el => el.addEventListener('click', this.handleClick));
    }

    handleClick(event) {
      const action = event.target.closest('[data-action]')?.getAttribute('data-action');
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();

      if (action === 'toggle-export-menu') {
        this.toggleOpen();
        return;
      }

      const data = this.getData();
      if (!data) return;

      if (action === 'export-pdf') this.exportPdf(data);
      if (action === 'export-excel') this.exportExcel(data);
      this.setOpen(false);
    }

    handleDocumentClick(event) {
      if (this.container && !this.container.contains(event.target)) this.setOpen(false);
    }

    // --- LÓGICA DE EXPORTACIÓN ---

    exportPdf(data) {
      this.exportPdfWithPdfMake(data);
    }

    exportPdfWithPdfMake(data) {
      if (!window.pdfMake || typeof window.pdfMake.createPdf !== 'function') {
        return;
      }

      const fileName = `${this.sanitizeFileName(data.fileBaseName || data.title)}.pdf`;
      const docDefinition = this.buildPdfMakeCalendarDoc(data);
      window.pdfMake.createPdf(docDefinition).download(fileName);
    }

    buildPdfMakeCalendarDoc(data) {
      const title = String(data?.title || 'Horario de Clases');
      const dayKeys = Array.isArray(data?.dayKeys) ? data.dayKeys : (Array.isArray(data?.days) ? data.days : []);
      const dayHeaders = Array.isArray(data?.dayHeaders) && data.dayHeaders.length === dayKeys.length ? data.dayHeaders : dayKeys;
      const timeLabels = Array.isArray(data?.timeLabels) ? data.timeLabels : [];
      const cells = data?.cells || {};

      const rowCount = timeLabels.length;
      const colCount = dayKeys.length + 1; 
      const body = [];

      const headerRow = [{ text: 'Hora', style: 'headerCell', alignment: 'center' }];
      dayHeaders.forEach((d) => headerRow.push({ text: String(d || ''), style: 'headerCell', alignment: 'center' }));
      body.push(headerRow);

      for (let r = 0; r < rowCount; r += 1) {
        const row = new Array(colCount);
        row[0] = { text: String(timeLabels[r] || ''), style: 'timeCell', alignment: 'center' };
        for (let c = 1; c < colCount; c += 1) {
          row[c] = { text: ' ', style: 'emptyCell' };
        }
        body.push(row);
      }

      for (let c = 0; c < dayKeys.length; c += 1) {
        const day = dayKeys[c];
        for (let r = 0; r < rowCount; r += 1) {
          const key = `${day}::${timeLabels[r]}`;
          const cell = cells[key];
          if (!cell || cell === null) continue;

          const span = Math.max(1, Number(cell.rowspan || 1));
          const fill = this.normalizeHex(cell.color || '#dbeafe');
          body[r + 1][c + 1] = {
            text: String(cell.text || ''),
            style: 'eventCell',
            fillColor: fill,
            color: this.getContrastYIQ(fill),
            rowSpan: span
          };

          for (let k = 1; k < span; k += 1) {
            if (r + k < rowCount) {
              body[r + k + 1][c + 1] = {};
            }
          }
        }
      }

      const widths = [42].concat(dayKeys.map(() => '*'));
      return {
        pageOrientation: 'landscape',
        pageMargins: [14, 14, 14, 14],
        defaultStyle: {
          fontSize: 8
        },
        content: [
          { text: title, style: 'title', margin: [0, 0, 0, 8] },
          {
            table: {
              headerRows: 1,
              widths,
              body
            },
            layout: {
              fillColor: (rowIndex, node, columnIndex) => {
                if (rowIndex === 0) return '#F3F4F6';
                if (columnIndex === 0) return '#F8FAFC';
                return null;
              },
              hLineColor: () => '#D5DAE1',
              vLineColor: () => '#D5DAE1',
              hLineWidth: () => 0.6,
              vLineWidth: () => 0.6,
              paddingLeft: () => 4,
              paddingRight: () => 4,
              paddingTop: () => 3,
              paddingBottom: () => 3
            }
          }
        ],
        styles: {
          title: { bold: true, fontSize: 11, color: '#0f172a' },
          headerCell: { bold: true, color: '#22303d', fontSize: 8 },
          timeCell: { color: '#475569', fontSize: 7 },
          emptyCell: { color: '#FFFFFF', fontSize: 1 },
          eventCell: { bold: false, fontSize: 7, lineHeight: 1.1 }
        }
      };
    }

    exportExcel(data) {
      const blob = this.buildXlsxBlob(data);
      this.downloadBlob(blob, data, 'xlsx');
    }

    buildXlsxBlob(data) {
      const files = this.buildXlsxFiles(data);
      const archive = this.createZipArchive(files);
      return new Blob([archive], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
    }

    buildXlsxFiles(data) {
      const packageData = this.buildXlsxPackage(data);
      return {
        '[Content_Types].xml': packageData.contentTypesXml,
        '_rels/.rels': packageData.rootRelsXml,
        'docProps/core.xml': packageData.corePropsXml,
        'docProps/app.xml': packageData.appPropsXml,
        'xl/workbook.xml': packageData.workbookXml,
        'xl/_rels/workbook.xml.rels': packageData.workbookRelsXml,
        'xl/styles.xml': packageData.stylesXml,
        'xl/worksheets/sheet1.xml': packageData.sheetXml
      };
    }

    buildXlsxPackage(data) {
      const title = String(data?.title || 'Horario');
      const layout = String(data?.layout || 'list');
      const colCount = layout === 'calendar'
        ? Math.max(1, (Array.isArray(data?.days) ? data.days.length : 0) + 1)
        : Math.max(1, Array.isArray(data?.columns) ? data.columns.length : 0);

      const stylesXml = this.buildXlsxStylesXml(data);
      const sheetXml = layout === 'calendar'
        ? this.buildCalendarSheetXml(data)
        : this.buildListSheetXml(data);

      return {
        contentTypesXml: this.buildContentTypesXml(),
        rootRelsXml: this.buildRootRelsXml(),
        corePropsXml: this.buildCorePropsXml(title),
        appPropsXml: this.buildAppPropsXml(),
        workbookXml: this.buildWorkbookXml(title),
        workbookRelsXml: this.buildWorkbookRelsXml(),
        stylesXml,
        sheetXml,
        colCount
      };
    }

    buildContentTypesXml() {
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;
    }

    buildRootRelsXml() {
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
    }

    buildCorePropsXml(title) {
      const now = new Date().toISOString();
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${this.escapeXml(title || 'Horario')}</dc:title>
  <dc:creator>AESP Addon</dc:creator>
  <cp:lastModifiedBy>AESP Addon</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>
</cp:coreProperties>`;
    }

    buildAppPropsXml() {
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <DocSecurity>0</DocSecurity>
  <ScaleCrop>false</ScaleCrop>
  <HeadingPairs>
    <vt:vector size="2" baseType="variant">
      <vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant>
      <vt:variant><vt:i4>1</vt:i4></vt:variant>
    </vt:vector>
  </HeadingPairs>
  <TitlesOfParts>
    <vt:vector size="1" baseType="lpstr">
      <vt:lpstr>Horario</vt:lpstr>
    </vt:vector>
  </TitlesOfParts>
  <Application>AESP Addon</Application>
    <Company>AESP</Company>
  <LinksUpToDate>false</LinksUpToDate>
  <SharedDoc>false</SharedDoc>
  <HyperlinksChanged>false</HyperlinksChanged>
  <AppVersion>16.0300</AppVersion>
</Properties>`;
    }

    buildWorkbookXml(sheetName) {
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${this.escapeXml(String(sheetName || 'Horario'))}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;
    }

    buildWorkbookRelsXml() {
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;
    }

    buildXlsxStylesXml(data) {
      const calendarPalette = this.getCalendarPalette(data);
      const colorStyles = calendarPalette.map((hex, index) => (
        `<xf numFmtId="0" fontId="${this.getContrastYIQ(hex) === '#FFFFFF' ? 1 : 0}" fillId="${index + 2}" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>`
      ));

      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
  </fonts>
  <fills count="${2 + calendarPalette.length}">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    ${calendarPalette.map((hex) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${hex.replace('#', '')}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"><color rgb="FF64748B"/></left><right style="thin"><color rgb="FF64748B"/></right><top style="thin"><color rgb="FF64748B"/></top><bottom style="thin"><color rgb="FF64748B"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="${5 + calendarPalette.length}">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="11" borderId="1" xfId="0" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="11" borderId="1" xfId="0" applyFill="1" applyAlignment="1"><alignment vertical="center" horizontal="center" wrapText="1"/></xf>
    ${colorStyles.join('')}
  </cellXfs>
</styleSheet>`;
    }

    buildListSheetXml(data) {
      const title = String(data?.title || 'Horario');
      const columns = Array.isArray(data?.columns) ? data.columns : [];
      const rows = Array.isArray(data?.rows) ? data.rows : [];
      const sheetRows = [];
      const mergeCells = [];
      const titleEnd = this.columnLetter(Math.max(1, columns.length));
      sheetRows.push(this.ooRow(1, [{ r: 'A1', t: title, s: 0 }], 24));
      mergeCells.push(`A1:${titleEnd}1`);
      sheetRows.push(this.ooRow(2, columns.map((column, index) => ({ r: `${this.columnLetter(index + 1)}2`, t: column, s: 1 })), 20));
      rows.forEach((row, rowIndex) => {
        const excelRow = rowIndex + 3;
        sheetRows.push(this.ooRow(excelRow, row.map((cell, cellIndex) => ({ r: `${this.columnLetter(cellIndex + 1)}${excelRow}`, t: cell, s: (rowIndex % 2 === 0 ? 2 : 3) })), 32));
      });
      const colWidths = this.getListColumnWidths(columns.length);
      return this.wrapXlsxSheetXml(sheetRows.join(''), mergeCells, colWidths);
    }

    buildCalendarSheetXml(data) {
      const title = String(data?.title || 'Horario de Clases');
      const dayKeys = Array.isArray(data?.dayKeys) ? data.dayKeys : (Array.isArray(data?.days) ? data.days : []);
      const dayHeaders = Array.isArray(data?.dayHeaders) && data.dayHeaders.length === dayKeys.length
        ? data.dayHeaders
        : dayKeys;
      const timeLabels = Array.isArray(data?.timeLabels) ? data.timeLabels : [];
      const cells = data?.cells && typeof data.cells === 'object' ? data.cells : {};
      const sheetRows = [];
      const mergeCells = [];
      const calendarPalette = this.getCalendarPalette(data);
      const getColorStyle = (color) => 5 + Math.max(0, calendarPalette.findIndex((hex) => this.normalizeHex(hex) === this.normalizeHex(color)));

      sheetRows.push(this.ooRow(1, [{ r: 'A1', t: title, s: 0 }], 24));
      mergeCells.push(`A1:${this.columnLetter(dayKeys.length + 1)}1`);
      sheetRows.push(this.ooRow(2, [
        { r: 'A2', t: 'Hora', s: 1 },
        ...dayHeaders.map((day, index) => ({ r: `${this.columnLetter(index + 2)}2`, t: day, s: 1 }))
      ], 20));

      const skipRows = {};
      timeLabels.forEach((timeLabel, rowIndex) => {
        const excelRow = rowIndex + 3;
        const rowCells = [{ r: `A${excelRow}`, t: timeLabel, s: 4 }];
        dayKeys.forEach((dayKey, dayIndex) => {
          const key = `${dayKey}::${timeLabel}`;
          if (skipRows[key]) {
            skipRows[key] -= 1;
            return;
          }
          const cell = cells[key];
          const col = this.columnLetter(dayIndex + 2);
          if (!cell) {
            rowCells.push({ r: `${col}${excelRow}`, t: '', s: 2 });
            return;
          }
          const span = Math.max(1, Number(cell.rowspan || 1));
          const mergeRef = span > 1 ? `${col}${excelRow}:${col}${excelRow + span - 1}` : null;
          if (mergeRef) {
            mergeCells.push(mergeRef);
          }
          const styleIndex = Math.max(5, getColorStyle(cell.color || '#DBEAFE'));
          rowCells.push({ r: `${col}${excelRow}`, t: cell.text || '', s: styleIndex });
          for (let i = 1; i < span; i += 1) {
            const nextLabel = timeLabels[rowIndex + i];
            if (!nextLabel) {
              break;
            }
            skipRows[`${dayKey}::${nextLabel}`] = 1;
          }
        });
        sheetRows.push(this.ooRow(excelRow, rowCells, 34));
      });

      const colWidths = this.getCalendarColumnWidths(dayKeys.length);
      return this.wrapXlsxSheetXml(sheetRows.join(''), mergeCells, colWidths);
    }

    getListColumnWidths(columnCount) {
      const widths = [];
      for (let i = 0; i < Math.max(1, columnCount); i += 1) {
        widths.push(i === 0 ? 18 : 24);
      }
      return widths;
    }

    getCalendarColumnWidths(dayCount) {
      const widths = [12];
      for (let i = 0; i < Math.max(1, dayCount); i += 1) {
        widths.push(24);
      }
      return widths;
    }

    getCalendarPalette(data) {
      const base = ['#00447B', '#D9E8F5', '#C9DDF0', '#B8D2EA', '#A7C6E3', '#E8DFC8', '#EFE8D6', '#E2E8F0', '#EDF3FA', '#F8FAFC'];
      try {
        const baseNorm = base.map((b) => this.normalizeHex(b));
        const extra = [];
        const cells = data && data.cells && typeof data.cells === 'object' ? data.cells : {};
        Object.values(cells).forEach((cell) => {
          if (!cell || !cell.color) return;
          const color = this.normalizeHex(cell.color);
          if (!baseNorm.includes(color) && !extra.includes(color)) {
            extra.push(color);
          }
        });
        return [...base, ...extra];
      } catch (e) {
        return base;
      }
    }



    columnLetter(index) {
      let n = Math.max(1, Number(index) || 1);
      let result = '';
      while (n > 0) {
        const remainder = (n - 1) % 26;
        result = String.fromCharCode(65 + remainder) + result;
        n = Math.floor((n - 1) / 26);
      }
      return result;
    }

    ooRow(rowNumber, cells, height) {
      return `<row r="${rowNumber}" spans="1:20" ht="${height}" customHeight="1">${cells.map((cell) => this.ooCell(cell.r, cell.t, cell.s)).join('')}</row>`;
    }

    ooCell(ref, value, styleIndex = 0) {
      return `<c r="${ref}" s="${styleIndex}" t="inlineStr"><is><t xml:space="preserve">${this.escapeXml(value)}</t></is></c>`;
    }

    wrapXlsxSheetXml(rowsXml, mergeCells = [], colWidths = []) {
      const mergeXml = mergeCells.length > 0 ? `<mergeCells count="${mergeCells.length}">${mergeCells.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>` : '';
      const colsXml = colWidths.length > 0
        ? `<cols>${colWidths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`
        : '';
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${colsXml}
  <sheetData>
    ${rowsXml}
  </sheetData>
  ${mergeXml}
</worksheet>`;
    }

    createZipArchive(files) {
      const utf8 = new TextEncoder();
      const fileEntries = Object.entries(files).map(([name, content]) => {
        const bytes = typeof content === 'string' ? utf8.encode(content) : new Uint8Array(content);
        const nameBytes = utf8.encode(name);
        const crc = this.crc32(bytes);
        const localHeader = this.concatUint8Arrays([
          this.u32le(0x04034b50),
          this.u16le(20),
          this.u16le(0),
          this.u16le(0),
          this.u16le(0),
          this.u16le(0),
          this.u32le(crc),
          this.u32le(bytes.length),
          this.u32le(bytes.length),
          this.u16le(nameBytes.length),
          this.u16le(0),
          nameBytes
        ]);
        return { name, bytes, nameBytes, crc, localHeader };
      });

      const localParts = [];
      const centralParts = [];
      let offset = 0;

      fileEntries.forEach((entry) => {
        localParts.push(entry.localHeader, entry.bytes);
        centralParts.push(this.concatUint8Arrays([
          this.u32le(0x02014b50),
          this.u16le(20),
          this.u16le(20),
          this.u16le(0),
          this.u16le(0),
          this.u16le(0),
          this.u16le(0),
          this.u32le(entry.crc),
          this.u32le(entry.bytes.length),
          this.u32le(entry.bytes.length),
          this.u16le(entry.nameBytes.length),
          this.u16le(0),
          this.u16le(0),
          this.u16le(0),
          this.u16le(0),
          this.u32le(0),
          this.u32le(offset),
          entry.nameBytes
        ]));
        offset += entry.localHeader.length + entry.bytes.length;
      });

      const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
      const centralOffset = offset;
      const eocd = this.concatUint8Arrays([
        this.u32le(0x06054b50),
        this.u16le(0),
        this.u16le(0),
        this.u16le(fileEntries.length),
        this.u16le(fileEntries.length),
        this.u32le(centralSize),
        this.u32le(centralOffset),
        this.u16le(0)
      ]);

      const zip = new Uint8Array(offset + centralSize + eocd.length);
      let cursor = 0;
      localParts.forEach((part) => {
        zip.set(part, cursor);
        cursor += part.length;
      });
      centralParts.forEach((part) => {
        zip.set(part, cursor);
        cursor += part.length;
      });
      zip.set(eocd, cursor);
      return zip;
    }

    concatUint8Arrays(parts) {
      const size = parts.reduce((sum, part) => sum + part.length, 0);
      const out = new Uint8Array(size);
      let offset = 0;
      parts.forEach((part) => {
        out.set(part, offset);
        offset += part.length;
      });
      return out;
    }

    u16le(value) {
      const buffer = new ArrayBuffer(2);
      new DataView(buffer).setUint16(0, value, true);
      return new Uint8Array(buffer);
    }

    u32le(value) {
      const buffer = new ArrayBuffer(4);
      new DataView(buffer).setUint32(0, value >>> 0, true);
      return new Uint8Array(buffer);
    }

    crc32(bytes) {
      let crc = 0xFFFFFFFF;
      for (let i = 0; i < bytes.length; i += 1) {
        crc = (crc >>> 8) ^ this.getCrcTable()[(crc ^ bytes[i]) & 0xFF];
      }
      return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    getCrcTable() {
      if (this._crcTable) {
        return this._crcTable;
      }
      const table = new Uint32Array(256);
      for (let n = 0; n < 256; n += 1) {
        let c = n;
        for (let k = 0; k < 8; k += 1) {
          c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[n] = c >>> 0;
      }
      this._crcTable = table;
      return table;
    }

    downloadBlob(blob, data, ext) {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${this.sanitizeFileName(data.fileBaseName || data.title)}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    }

    // --- GENERACIÓN EXCEL ---

    buildCalendarSpreadsheetXml(data) {
      const title = String(data?.title || 'Horario de Clases');
      const days = Array.isArray(data?.days) ? data.days : [];
      const timeLabels = Array.isArray(data?.timeLabels) ? data.timeLabels : [];
      const cells = data?.cells || {};

      const styleRegistry = new Map();
      const dynamicStyles = [];

      const getStyleId = (color) => {
        const hex = this.normalizeHex(color);
        if (styleRegistry.has(hex)) return styleRegistry.get(hex);
        const id = `sCal${styleRegistry.size + 1}`;
        styleRegistry.set(hex, id);
        dynamicStyles.push(`
          <Style ss:ID="${id}">
            <Font ss:Bold="1" ss:Color="${this.getContrastYIQ(hex)}"/>
            <Interior ss:Color="${hex}" ss:Pattern="Solid"/>
            <Alignment ss:Vertical="Top" ss:WrapText="1"/>
            <Borders>${this.getXmlBorders('#94A3B8')}</Borders>
          </Style>`);
        return id;
      };

      let rowsXml = `<Row ss:Height="24"><Cell ss:StyleID="sTitle" ss:MergeAcross="${days.length}"><Data ss:Type="String">${this.escapeXml(title)}</Data></Cell></Row>`;
      rowsXml += `<Row ss:Height="20"><Cell ss:StyleID="sHeader"><Data ss:Type="String">Hora</Data></Cell>` + 
                 days.map(d => `<Cell ss:StyleID="sHeader"><Data ss:Type="String">${this.escapeXml(d)}</Data></Cell>`).join('') + `</Row>`;

      const skipRows = {};
      timeLabels.forEach((time, rIdx) => {
        let rowContent = `<Cell ss:StyleID="sTime"><Data ss:Type="String">${this.escapeXml(time)}</Data></Cell>`;
        days.forEach(day => {
          const key = `${day}::${time}`;
          if (skipRows[key]) { skipRows[key]--; return; }
          const cell = cells[key];
          if (!cell) {
            rowContent += `<Cell ss:StyleID="sEmpty"><Data ss:Type="String"></Data></Cell>`;
          } else {
            const span = Math.max(1, cell.rowspan || 1);
            const style = getStyleId(cell.color);
            rowContent += `<Cell ss:StyleID="${style}" ${span > 1 ? `ss:MergeDown="${span - 1}"` : ''}><Data ss:Type="String">${this.escapeXml(cell.text)}</Data></Cell>`;
            for (let i = 1; i < span; i++) {
              if (timeLabels[rIdx + i]) skipRows[`${day}::${timeLabels[rIdx + i]}`] = 1;
            }
          }
        });
        rowsXml += `<Row ss:Height="25">${rowContent}</Row>`;
      });

      const baseStyles = `
        <Style ss:ID="sTitle"><Font ss:Bold="1" ss:Color="#FFFFFF" ss:Size="12"/><Interior ss:Color="#0F172A" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
        <Style ss:ID="sHeader"><Font ss:Bold="1" ss:Color="#1E3A8A"/><Interior ss:Color="#DBEAFE" ss:Pattern="Solid"/><Borders>${this.getXmlBorders('#94A3B8')}</Borders><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
        <Style ss:ID="sTime"><Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Borders>${this.getXmlBorders('#CBD5E1')}</Borders></Style>
        <Style ss:ID="sEmpty"><Borders>${this.getXmlBorders('#E2E8F0')}</Borders></Style>
      `;

      return this.wrapExcel(baseStyles + dynamicStyles.join(''), rowsXml);
    }


    // --- HELPERS ---

    getContrastYIQ(hexcolor) {
      hexcolor = hexcolor.replace("#", "");
      const r = parseInt(hexcolor.substr(0, 2), 16);
      const g = parseInt(hexcolor.substr(2, 2), 16);
      const b = parseInt(hexcolor.substr(4, 2), 16);
      const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
      return (yiq >= 128) ? '#000000' : '#FFFFFF';
    }

    normalizeHex(color) {
      const c = String(color || '#DBEAFE').replace('#', '');
      return '#' + (c.length === 6 ? c : 'DBEAFE').toUpperCase();
    }

    getXmlBorders(c) {
      return ['Top','Bottom','Left','Right'].map(p => `<Border ss:Position="${p}" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${c}"/>`).join('');
    }

    wrapExcel(styles, rows) {
      return `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles>${styles}</Styles><Worksheet ss:Name="Horario"><Table ss:DefaultColumnWidth="100">${rows}</Table></Worksheet></Workbook>`;
    }

    escapeXml(v) { return String(v||'').replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c])); }
    sanitizeFileName(v) { return String(v || 'export').toLowerCase().replace(/[^a-z0-9]/g, '_'); }
  }

  window.AespExportMenu = AespExportMenu;
})();