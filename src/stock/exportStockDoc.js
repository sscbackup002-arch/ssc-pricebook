import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import * as XLSX from 'xlsx'
import JSZip from 'jszip'

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function a4Size(orientation) {
  return orientation === 'landscape'
    ? { width: 1123, height: 794 }
    : { width: 794, height: 1123 }
}

export function buildStockPages({ title, headers, rows, meta = {}, orientation = 'portrait' }) {
  const size = a4Size(orientation)
  const rowCount = orientation === 'landscape' ? 18 : 24
  const pageRows = rows.length ? [rows.slice(0, rowCount)] : [[]]
  for (let index = rowCount; index < rows.length; index += rowCount) {
    pageRows.push(rows.slice(index, index + rowCount))
  }
  return pageRows.map((page, index) => {
    const tableRows = page.map((row, rowIndex) =>
      `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}<th class="row-number">${rowIndex + 1 + index * rowCount}</th></tr>`
    ).join('')
    return {
      ...size,
      html: `
        <article class="stock-a4-page" style="width:${size.width}px;height:${size.height}px">
          <header class="stock-a4-header">
            <div><strong>SSC Product</strong><span>${escapeHtml(meta.shopAddress || 'ระบบบริหารจัดการคลังสินค้า')}</span></div>
            <div class="stock-a4-title"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(meta.docNo || '')}</p><p>${escapeHtml(meta.date || '')}</p></div>
          </header>
          <section class="stock-a4-body">
            <table>
              <thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}<th class="row-number">ลำดับ</th></tr></thead>
              <tbody>${tableRows || '<tr><td class="empty" colspan="' + (headers.length + 1) + '">ไม่มีรายการ</td></tr>'}</tbody>
            </table>
          </section>
          <footer class="stock-a4-footer">
            <div><b>ผู้จัดทำ</b><span>........................................</span></div>
            <div><b>ผู้อนุมัติ</b><span>........................................</span></div>
            <span class="page-number">หน้า ${index + 1}/${pageRows.length}</span>
          </footer>
        </article>`
    }
  })
}

async function capturePages(pages) {
  const canvases = []
  for (const page of pages) {
    const host = document.createElement('div')
    host.className = 'stock-a4-export-host'
    host.innerHTML = page.html
    document.body.appendChild(host)
    const canvas = await html2canvas(host.firstElementChild, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
      logging: false,
      width: page.width,
      height: page.height,
      windowWidth: page.width,
      windowHeight: page.height
    })
    host.remove()
    canvases.push(canvas)
  }
  return canvases
}

export async function exportStockDocument({ format, title, headers, rows, meta, orientation = 'portrait', fileBase }) {
  const base = fileBase || `stock-${new Date().toISOString().slice(0, 10)}`
  if (format === 'xlsx') {
    const sheetRows = rows.map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])))
    const workbook = XLSX.utils.book_new()
    const worksheet = XLSX.utils.json_to_sheet(sheetRows)
    worksheet['!autofilter'] = { ref: worksheet['!ref'] || `A1:${String.fromCharCode(64 + headers.length)}${Math.max(1, sheetRows.length + 1)}` }
    worksheet['!orientation'] = orientation
    worksheet['!pageSetup'] = {
      paperSize: 9,
      orientation: orientation === 'landscape' ? 'landscape' : 'portrait',
      fitToWidth: 1,
      fitToHeight: 0
    }
    worksheet['!printHeader'] = `&C${title}`
    worksheet['!printFooter'] = '&Lผู้จัดทำ: &Rหน้า &P / &N'
    worksheet['!margins'] = { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
    XLSX.utils.book_append_sheet(workbook, worksheet, 'รายงาน')
    XLSX.writeFile(workbook, `${base}.xlsx`)
    return
  }

  const pages = buildStockPages({ title, headers, rows, meta, orientation })
  const canvases = await capturePages(pages)

  if (format === 'pdf') {
    const pdf = new jsPDF({
      orientation,
      unit: 'mm',
      format: 'a4',
      hotfixes: ['px_scaling']
    })
    canvases.forEach((canvas, index) => {
      if (index > 0) pdf.addPage('a4', orientation)
      const pageWidth = orientation === 'landscape' ? 297 : 210
      const pageHeight = orientation === 'landscape' ? 210 : 297
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pageWidth, pageHeight)
    })
    pdf.save(`${base}.pdf`)
    return
  }

  if (canvases.length === 1) {
    const anchor = document.createElement('a')
    anchor.href = canvases[0].toDataURL('image/png')
    anchor.download = `${base}.png`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    return
  }

  const zip = new JSZip()
  canvases.forEach((canvas, index) => {
    zip.file(`${base}-page-${index + 1}.png`, canvas.toDataURL('image/png').split(',')[1], { base64: true })
  })
  const blob = await zip.generateAsync({ type: 'blob' })
  const anchor = document.createElement('a')
  anchor.href = URL.createObjectURL(blob)
  anchor.download = `${base}.zip`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
}
