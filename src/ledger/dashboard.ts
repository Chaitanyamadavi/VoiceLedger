export const cardLabels = {
  total: 'Total held',
  personal: 'Your money',
  others: 'Other people’s money',
  people: 'By person',
};
export type Card = keyof typeof cardLabels;
export type Layout = { order: Card[]; hidden: Card[] };
export type LayoutChange = { card: Card; action: 'show' | 'hide' | 'first' | 'last' | 'up' | 'down' };

export function defaultLayout(): Layout {
  return { order: ['total', 'personal', 'others', 'people'], hidden: [] };
}

export function changeLayout(layout: Layout, { card, action }: LayoutChange): Layout {
  const order = [...layout.order];
  const hidden = layout.hidden.filter((c) => c !== card);
  if (action === 'hide' && card !== 'personal') hidden.push(card);
  if (action !== 'hide' && action !== 'show') {
    const index = order.indexOf(card);
    order.splice(index, 1);
    const to =
      action === 'first'
        ? 0
        : action === 'last'
          ? order.length
          : Math.max(0, index + (action === 'up' ? -1 : 1));
    order.splice(to, 0, card);
  }
  return { order, hidden };
}
