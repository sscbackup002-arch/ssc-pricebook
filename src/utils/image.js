// บีบอัดรูปฝั่ง client แล้วคืนเป็น data URL (base64) เพื่อเก็บลง Firestore document โดยตรง
// ไม่ต้องใช้ Firebase Storage — แต่ต้องควบคุมขนาดให้เล็กพอ เพราะ Firestore จำกัด 1 เอกสาร ไม่เกิน ~1MB
// (ปรับ maxBytes ได้ต่อการเรียกใช้ — ตอนเก็บได้หลายรูปต่อสินค้า ควรบีบให้เล็กลงต่อรูปเพื่อไม่ให้รวมกันเกินโควตา)
const DEFAULT_MAX_DATA_URL_LENGTH = 220000 // ~220KB ต่อรูป เผื่อพื้นที่ให้เก็บได้หลายรูปต่อสินค้า

export function compressImageFile(file, { maxDimension = 800, startQuality = 0.75, maxBytes = DEFAULT_MAX_DATA_URL_LENGTH } = {}) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('กรุณาเลือกไฟล์รูปภาพเท่านั้น'))
      return
    }

    const reader = new FileReader()
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'))
    reader.onload = () => {
      const img = new window.Image()
      img.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปได้ ลองเลือกไฟล์อื่น'))
      img.onload = () => {
        let { width, height } = img
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width)
            width = maxDimension
          } else {
            width = Math.round((width * maxDimension) / height)
            height = maxDimension
          }
        }

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)

        let quality = startQuality
        let dataUrl = canvas.toDataURL('image/jpeg', quality)
        while (dataUrl.length > maxBytes && quality > 0.3) {
          quality -= 0.1
          dataUrl = canvas.toDataURL('image/jpeg', quality)
        }

        if (dataUrl.length > maxBytes) {
          reject(new Error('ไฟล์รูปใหญ่เกินไป กรุณาเลือกรูปอื่นหรือถ่ายใหม่ให้เล็กลง'))
          return
        }

        resolve(dataUrl)
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}
