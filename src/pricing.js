export const DELIVERY_FEE = 10

export const formatAmount = (amount) => {
  const num = Number(amount)
  return isNaN(num) ? '0' : num.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

export function calculateOrderTotal({
  subtotal,
  type,
  deliveryFee: customFee = undefined,
  couponDiscount = 0,
  points = 0,
  usePoints = false,
  redeemPoints = 100,
  redeemValue = 10,
}) {
  const discountedSubtotal = Math.max(0, subtotal - couponDiscount)
  const blocks = usePoints ? Math.max(0, Math.min(Math.floor(points / redeemPoints), Math.floor(discountedSubtotal / redeemValue))) : 0
  const pointsUsed = blocks * redeemPoints
  const pointsDiscount = blocks * redeemValue
  const fee = type === 'delivery' ? (typeof customFee === 'number' ? customFee : DELIVERY_FEE) : 0
  const total = Math.round((discountedSubtotal - pointsDiscount + fee) * 100) / 100
  return { pointsUsed, pointsDiscount, deliveryFee: fee, total }
}
