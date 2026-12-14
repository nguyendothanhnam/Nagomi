import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import SockJS from 'sockjs-client';
import { Stomp } from 'stompjs/lib/stomp';
import UserService from '../services/UserService';
import { SOCKET_URL } from '../utils/constants';
import { chatKey, mergeChatMessages, removeChatView, setChatView } from '../utils/chatActivity';

export default function useConversationMessages({ myId, type, target, focused, onDelete }) {
    const [messages, setMessages] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [error, setError] = useState('');
    const [historical, setHistorical] = useState(false);
    const [hasNew, setHasNew] = useState(false);
    const [connected, setConnected] = useState(false);
    const state = useRef({ mounted: false, version: 0, cursor: null, olderBusy: false, latest: true, atBottom: true,
        focused: false, visibleId: 0, acknowledged: 0, readCandidate: 0, deleted: new Set(), live: new Map(), owner: Symbol('chat-view') });
    const deleteCallback = useRef(onDelete);
    useEffect(() => { deleteCallback.current = onDelete; }, [onDelete]);
    const failure = error => typeof error?.response?.data === 'string' ? error.response.data
        : error?.response?.status === 403 ? 'Bạn không có quyền truy cập cuộc trò chuyện này.'
        : error?.response?.status === 401 ? 'Phiên đăng nhập đã hết hạn.' : 'Không tải được tin nhắn. Hãy thử lại.';
    const isReading = () => state.current.focused && state.current.latest && state.current.atBottom
        && AppState.currentState !== 'background' && AppState.currentState !== 'inactive'
        && (!globalThis.document || (globalThis.document.visibilityState === 'visible' && globalThis.document.hasFocus()));
    const publishView = () => setChatView(state.current.owner, chatKey(type, target), isReading());
    const scheduleRead = () => {
        publishView(); const current = state.current;
        if (!current.mounted || !isReading() || current.visibleId <= current.acknowledged) return;
        current.readCandidate = Math.max(current.readCandidate, current.visibleId);
        if (current.readTimer) return;
        current.readTimer = setTimeout(async () => {
            current.readTimer = null;
            if (!current.mounted || !isReading()) return;
            const id = current.readCandidate;
            try {
                await UserService.markChatRead(type, target, id);
                if (!current.mounted) return;
                current.acknowledged = Math.max(current.acknowledged, id);
                DeviceEventEmitter.emit('nagomi:chat-read', { type, target });
                if (current.visibleId > id) scheduleRead();
            } catch (_) { /* Keep the unread marker until the next visible/focus/poll event retries. */ }
        }, 400);
    };
    const applyEvent = event => {
        const current = state.current;
        if (!current.mounted) return;
        if (event.action === 'DELETE' || event.action === 'UPDATE') DeviceEventEmitter.emit('nagomi:message-updated', { type, target });
        if (event.action === 'DELETE') {
            current.deleted.add(String(event.id)); current.live.delete(String(event.id));
            setMessages(rows => rows.filter(message => String(message.id) !== String(event.id)));
            deleteCallback.current?.(event.id);
        } else if (event.action === 'UPDATE' && event.message) {
            current.live.set(String(event.message.id), event.message);
            setMessages(rows => rows.map(message => String(message.id) === String(event.message.id) ? event.message : message));
        } else if (event.id != null) {
            current.live.set(String(event.id), event);
            if (current.latest) setMessages(rows => mergeChatMessages(rows, [event], current.deleted));
            if (!isReading()) setHasNew(true);
        }
    };
    const latest = async () => {
        const current = state.current; const version = ++current.version;
        current.live.clear(); current.latest = true; current.atBottom = true;
        current.olderBusy = false; setLoadingOlder(false); setLoading(true); setError(''); setHistorical(false); setHasNew(false); publishView();
        try {
            const page = await UserService.getMessagePage(type, target);
            if (!current.mounted || current.version !== version) return;
            current.cursor = page.nextBefore; setHasMore(page.hasMore);
            setMessages(mergeChatMessages(page.items, [...current.live.values()], current.deleted));
            current.loaded = true; scheduleRead();
        } catch (error) { if (current.mounted && current.version === version) setError(failure(error)); }
        finally { if (current.mounted && current.version === version) setLoading(false); }
    };
    const older = async () => {
        const current = state.current;
        if (current.olderBusy || !current.cursor || !current.mounted) return;
        const version = current.version; const cursor = current.cursor;
        current.olderBusy = true; setLoadingOlder(true); setError('');
        try {
            const page = await UserService.getMessagePage(type, target, { before: cursor });
            if (!current.mounted || current.version !== version) return;
            current.cursor = page.nextBefore; setHasMore(page.hasMore);
            setMessages(rows => mergeChatMessages(page.items, rows, current.deleted));
        } catch (error) { if (current.mounted && current.version === version) setError(failure(error)); }
        finally { if (current.mounted && current.version === version) { current.olderBusy = false; setLoadingOlder(false); } }
    };
    const jump = async id => {
        const current = state.current; const version = ++current.version;
        current.latest = false; current.visibleId = 0; current.olderBusy = false; current.live.clear();
        setLoadingOlder(false); setLoading(true); setHistorical(true); setError(''); publishView();
        try {
            const page = await UserService.getMessageContext(type, target, id);
            if (!current.mounted || current.version !== version) return;
            current.cursor = page.nextBefore; setHasMore(page.hasMore);
            const items = mergeChatMessages(page.items, [...current.live.values()].filter(message => page.items.some(item => item.id === message.id)), current.deleted);
            setMessages(items); return items.findIndex(message => String(message.id) === String(id));
        } catch (error) { if (current.mounted && current.version === version) setError(failure(error)); return -1; }
        finally { if (current.mounted && current.version === version) setLoading(false); }
    };

    const onFocus = useEffectEvent(() => { state.current.focused = focused; scheduleRead(); });
    useEffect(() => { onFocus(); }, [focused]);
    const reconnectLatest = useEffectEvent(() => {
        if (state.current.loaded && (!state.current.latest || !state.current.atBottom)) { setHasNew(true); return; }
        return latest();
    });
    const incoming = useEffectEvent(event => applyEvent(event));
    const environmentChanged = useEffectEvent(() => scheduleRead());
    useEffect(() => { state.current.readCallback = scheduleRead; });
    const onViewableItemsChanged = useCallback(({ viewableItems }) => {
        state.current.visibleId = Math.max(0, ...viewableItems.filter(item => item.isViewable).map(item => Number(item.item.id) || 0));
        state.current.readCallback?.();
    }, []);
    useEffect(() => {
        const current = state.current; current.mounted = true;
        let client; let timer; let retry = 0; let active = true;
        const reconnect = () => {
            if (!active || timer) return;
            timer = setTimeout(() => { timer = null; connect(); }, Math.min(15000, 1000 * 2 ** retry++));
        };
        const connect = async () => {
            try {
                const token = await UserService.getToken(); if (!active) return;
                const connection = Stomp.over(new SockJS(SOCKET_URL)); client = connection; client.debug = null;
                connection.connect({}, () => {
                    if (!active || client !== connection) { connection.disconnect(); return; }
                    retry = 0; setConnected(true);
                    connection.subscribe(type === 'CHANNEL' ? `/topic/channel/${target}` : `/topic/private/${myId}`, packet => {
                        if (!active || client !== connection) return;
                        const event = JSON.parse(packet.body); const message = event.message || event;
                        if (type === 'PRIVATE' && event.action !== 'DELETE'
                            && !((String(message.senderId) === String(myId) && String(message.receiverId) === String(target))
                                || (String(message.senderId) === String(target) && String(message.receiverId) === String(myId)))) return;
                        incoming(event);
                    }, { Authorization: `Bearer ${token}` });
                    reconnectLatest();
                }, () => { if (active && client === connection) { setConnected(false); reconnect(); } });
            } catch (_) { reconnect(); }
        };
        const startup = setTimeout(() => { reconnectLatest(); connect(); }, 0);
        const app = AppState.addEventListener('change', environmentChanged);
        const readRetry = setInterval(environmentChanged, 15000);
        globalThis.document?.addEventListener?.('visibilitychange', environmentChanged);
        globalThis.window?.addEventListener?.('focus', environmentChanged);
        globalThis.window?.addEventListener?.('blur', environmentChanged);
        return () => {
            active = false; current.mounted = false; clearTimeout(startup); clearTimeout(timer); clearTimeout(current.readTimer); clearInterval(readRetry);
            app.remove(); removeChatView(current.owner);
            globalThis.document?.removeEventListener?.('visibilitychange', environmentChanged);
            globalThis.window?.removeEventListener?.('focus', environmentChanged); globalThis.window?.removeEventListener?.('blur', environmentChanged);
            if (client?.connected) client.disconnect(); else client?.ws?.close();
        };
    }, [myId, type, target]);
    return {
        messages, setMessages, loading, loadingOlder, hasMore, error, historical, hasNew, connected,
        latest, older, jump, applyEvent,
        onScroll: event => { state.current.atBottom = event.nativeEvent.contentOffset.y < 60; if (state.current.atBottom) setHasNew(false); scheduleRead(); },
        onViewableItemsChanged,
    };
}
