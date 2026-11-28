import type { ShipmentRequest, ShipmentResult } from './system-a.ts'

export function createWarehouse() {
  const jobs = new Map<string, { reservationId: string; trackingNumber?: string }>()
  return {
    async accept(request: ShipmentRequest) {
      const job = jobs.get(request.shipmentId)
      if (job && job.reservationId !== request.reservationId) throw new Error('REQUEST_CONFLICT')
      if (!job) jobs.set(request.shipmentId, { reservationId: request.reservationId })
    },
    async notifyShipped(result: ShipmentResult, sendToDesk: (result: ShipmentResult) => Promise<void>) {
      const job = jobs.get(result.shipmentId)
      if (!job) throw new Error('UNKNOWN_SHIPMENT')
      if (job.trackingNumber && job.trackingNumber !== result.trackingNumber) throw new Error('RESULT_CONFLICT')
      job.trackingNumber = result.trackingNumber
      await sendToDesk(result)
    },
  }
}
