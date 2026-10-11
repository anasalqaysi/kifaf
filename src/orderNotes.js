export function formatOrderNotes(order) {
  return [
    order.note,
    order.address ? `العنوان: ${order.address}` : null,
    order.deliveryZone?.name ? `النطاق: ${order.deliveryZone.name}` : null,
    order.mapLink ? `قوقل ماب: ${order.mapLink}` : null,
  ].filter(Boolean).join('\n')
}

export function parseOrderNotes(notes = '') {
  // Read both the original marked records and the current plain text format.
  const addressPattern = /^(?:\u{1F4CD}\uFE0F?\s*)?العنوان:\s*([^\n]*)/mu
  const zonePattern = /^(?:\u{1F3F7}\uFE0F?\s*)?النطاق:\s*([^\n]*)/mu
  const mapPattern = /^(?:\u{1F5FA}\uFE0F?\s*)?قوقل ماب:[^\n]*/mu
  const mapLink = notes.match(/https:\/\/(?:maps\.google\.com|www\.google\.com\/maps)[^\s]+/i)?.[0] || null
  const coords = mapLink?.match(/[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  const zone = notes.match(zonePattern)?.[1]?.trim()
  return {
    address: notes.match(addressPattern)?.[1]?.trim() || '',
    deliveryZone: zone ? { name: zone } : null,
    mapLink,
    deliveryLocation: coords ? { lat: Number(coords[1]), lng: Number(coords[2]) } : null,
    note: notes.replace(addressPattern, '').replace(zonePattern, '').replace(mapPattern, '')
      .replace(/\n{3,}/g, '\n\n').trim(),
  }
}
