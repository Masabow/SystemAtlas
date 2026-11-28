export interface OrderLine {
  id: string
  productCode: string
  quantity: number
  owner: string
}

type Input = Omit<OrderLine, 'id' | 'owner'> & { orderLineId: string }
type Reservation = Omit<Input, 'quantity'> & { reservationId: string; reservedQuantity: number }

function isInput(value: unknown): value is Input {
  if (!value || typeof value !== 'object') return false
  const input = value as Partial<Input>
  return typeof input.orderLineId === 'string' && !!input.orderLineId.trim()
    && typeof input.productCode === 'string' && !!input.productCode.trim()
    && typeof input.quantity === 'number' && Number.isSafeInteger(input.quantity) && input.quantity > 0
}

const failure = (status: number, code: string, details = {}) => ({
  status, body: { error: { code, ...details } },
})

export function createInventory(lines: OrderLine[], initialStock: Record<string, number>) {
  const orders = new Map(lines.map(line => [line.id, line]))
  const stock = new Map(Object.entries(initialStock))
  const reservations = new Map<string, Reservation>()

  // All checks and writes run synchronously in one Node.js process.
  return function reserveStock(user: string | undefined, input: unknown) {
    if (!user) return failure(401, 'UNAUTHENTICATED')
    if (!isInput(input)) return failure(400, 'INVALID_REQUEST')
    const { orderLineId, productCode, quantity } = input
    const line = orders.get(orderLineId)
    if (!line) return failure(404, 'ORDER_LINE_NOT_FOUND')
    if (line.owner !== user) return failure(403, 'FORBIDDEN')

    const previous = reservations.get(orderLineId)
    if (previous) {
      if (previous.productCode !== productCode || previous.reservedQuantity !== quantity) {
        return failure(409, 'RESERVATION_CONFLICT')
      }
      return { status: 200, body: previous }
    }
    if (line.productCode !== productCode || line.quantity !== quantity) {
      return failure(422, 'ORDER_LINE_MISMATCH')
    }

    const availableQuantity = stock.get(productCode) ?? 0
    if (availableQuantity < quantity) {
      return failure(409, 'INSUFFICIENT_STOCK', {
        requestedQuantity: quantity, availableQuantity, shortageQuantity: quantity - availableQuantity,
      })
    }
    const reservation = {
      reservationId: 'RSV-' + (9001 + reservations.size), orderLineId, productCode, reservedQuantity: quantity,
    }
    stock.set(productCode, availableQuantity - quantity)
    reservations.set(orderLineId, reservation)
    return { status: 201, body: reservation }
  }
}
