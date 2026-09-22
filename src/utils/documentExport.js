import html2canvas from 'html2canvas'

const A4_WIDTH_PX = 794
const A4_HEIGHT_PX = 1123

export async function captureA4Document(element) {
  return html2canvas(element, {
    backgroundColor: '#ffffff',
    scale: 2,
    useCORS: true,
    width: A4_WIDTH_PX,
    height: A4_HEIGHT_PX,
    windowWidth: A4_WIDTH_PX,
    windowHeight: A4_HEIGHT_PX,
    scrollX: 0,
    scrollY: 0,
    logging: false,
    onclone: (clonedDocument) => {
      clonedDocument.querySelectorAll('.document-preview-paper').forEach((preview) => {
        preview.style.setProperty('transform', 'none', 'important')
        preview.style.setProperty('padding', '0', 'important')
        preview.style.setProperty('margin', '0', 'important')
        preview.style.setProperty('display', 'flex', 'important')
        preview.style.setProperty('justify-content', 'center', 'important')
        preview.style.setProperty('align-items', 'center', 'important')
      })
      const paper = clonedDocument.querySelector('.document-template')
      if (!paper) return
      paper.style.setProperty('transform', 'none', 'important')
      paper.style.setProperty('width', `${A4_WIDTH_PX}px`, 'important')
      paper.style.setProperty('min-height', `${A4_HEIGHT_PX}px`, 'important')
      paper.style.setProperty('height', `${A4_HEIGHT_PX}px`, 'important')
      paper.style.setProperty('box-sizing', 'border-box', 'important')
      paper.style.setProperty('overflow', 'hidden', 'important')
      paper.style.setProperty('padding', '0', 'important')
      paper.style.setProperty('margin', 'auto', 'important')
      paper.style.setProperty('display', 'flex', 'important')
      paper.style.setProperty('position', 'relative', 'important')
      paper.style.setProperty('left', '0', 'important')
      paper.style.setProperty('top', '0', 'important')
    }
  })
}

export function canvasToBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

export function fitCanvasOnA4(canvas) {
  const ratio = canvas.width / canvas.height
  const width = Math.min(190, 285 * ratio)
  const height = width / ratio
  return { width, height, x: (210 - width) / 2, y: (297 - height) / 2 }
}