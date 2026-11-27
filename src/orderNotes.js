export function formatOrderNotes(order) {
  const cleanNote = order.note
    ? order.note.replace(/^(?:\u{1F4CD}\uFE0F?\s*|\u{1F3F7}\uFE0F?\s*|\u{1F5FA}\uFE0F?\s*)?(?:العنوان|النطاق|قوقل ماب):/gmu, 'ملاحظة:')
    : null

  return [
    cleanNote,
    order.address ? `العنوان: ${order.address}` : null,
    order.deliveryZone?.name ? `النطاق: ${order.deliveryZone.name}` : null,
    order.mapLink ? `قوقل ماب: ${order.mapLink}` : null,
  ].filter(Boolean).join('\n')
}

export function parseOrderNotes(notes = '') {
  // Read both the original marked records and the current plain text format.
  const addressPattern = /^(?:\u{1F4CD}\uFE0F?\s*)?العنوان:\s*([^\n]*)/mu
  const zonePattern = /^(?:\u{1F3F7}\uFE0F?\s*)?النطاق:\s*([^\n]*)/mu
  const mapLinePattern = /^(?:\u{1F5FA}\uFE0F?\s*)?قوقل ماب:\s*([^\n]*)/mu

  const mapLineMatch = notes.match(mapLinePattern)?.[1]?.trim()
  const mapLinkCandidate = mapLineMatch || notes.match(/https:\/\/(?:maps\.google\.com|www\.google\.com\/maps)(?:[/?#][^\s]*)?/i)?.[0] || null
  // Enforce strict Google Maps domain boundary (must be followed by / or ? or # or end of string)
  const mapLink = (mapLinkCandidate && /^https:\/\/(?:maps\.google\.com|www\.google\.com\/maps)(?:[/?#][^\s]*)?$/i.test(mapLinkCandidate))
    ? mapLinkCandidate
    : null

  const coords = mapLink?.match(/[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  const zone = notes.match(zonePattern)?.[1]?.trim()
  return {
    address: notes.match(addressPattern)?.[1]?.trim() || '',
    deliveryZone: zone ? { name: zone } : null,
    mapLink,
    deliveryLocation: coords ? { lat: Number(coords[1]), lng: Number(coords[2]) } : null,
    note: notes.replace(addressPattern, '').replace(zonePattern, '').replace(mapLinePattern, '')
      .replace(/\n{3,}/g, '\n\n').trim(),
  }
}
