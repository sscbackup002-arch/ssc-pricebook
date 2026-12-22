export function getStockSplit(product) {
  const totalIsSet = product?.stock !== undefined && product.stock !== null
  const total = Number(product?.stock ?? 0) || 0
  const shelfValue = product?.stockShelf !== undefined ? product.stockShelf : product?.shelfStock
  const warehouseValue = product?.stockWarehouse !== undefined ? product.stockWarehouse : product?.warehouseStock
  const hasShelf = shelfValue !== undefined && shelfValue !== null
  const hasWarehouse = warehouseValue !== undefined && warehouseValue !== null

  if (hasShelf || hasWarehouse) {
    const stockShelf = hasShelf
      ? Number(shelfValue ?? 0) || 0
      : totalIsSet ? total - (Number(warehouseValue ?? 0) || 0) : 0
    const stockWarehouse = hasWarehouse
      ? Number(warehouseValue ?? 0) || 0
      : totalIsSet ? total - stockShelf : 0
    return { stockShelf, stockWarehouse }
  }

  return {
    stockShelf: total,
    stockWarehouse: 0
  }
}

export function getStockTotal(product) {
  const split = getStockSplit(product)
  return split.stockShelf + split.stockWarehouse
}

export function hasTrackedStock(product) {
  if (product?.stock !== undefined) return product.stock !== null
  return [
    product?.stockShelf,
    product?.stockWarehouse,
    product?.shelfStock,
    product?.warehouseStock
  ].some((value) => value !== undefined && value !== null)
}

export function buildStockFields(stockShelf, stockWarehouse) {
  const shelf = Number(stockShelf) || 0
  const warehouse = Number(stockWarehouse) || 0
  return {
    stock: shelf + warehouse,
    stockShelf: shelf,
    stockWarehouse: warehouse,
    shelfStock: shelf,
    warehouseStock: warehouse
  }
}

export function allocateStockDeduction(split, quantity) {
  const fromShelf = Math.min(Math.max(0, split.stockShelf), quantity)
  const fromWarehouse = quantity - fromShelf
  return {
    stockShelf: split.stockShelf - fromShelf,
    stockWarehouse: split.stockWarehouse - fromWarehouse,
    deductedFromShelf: fromShelf,
    deductedFromWarehouse: fromWarehouse
  }
}

export function receiveStockIntoWarehouse(split, quantity) {
  return {
    stockShelf: split.stockShelf,
    stockWarehouse: split.stockWarehouse + quantity
  }
}

export function restoreStockAllocation(split, allocation) {
  return {
    stockShelf: split.stockShelf + allocation.shelf,
    stockWarehouse: split.stockWarehouse + allocation.warehouse
  }
}

export function buildMigrationPreview(products, destination) {
  const pending = products.filter((product) =>
    product.stockShelf === undefined && product.stockWarehouse === undefined
  )
  return {
    pending,
    sample: pending.slice(0, 8).map((product) => {
      const legacy = Number(product.stock ?? 0) || 0
      return {
        id: product.id,
        name: product.name || '-',
        legacy,
        stockShelf: destination === 'shelf' ? legacy : 0,
        stockWarehouse: destination === 'warehouse' ? legacy : 0
      }
    })
  }
}
