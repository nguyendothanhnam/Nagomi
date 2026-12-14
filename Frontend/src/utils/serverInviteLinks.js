import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

export function parseServerInvite(value) {
    if (typeof value !== 'string') return null;
    const text = value.trim();
    const direct = text.match(/^Nagomi-([a-f0-9]{8})$/i);
    if (direct) return `Nagomi-${direct[1].toUpperCase()}`;
    if (!/^(https?:\/\/|nagomi:\/\/|exps?:\/\/)/i.test(text)) return null;
    const match = text.match(/[?&]invite=([^&#]+)/i) || text.match(/\/invite\/([^/?#]+)/i);
    if (!match) return null;
    try { return parseServerInvite(decodeURIComponent(match[1]).match(/^Nagomi-[a-f0-9]{8}$/i)?.[0] || ''); }
    catch { return null; }
}

export function createServerInviteLink(value) {
    const code = parseServerInvite(value);
    if (!code) {
        // Giữ tương thích nếu máy chủ cũ đã trả về URL hoàn chỉnh.
        if (typeof value === 'string' && /^https?:\/\//i.test(value)) return value;
        throw new Error('Mã mời máy chủ không hợp lệ.');
    }
    return Platform.OS === 'web' ? `${window.location.origin}/?invite=${encodeURIComponent(code)}` : Linking.createURL(`invite/${code}`);
}
