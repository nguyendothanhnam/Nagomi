import { DeviceEventEmitter } from 'react-native';

export const NOTICE_EVENT = 'nagomi:notice';
let sequence = 0;
const pending = [];
let mountedHosts = 0;

export function notify(title, message, options = {}) {
    const text = `${title} ${message}`;
    const type = options.type || (/lỗi|thất bại|không thể|không tìm|mất kết nối/i.test(text) ? 'error' : /thành công|đã /i.test(text) ? 'success' : 'info');
    const notice = { id: ++sequence, title: String(title || 'Thông báo'), message: String(message ?? ''), type, duration: options.duration || (type === 'error' ? 6500 : 4500), onPress: options.onPress };
    if (mountedHosts) DeviceEventEmitter.emit(NOTICE_EVENT, notice);
    else { pending.push(notice); if (pending.length > 5) pending.shift(); }
    return notice.id;
}
export function attachNoticeHost() { mountedHosts++; return pending.splice(0); }
export function detachNoticeHost() { mountedHosts = Math.max(0, mountedHosts - 1); }
