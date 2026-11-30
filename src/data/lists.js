/**
 * Every Christmas list on the site, and the figures computed from each.
 *
 * Each list is its own page at /christmas/<slug>, with its own totals and its
 * own shopping-mode code, so two people's lists never mix.
 */
import { joshua } from './wishlist'
import { olivia } from './olivia'

export const christmas = {
  year: 2026,
  // Local midnight on the 25th. Held as parts, not a string, so the countdown
  // lands on Christmas in the reader's timezone rather than UTC.
  day: { y: 2026, m: 12, d: 25 },
}

const sum = (items, key) => items.reduce((total, i) => total + i[key], 0)

/** Totals for one list, overall and per hold. */
function summarize(list) {
  const allItems = list.groups.flatMap((g) => g.items)
  const priced = allItems.filter((i) => i.low != null)

  const groupTotals = Object.fromEntries(
    list.groups.map((g) => {
      const p = g.items.filter((i) => i.low != null)
      return [
        g.id,
        {
          count: g.items.length,
          priced: p.length,
          low: sum(p, 'low'),
          high: sum(p, 'high'),
          // The midpoint is what the payload bar is drawn from: a range should
          // weigh its middle, not whichever end flatters the chart.
          mid: (sum(p, 'low') + sum(p, 'high')) / 2,
        },
      ]
    }),
  )

  return {
    ...list,
    allItems,
    byId: Object.fromEntries(allItems.map((i) => [i.id, i])),
    // Reverse of `needs`: who is waiting on this item.
    neededBy: allItems.reduce((map, item) => {
      for (const id of item.needs ?? []) (map[id] ??= []).push(item.id)
      return map
    }, {}),
    groupTotals,
    totals: {
      items: allItems.length,
      priced: priced.length,
      open: allItems.length - priced.length,
      low: sum(priced, 'low'),
      high: sum(priced, 'high'),
    },
  }
}

export const lists = [joshua, olivia].map(summarize)

export const listBySlug = Object.fromEntries(lists.map((l) => [l.slug, l]))
