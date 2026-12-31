export const isActiveOrder = (order) => order.status !== 'مكتمل' && order.status !== 'ملغي'

export function getOrderSteps(isDelivery, { needsPaymentCoord = false, includeDesc = false } = {}) {
  const steps = [
    {
      key: 'جديد',
      label: includeDesc ? 'تم استلام الطلب' : 'تم الاستلام',
      iconKey: 'clock',
      ...(includeDesc
        ? {
            desc: needsPaymentCoord
              ? 'استلمنا طلبك — بانتظار تنسيق الدفع عبر واتساب لبدء التحضير'
              : 'استلمنا طلبك وبانتظار بدء التجهيز',
          }
        : {}),
    },
    {
      key: 'قيد التحضير',
      label: 'جاري التحضير',
      iconKey: 'cup',
      ...(includeDesc ? { desc: 'الباريستا يجهز مشروباتك وحلاك بعناية' } : {}),
    },
    {
      key: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام',
      label: isDelivery ? 'خرج للتوصيل' : 'جاهز للاستلام',
      iconKey: isDelivery ? 'truck' : 'bag',
      ...(includeDesc
        ? { desc: isDelivery ? 'كابتن التوصيل في طريقه إليك الآن' : 'طلبك جاهز ولذيذ، تفضل باستلامه' }
        : {}),
    },
    {
      key: 'مكتمل',
      label: 'تم التسليم',
      iconKey: 'check',
      ...(includeDesc ? { desc: 'بالعافية عليك! تم إكمال الطلب بنجاح' } : {}),
    },
  ]
  return steps
}

export function getOrderStepIndex(status) {
  if (status === 'قيد التحضير') return 1
  if (status === 'جاهز للاستلام' || status === 'خرج للتوصيل' || status === 'جاهز') return 2
  if (status === 'مكتمل') return 3
  return 0
}
