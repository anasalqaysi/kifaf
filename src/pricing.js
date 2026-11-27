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
  const safeSubtotal = Math.max(0, Number(subtotal) || 0)
  const safeCouponDiscount = Math.max(0, Math.min(safeSubtotal, Number(couponDiscount) || 0))
  const safePoints = Math.max(0, Math.floor(Number(points) || 0))
  const safeRedeemPoints = Math.max(1, Math.floor(Number(redeemPoints) || 100))
  const safeRedeemValue = Math.max(1, Number(redeemValue) || 10)

  const discountedSubtotal = Math.max(0, safeSubtotal - safeCouponDiscount)
  const blocks = usePoints
    ? Math.max(0, Math.min(Math.floor(safePoints / safeRedeemPoints), Math.floor(discountedSubtotal / safeRedeemValue)))
    : 0
  const pointsUsed = blocks * safeRedeemPoints
  const pointsDiscount = blocks * safeRedeemValue
  const rawFee = typeof customFee === 'number' && !isNaN(customFee) ? Math.max(0, customFee) : DELIVERY_FEE
  const fee = type === 'delivery' ? rawFee : 0
  const total = Math.max(0, Math.round((discountedSubtotal - pointsDiscount + fee) * 100) / 100)
  return { pointsUsed, pointsDiscount, deliveryFee: fee, total }
}
