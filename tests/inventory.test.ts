import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createInventory } from '../samples/inventory/reserve.ts'

const request = { orderLineId: 'OL-1001', productCode: 'SKU-042', quantity: 5 }
function setup(stock: number, secondQuantity = 3) {
  return createInventory([
    { id: request.orderLineId, productCode: request.productCode, quantity: 5, owner: 'demo' },
    { id: 'OL-1002', productCode: request.productCode, quantity: secondQuantity, owner: 'demo' },
  ], { 'SKU-042': stock })
}

test('在庫不足では減算せず、残り3個を別の明細で全量引当できる', () => {
  const reserve = setup(3)
  assert.deepEqual(reserve('demo', request), { status: 409, body: { error: {
    code: 'INSUFFICIENT_STOCK', requestedQuantity: 5, availableQuantity: 3, shortageQuantity: 2,
  } } })
  assert.equal(reserve('demo', { ...request, orderLineId: 'OL-1002', quantity: 3 }).status, 201)
})

test('同一要求を再送しても追加減算せず、内容の変更は競合になる', () => {
  const reserve = setup(8)
  const first = reserve('demo', request)
  assert.equal(first.status, 201)
  assert.deepEqual(reserve('demo', request), { status: 200, body: first.body })
  assert.deepEqual(reserve('demo', { ...request, quantity: 4 }), { status: 409, body: { error: { code: 'RESERVATION_CONFLICT' } } })
  assert.equal(reserve('demo', { ...request, orderLineId: 'OL-1002', quantity: 3 }).status, 201)
})

test('同一在庫への競合要求では一方だけ成功する', async () => {
  const reserve = setup(5, 5)
  const results = await Promise.all(['OL-1001', 'OL-1002'].map(async orderLineId =>
    reserve('demo', { ...request, orderLineId })))
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409])
})

test('認証・入力・対象明細・権限を照合する', () => {
  const reserve = setup(5)
  assert.equal(reserve(undefined, request).status, 401)
  assert.equal(reserve('demo', { ...request, quantity: '5' }).status, 400)
  assert.equal(reserve('demo', { ...request, orderLineId: 'missing' }).status, 404)
  assert.equal(reserve('other', request).status, 403)
  assert.equal(reserve('demo', { ...request, quantity: 1 }).status, 422)
  assert.equal(reserve('demo', request).status, 201)
})
