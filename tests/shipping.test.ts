import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createShippingDesk } from '../samples/shipping/system-a.ts'
import { createWarehouse } from '../samples/shipping/system-b.ts'
import { createInventory } from '../samples/inventory/reserve.ts'

test('A で引当、B で出荷受付、後続の通知で A の状態を更新する', async () => {
  const desk = createShippingDesk()
  const warehouse = createWarehouse()
  const reserve = createInventory([{ id: 'OL-1', owner: 'demo', productCode: 'SKU', quantity: 1 }], { SKU: 1 })
  const { body } = reserve('demo', { orderLineId: 'OL-1', productCode: 'SKU', quantity: 1 })
  assert.ok('reservationId' in body)
  const request = { shipmentId: 'SHIP-001', reservationId: body.reservationId }
  await desk.requestShipment(request, warehouse.accept)
  await desk.requestShipment(request, warehouse.accept)
  assert.equal(desk.status(request.shipmentId), '出荷待ち')
  const result = { shipmentId: request.shipmentId, trackingNumber: 'TRACK-001' }
  await assert.rejects(warehouse.notifyShipped(result, async () => { throw new Error('通知未達') }))
  assert.equal(desk.status(request.shipmentId), '出荷待ち')
  await warehouse.notifyShipped(result, desk.recordShipment)
  await warehouse.notifyShipped(result, desk.recordShipment)
  assert.equal(desk.status(request.shipmentId), '出荷済み')
  await assert.rejects(desk.recordShipment({ ...result, trackingNumber: 'OTHER' }), /RESULT_CONFLICT/)
  await assert.rejects(warehouse.accept({ ...request, reservationId: 'OTHER' }), /REQUEST_CONFLICT/)
  await assert.rejects(desk.recordShipment({ ...result, shipmentId: 'UNKNOWN' }), /UNKNOWN_SHIPMENT/)
})
