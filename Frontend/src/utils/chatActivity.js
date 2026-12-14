const views = new Map();
export const chatKey = (type, target) => `${type}:${target}`;
export function setChatView(owner, key, reading) { views.set(owner, { key, reading }); }
export function removeChatView(owner) { views.delete(owner); }
export function isChatReading(key) { return [...views.values()].some(view => view.key === key && view.reading); }

export function mergeChatMessages(current, incoming, deleted = new Set()) {
    const messages = new Map(current.map(message => [String(message.id), message]));
    for (const message of incoming) messages.set(String(message.id), message);
    return [...messages.values()].filter(message => !deleted.has(String(message.id))).sort((a, b) => Number(b.id) - Number(a.id));
}

export function mentionAt(text, cursor) {
    const before = text.slice(0, cursor);
    const match = before.match(/(?:^|\s)@([^\s@\[\]]{0,40})$/u);
    return match ? { start: before.length - match[1].length - 1, end: cursor, query: match[1] } : null;
}

export function insertMention(text, range, user) {
    const label = String(user.username || 'Thành viên').replace(/[\]\r\n]/g, '');
    const token = `@[${label}](${user.id}) `;
    return { text: text.slice(0, range.start) + token + text.slice(range.end), cursor: range.start + token.length };
}

export function messageParts(content) {
    const parts = []; const pattern = /@\[([^\]\r\n]{1,100})\]\((\d+)\)/g;
    let start = 0; let match;
    while ((match = pattern.exec(content || ''))) {
        if (match.index > start) parts.push({ text: content.slice(start, match.index) });
        parts.push({ text: `@${match[1]}`, userId: match[2] }); start = pattern.lastIndex;
    }
    if (start < (content || '').length) parts.push({ text: content.slice(start) });
    return parts;
}
export const chatPreview = message => message?.type === 'TEXT'
    ? messageParts(message.content).map(part => part.text).join('')
    : ({ IMAGE: 'Đã gửi ảnh', FILE: 'Đã gửi tệp', VOICE: 'Đã gửi tin nhắn thoại' }[message?.type] || 'Tin nhắn mới');
