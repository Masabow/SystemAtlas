export interface ShipmentRequest {
  shipmentId: string
  reservationId: string
}

export interface ShipmentResult {
  shipmentId: string
  trackingNumber: string
}

export function createShippingDesk() {
  const shipments = new Map<string, { reservationId: string; trackingNumber?: string }>()
  return {
    async requestShipment(request: ShipmentRequest, sendToWarehouse: (request: ShipmentRequest) => Promise<void>) {
      const previous = shipments.get(request.shipmentId)
      if (previous && previous.reservationId !== request.reservationId) throw new Error('REQUEST_CONFLICT')
      if (!previous) shipments.set(request.shipmentId, { reservationId: request.reservationId })
      await sendToWarehouse(request)
    },
    async recordShipment(result: ShipmentResult) {
      const shipment = shipments.get(result.shipmentId)
      if (!shipment) throw new Error('UNKNOWN_SHIPMENT')
      if (shipment.trackingNumber && shipment.trackingNumber !== result.trackingNumber) throw new Error('RESULT_CONFLICT')
      shipment.trackingNumber = result.trackingNumber
    },
    status(id: string) {
      const shipment = shipments.get(id)
      if (!shipment) return '未登録'
      return shipment.trackingNumber ? '出荷済み' : '出荷待ち'
    },
  }
}
