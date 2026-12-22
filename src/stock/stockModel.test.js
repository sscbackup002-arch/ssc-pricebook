import test from 'node:test'
import assert from 'node:assert/strict'
import {
  allocateStockDeduction,
  buildStockFields,
  getStockSplit,
  getStockTotal,
  hasTrackedStock,
  receiveStockIntoWarehouse,
  restoreStockAllocation
} from './stockModel.js'

test('legacy total stock is treated as shelf stock until migrated', () => {
  assert.deepEqual(getStockSplit({ stock: 12 }), { stockShelf: 12, stockWarehouse: 0 })
  assert.equal(getStockTotal({ stock: 12 }), 12)
})

test('split fields are authoritative over a stale total and legacy aliases are understood', () => {
  assert.deepEqual(getStockSplit({ stock: 100, stockShelf: 4, stockWarehouse: 6 }), {
    stockShelf: 4,
    stockWarehouse: 6
  })
  assert.deepEqual(getStockSplit({ stock: 12, shelfStock: 5, warehouseStock: 7 }), {
    stockShelf: 5,
    stockWarehouse: 7
  })
})

test('a missing split position is derived from the available total', () => {
  assert.deepEqual(getStockSplit({ stock: 12, stockShelf: 5 }), {
    stockShelf: 5,
    stockWarehouse: 7
  })
  assert.deepEqual(getStockSplit({ stockWarehouse: 3 }), {
    stockShelf: 0,
    stockWarehouse: 3
  })
})

test('explicit null total means stock is not tracked, but split-only records are tracked', () => {
  assert.equal(hasTrackedStock({ stock: null, stockShelf: 0, stockWarehouse: 0 }), false)
  assert.equal(hasTrackedStock({ stockShelf: 0, stockWarehouse: 0 }), true)
  assert.equal(hasTrackedStock({ stock: 0 }), true)
})

test('stock writes keep legacy aliases and total synchronized', () => {
  assert.deepEqual(buildStockFields(3, 8), {
    stock: 11,
    stockShelf: 3,
    stockWarehouse: 8,
    shelfStock: 3,
    warehouseStock: 8
  })
})

test('sales consume shelf stock first and record an exact reversible allocation', () => {
  const before = { stockShelf: 5, stockWarehouse: 8 }
  const deduction = allocateStockDeduction(before, 6)
  assert.deepEqual(deduction, {
    stockShelf: 0,
    stockWarehouse: 7,
    deductedFromShelf: 5,
    deductedFromWarehouse: 1
  })
  assert.deepEqual(restoreStockAllocation(deduction, {
    shelf: deduction.deductedFromShelf,
    warehouse: deduction.deductedFromWarehouse
  }), before)
})

test('receiving stock adds to warehouse without changing shelf stock', () => {
  assert.deepEqual(receiveStockIntoWarehouse({ stockShelf: 4, stockWarehouse: 3 }, 9), {
    stockShelf: 4,
    stockWarehouse: 12
  })
})
