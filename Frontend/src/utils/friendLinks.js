import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

export function createFriendLink(userId) {
    return Platform.OS === 'web' ? `${window.location.origin}/?friend=${encodeURIComponent(userId)}` : Linking.createURL(`friend/${userId}`);
}

export function parseFriendLink(value) {
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (!/^(?:https?:\/\/|nagomi:\/\/|exp(?:s)?:\/\/)/i.test(text)) return null;
    const match = text.match(/[?&]friend=(\d+)(?:[&#]|$)/) || text.match(/(?:\/|^)(?:friend)\/(\d+)(?:[/?#]|$)/) || text.match(/^nagomi:\/\/friend\/(\d+)(?:[/?#]|$)/i);
    const id = match ? Number(match[1]) : NaN;
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}
