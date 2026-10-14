import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../firebase'

const PUBLIC_FIELDS = [
  'name',
  'category',
  'subCategory',
  'note',
  'image',
  'images',
  'levels',
  'variants',
  'code',
  'number',
  'size'
]

export function publicProductDocument(product) {
  const data = {}
  PUBLIC_FIELDS.forEach((field) => { data[field] = product[field] ?? null })
  return { ...data, updatedAt: serverTimestamp() }
}

export async function syncPublicProductMirror(id, product) {
  if (product.shareEnabled) {
    await setDoc(doc(db, 'public_products', id), publicProductDocument(product))
  } else {
    await deleteDoc(doc(db, 'public_products', id)).catch(() => {})
  }
}
