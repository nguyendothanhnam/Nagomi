import { useEffect, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import SockJS from 'sockjs-client';
import { Stomp } from 'stompjs/lib/stomp';
import UserService from '../services/UserService';
import { SOCKET_URL } from '../utils/constants';
import { notify } from '../utils/notifications';
import { chatKey, chatPreview, isChatReading } from '../utils/chatActivity';

export default function useChatInbox(userId) {
    const [items, setItems] = useState([]);
    const [error, setError] = useState('');
    const refreshRef = useRef(() => {});
    useEffect(() => {
        if (!userId) return undefined;
        let active = true; let client; let retryTimer; let refreshTimer; let connecting = false; let retries = 0; let request = 0;
        const seen = new Set();
        const refresh = async () => {
            const version = ++request;
            try {
                const rows = await UserService.getChatInbox();
                if (active && version === request) { setItems(rows); setError(''); }
            } catch (_) { if (active && version === request) setError('Chưa cập nhật được tin chưa đọc.'); }
        };
        const scheduleRefresh = () => {
            clearTimeout(refreshTimer);
            refreshTimer = setTimeout(refresh, 250);
        };
        refreshRef.current = scheduleRefresh;
        const reconnect = () => {
            if (!active || retryTimer) return;
            retryTimer = setTimeout(() => { retryTimer = null; connect(); }, Math.min(15000, 1000 * (2 ** retries++)));
        };
        const connect = async () => {
            if (!active || connecting || client?.connected) return;
            connecting = true;
            try {
                const token = await UserService.getToken();
                if (!active) return;
                const connection = Stomp.over(new SockJS(SOCKET_URL)); client = connection; connection.debug = null;
                connection.connect({}, () => {
                    if (!active || client !== connection) { connection.disconnect(); return; }
                    connecting = false; retries = 0;
                    connection.subscribe(`/topic/chat.inbox.${userId}`, packet => {
                        if (!active || client !== connection) return;
                        const event = JSON.parse(packet.body);
                        scheduleRefresh();
                        if (event.action !== 'MESSAGE' || !event.message) return;
                        const key = `${event.type}:${event.message.id}`;
                        if (seen.has(key)) return;
                        seen.add(key); if (seen.size > 500) seen.delete(seen.values().next().value);
                        const sender = event.message.senderId ?? event.message.sender?.id;
                        if (String(sender) === String(userId) || isChatReading(chatKey(event.type, event.targetId))) return;
                        const name = event.message.sender?.username || (event.type === 'CHANNEL' ? 'Thành viên' : 'Tin nhắn riêng');
                        notify(event.mentioned ? `${name} đã nhắc đến bạn` : `${name} · Tin nhắn mới`, chatPreview(event.message).slice(0, 180), {
                            duration: 6500, onPress: () => DeviceEventEmitter.emit('nagomi:open-chat', event),
                        });
                    }, { Authorization: `Bearer ${token}` });
                    refresh();
                }, () => { if (client === connection) { connecting = false; reconnect(); } });
            } catch (_) { connecting = false; reconnect(); }
        };
        refresh(); connect();
        const interval = setInterval(() => { if (AppState.currentState === 'active') refresh(); }, 30000);
        const appState = AppState.addEventListener('change', state => { if (state === 'active') { refresh(); connect(); } });
        const read = DeviceEventEmitter.addListener('nagomi:chat-read', scheduleRefresh);
        const visibility = () => { if (globalThis.document?.visibilityState === 'visible') { refresh(); connect(); } };
        globalThis.document?.addEventListener?.('visibilitychange', visibility);
        return () => {
            active = false; clearTimeout(retryTimer); clearTimeout(refreshTimer); clearInterval(interval);
            read.remove(); appState.remove(); globalThis.document?.removeEventListener?.('visibilitychange', visibility);
            if (client?.connected) client.disconnect(); else client?.ws?.close();
            refreshRef.current = () => {};
        };
    }, [userId]);
    const byKey = Object.fromEntries(items.map(item => [chatKey(item.type, item.targetId), item]));
    return {
        items, error, refresh: () => refreshRef.current(),
        get: (type, target) => byKey[chatKey(type, target)] || { unread: 0, mentions: 0 },
        dmTotal: items.filter(item => item.type === 'PRIVATE').reduce((sum, item) => sum + item.unread, 0),
        serverTotal: id => items.filter(item => item.type === 'CHANNEL' && String(item.serverId) === String(id)).reduce((sum, item) => sum + item.unread, 0),
    };
}
