export const SELF = { id: 'demo-me', name: 'Alex Nguyễn', username: 'alex.nguyen', status: 'online', color: '#5865f2', initials: 'AN' };
export const PEOPLE = [
    { id: 'linh', name: 'Linh Nguyễn', username: 'linh.nguyen', initials: 'LN', color: '#ba8878', status: 'online', customStatus: 'Một chút nhạc, một chút chill ☕', about: 'Product designer. Yêu những điều nhỏ bé, cà phê ngon và những cuộc trò chuyện không hồi kết. ✨', joined: '2022-06-15', banner: 'peach', response: 'Mình đây! Ý tưởng hay đó, kể mình nghe thêm đi ✨' },
    { id: 'minh', name: 'Minh Anh', username: 'minhanh.exe', initials: 'MA', color: '#7d91ae', status: 'idle', customStatus: 'Đang nghe Lofi Girl', about: 'Code một chút, nghe nhạc một chút. Đang học cách làm những thứ thú vị hơn mỗi ngày.', joined: '2021-10-21', banner: 'blue', response: 'Oke luôn! Đợi mình pha cốc cà phê rồi mình xem nhé ☕' },
    { id: 'nam', name: 'Hoàng Nam', username: 'nam.draws', initials: 'HN', color: '#8d7bb2', status: 'dnd', customStatus: 'Đang trong thế giới riêng 🎮', about: 'Illustrator & casual gamer. Thường online sau 8 giờ tối. Gửi mình những thứ bạn thấy hay nhé!', joined: '2023-02-08', banner: 'purple', response: 'Đã nhận tín hiệu 🫡 Tối nay mình trao đổi thêm nhé!' },
    { id: 'tran', name: 'Bảo Trân', username: 'baotran', initials: 'BT', color: '#799d89', status: 'offline', customStatus: 'Hẹn gặp lại vào ngày mai 🌿', about: 'Đi chậm lại một chút. Chụp ảnh, đọc sách và ghi lại những ngày bình thường.', joined: '2022-11-04', banner: 'green', response: 'Cảm ơn bạn đã nhắn! Mình sẽ xem ngay khi quay lại 🌿' },
];
export const DEMO_SERVERS = [
    { id: 'studio', name: 'Design Studio', icon: 'sparkles', color: '#9f86ef' },
    { id: 'play', name: 'After Hours', icon: 'gamepad', color: '#e9aa77' },
    { id: 'code', name: 'Dev Corner', icon: 'code', color: '#7bbba9' },
];
export const SCENE = `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 440"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#c2b8cf"/><stop offset="1" stop-color="#ecd5c5"/></linearGradient><linearGradient id="lake" x2="0" y2="1"><stop stop-color="#8e9ca7"/><stop offset="1" stop-color="#596e82"/></linearGradient></defs><path fill="url(#sky)" d="M0 0h760v440H0z"/><circle cx="539" cy="112" r="45" fill="#f6e8d1"/><path fill="#a5a6b6" d="m0 258 134-148 127 132L425 70l213 178 122-94v286H0z"/><path fill="#838f9e" d="m0 290 183-128 156 130 149-104 136 89 136-57v220H0z"/><path fill="url(#lake)" d="M0 294q200-17 390 3t370-6v149H0z"/><path stroke="#d9c8ba" stroke-width="2" opacity=".4" d="M250 325h290M355 339h240M280 355h195M402 374h140"/><path fill="#344c53" d="M0 326q93-32 181 52l87 62H0zm760 14q-80-20-176 100h176z"/><g fill="#30474c"><path d="m75 162-33 103h21l-28 46h83l-29-46h20zM135 236l-22 63h13l-20 37h61l-21-37h14zM698 220l-30 80h18l-26 46h79l-27-46h18z"/></g><text x="28" y="407" fill="#f6eee9" font-family="sans-serif" font-size="13" letter-spacing="3">SLOW MOMENTS · BIG IDEAS</text></svg>')}`;

const dayAt = (offset, hour, minute) => { const date = new Date(); date.setDate(date.getDate() + offset); date.setHours(hour, minute, 0, 0); return date.toISOString(); };
export function demoMessages() {
    return Object.fromEntries(PEOPLE.map((person, index) => [person.id, index === 0 ? [
        { id: 'l1', senderId: 'linh', content: 'Hello Alex! Cuối tuần của bạn thế nào? 👋', timestamp: dayAt(-1, 20, 14), type: 'TEXT' },
        { id: 'l2', senderId: SELF.id, content: 'Khá chill! Mình vừa tìm được một playlist mới, nghe mãi không chán.', timestamp: dayAt(-1, 20, 16), type: 'TEXT' },
        { id: 'l3', senderId: 'linh', content: 'Sáng nay mình vừa hoàn thành moodboard cho dự án mới ✨', timestamp: dayAt(0, 9, 41), type: 'TEXT' },
        { id: 'l4', senderId: 'linh', content: 'Muốn mọi thứ nhẹ nhàng hơn một chút. Bạn thấy vibe này thế nào?', timestamp: dayAt(0, 9, 41), type: 'TEXT' },
        { id: 'l5', senderId: 'linh', content: SCENE, timestamp: dayAt(0, 9, 42), type: 'IMAGE', reactions: { '❤️': [SELF.id, 'linh'], '✨': ['linh'] } },
        { id: 'l6', senderId: SELF.id, content: 'Màu đẹp quá! Nhìn như một buổi chiều ở Đà Lạt vậy 🌲', timestamp: dayAt(0, 9, 44), type: 'TEXT' },
        { id: 'l7', senderId: SELF.id, content: 'Mình thích cách bạn phối màu tím với những tông ấm.', timestamp: dayAt(0, 9, 44), type: 'TEXT' },
        { id: 'l8', senderId: 'linh', content: 'Đúng ý mình luôn! Cảm ơn bạn nha 💜', timestamp: dayAt(0, 9, 45), type: 'TEXT', reactions: { '👍': [SELF.id] } },
    ] : [
        { id: `${person.id}1`, senderId: person.id, content: ['','Bạn có thời gian xem giúp mình bản thiết kế mới không?', 'Tối nay làm vài ván không mọi người? 🎮', 'Gửi bạn một chút bình yên cho hôm nay 🌿'][index], timestamp: dayAt(0, 10 + index, 12), type: 'TEXT' },
        { id: `${person.id}2`, senderId: SELF.id, content: 'Có chứ! Mình đang rảnh đây 😊', timestamp: dayAt(0, 10 + index, 14), type: 'TEXT' },
    ]]));
}

export function reactionsOf(raw) {
    try { const result = typeof raw === 'string' ? JSON.parse(raw) : raw; return result && typeof result === 'object' && !Array.isArray(result) ? result : {}; }
    catch { return {}; }
}
export function toggleReaction(message, emoji, userId) {
    const reactions = { ...reactionsOf(message.reactions) };
    const users = Array.isArray(reactions[emoji]) ? reactions[emoji] : [];
    const next = users.some(id => String(id) === String(userId)) ? users.filter(id => String(id) !== String(userId)) : [...users, userId];
    if (next.length) reactions[emoji] = next; else delete reactions[emoji];
    return { ...message, reactions };
}
export function applyMessageEvent(messages, event) {
    if (event.action === 'DELETE') return messages.filter(message => String(message.id) !== String(event.id));
    const incoming = event.message || event;
    if (!incoming.id) return messages;
    const next = messages.filter(message => String(message.id) !== String(incoming.id));
    return [...next, incoming].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp) || Number(a.id) - Number(b.id));
}
export const senderOf = message => message.senderId ?? message.sender?.id;
export function sameGroup(message, previous) {
    if (!previous || message.replyToId || message.pinned || previous.pinned) return false;
    const difference = new Date(message.timestamp) - new Date(previous.timestamp);
    return String(senderOf(message)) === String(senderOf(previous)) && difference >= 0 && difference < 5 * 60 * 1000 && new Date(message.timestamp).toDateString() === new Date(previous.timestamp).toDateString();
}
export function dateLabel(timestamp) {
    const date = new Date(timestamp);
    const today = new Date();
    if (date.toDateString() === today.toDateString()) return 'Hôm nay';
    today.setDate(today.getDate() - 1);
    return date.toDateString() === today.toDateString() ? 'Hôm qua' : date.toLocaleDateString('vi-VN');
}
export const timeLabel = timestamp => new Date(timestamp).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
