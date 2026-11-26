// IDs may arrive as numbers or strings; keep the latest record in first-seen order.
export const uniqueById = items => [...new Map((Array.isArray(items) ? items : [])
    .filter(item => item?.id != null)
    .map(item => [String(item.id), item])).values()];
