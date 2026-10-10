import { Children, cloneElement, isValidElement } from 'react'

// Keep each value tied to its column heading when rows become touch-friendly cards.
export function ResponsiveTable({ children, className = '', emptyText = 'لا توجد بيانات لعرضها', ...props }) {
  const sections = Children.toArray(children)
  const head = sections.find((section) => section.type === 'thead')
  const headingRow = head && Children.toArray(head.props.children)[0]
  const headings = headingRow ? Children.toArray(headingRow.props.children).map((cell) => cell.props.children) : []
  return (
    <table {...props} role="table" className={`responsive-table ${className}`}>
      {sections.map((section) => {
        if (!isValidElement(section)) return section
        if (section.type === 'tbody' && Children.toArray(section.props.children).length === 0 && emptyText) {
          return cloneElement(section, { role: 'rowgroup' }, <tr role="row"><td role="cell" className="table-empty-cell" colSpan={headings.length}><div className="empty">{emptyText}</div></td></tr>)
        }
        return cloneElement(section, { role: 'rowgroup' }, Children.map(section.props.children, (row) => {
          if (!isValidElement(row)) return row
          return cloneElement(row, { role: 'row' }, Children.map(row.props.children, (cell, index) => {
            if (!isValidElement(cell)) return cell
            const heading = headings[index] || ''
            const full = /إجراء|إشعار|تعديل سريع|تحديث الحالة/.test(heading) || cell.props.className?.includes('actions')
            const labelControls = (child) => {
              if (!isValidElement(child)) return child
              if (['input', 'select'].includes(child.type)) return cloneElement(child, { 'aria-label': child.props['aria-label'] || heading })
              return child.props.children ? cloneElement(child, {}, Children.map(child.props.children, labelControls)) : child
            }
            return cloneElement(cell, {
              role: section.type === 'thead' ? 'columnheader' : 'cell',
              ...(section.type === 'thead' ? { scope: 'col' } : { 'data-label': heading }),
              className: `${cell.props.className || ''} ${full ? 'cell-actions' : ''}`.trim(),
            }, section.type === 'thead' ? cell.props.children : Children.map(cell.props.children, labelControls))
          }))
        }))
      })}
    </table>
  )
}
