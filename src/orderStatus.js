export const isActiveOrder = (order) => order.status !== 'مكتمل' && order.status !== 'ملغي'
