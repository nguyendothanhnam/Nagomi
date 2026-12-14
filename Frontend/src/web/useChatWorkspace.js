import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import SockJS from 'sockjs-client';
import { Stomp } from 'stompjs/lib/stomp';
import UserService from '../services/UserService';
import { BASE_URL, SOCKET_URL } from '../utils/constants';
import { SELF, PEOPLE, DEMO_SERVERS, demoMessages, applyMessageEvent, toggleReaction, senderOf } from './chatModel';

const personFromUser = user => ({ ...user, id: String(user.id), name: user.displayName || user.username, username: user.username, status: String(user.status || 'offline').toLowerCase(), color: '#7d91ae', initials: (user.username || '?').slice(0, 2).toUpperCase(), banner: 'blue', about: user.bio || user.aboutMe || '', joined: user.createdAt });
const routeConversation = params => params?.type === 'CHANNEL'
    ? { id: `channel:${params.channelId}`, channelId: params.channelId, name: params.channelName || params.friendUsername?.replace(/^#\s*/, '') || 'Trò chuyện', isChannel: true, color: '#5865f2', initials: '#', status: 'online' }
    : params?.friendId != null ? personFromUser({ id: params.friendId, username: params.friendUsername || 'Bạn bè', avatarUrl: params.friendAvatarUrl }) : null;

export default function useChatWorkspace({ demo, params, navigation }) {
    const initial = routeConversation(params);
    const [me, setMe] = useState(demo ? SELF : { id: params?.myId, name: 'Bạn', username: '', initials: 'B', status: 'online', color: '#5865f2' });
    const [people, setPeople] = useState(demo ? PEOPLE : initial ? [initial] : []);
    const [servers, setServers] = useState(demo ? DEMO_SERVERS : []);
    const [channels, setChannels] = useState([]);
    const [selected, setSelected] = useState(demo ? PEOPLE[0].id : initial?.id);
    const [histories, setHistories] = useState(demo ? demoMessages : {});
    const [typing, setTyping] = useState({});
    const [connected, setConnected] = useState(demo);
    const [loading, setLoading] = useState(!demo);
    const [error, setError] = useState('');
    const timers = useRef(new Set());
    const client = useRef(null);
    const active = [...people, ...channels].find(person => person.id === selected) || initial;
    const messages = histories[selected] || [];

    useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

    useEffect(() => {
        if (demo) return;
        let alive = true;
        (async () => {
            try {
                const entries = Object.fromEntries(await AsyncStorage.multiGet(['userId', 'username', 'avatarUrl', 'userToken']));
                const id = params?.myId || entries.userId;
                if (!id) throw new Error('Vui lòng đăng nhập để bắt đầu trò chuyện.');
                const [friends, serverResult] = await Promise.all([
                    UserService.getFriends(id),
                    axios.get(`${BASE_URL}/servers/my/${id}`, { headers: { Authorization: `Bearer ${entries.userToken}` } }),
                ]);
                if (!alive) return;
                setMe(personFromUser({ id, username: entries.username || 'Bạn', avatarUrl: entries.avatarUrl, status: 'online' }));
                setPeople(previous => [...previous.filter(person => person.isChannel || !friends.some(friend => String(friend.id) === person.id)), ...friends.map(personFromUser)]);
                setServers(serverResult.data || []);
                setSelected(previous => previous || String(friends[0]?.id || ''));
            } catch (cause) { if (alive) { setError(cause.message || 'Không thể tải dữ liệu.'); setLoading(false); } }
        })();
        return () => { alive = false; };
    }, [demo, params?.myId]);

    useEffect(() => {
        if (demo || !me.id || !active?.id) return;
        let alive = true;
        let subscription;
        let owned = false;
        const conversationId = active.id;
        const channelId = active.channelId;
        const isChannel = active.isChannel;
        const load = isChannel ? UserService.getChannelHistory(channelId) : UserService.getChatHistory(me.id, conversationId);
        load.then(history => {
            if (alive) {
                setHistories(previous => ({ ...previous, [conversationId]: [...history, ...(previous[conversationId] || [])].reduce(applyMessageEvent, []) }));
                setLoading(false);
            }
        }).catch(() => { if (alive) { setLoading(false); setError('Không thể tải lịch sử trò chuyện.'); } });
        const receive = frame => {
            try {
                const event = JSON.parse(frame.body);
                const message = event.message || event;
                if (!isChannel && event.action !== 'DELETE' && String(senderOf(message)) !== conversationId && String(message.receiverId ?? message.receiver?.id) !== conversationId) return;
                if (alive) setHistories(previous => ({ ...previous, [conversationId]: applyMessageEvent(previous[conversationId] || [], event) }));
            } catch { if (alive) setError('Không thể đọc tin nhắn nhận được.'); }
        };
        const subscribe = async connection => {
            const token = await UserService.getToken();
            if (!alive) return;
            client.current = connection;
            setConnected(true);
            subscription = connection.subscribe(isChannel ? `/topic/channel/${channelId}` : `/topic/private/${me.id}`, receive, { Authorization: `Bearer ${token}` });
        };
        const existing = global.stompClient;
        if (existing?.connected) subscribe(existing);
        else {
            owned = true;
            const connection = Stomp.over(new SockJS(SOCKET_URL));
            client.current = connection;
            connection.debug = null;
            connection.connect({}, () => subscribe(connection), () => {
                if (alive) { setConnected(false); setError('Mất kết nối chat. Hãy mở lại cuộc trò chuyện để kết nối lại.'); }
            });
        }
        return () => { alive = false; subscription?.unsubscribe(); if (owned) client.current?.disconnect(); client.current = null; };
    }, [demo, me.id, active?.id, active?.channelId, active?.isChannel]);

    const update = (id, fn) => setHistories(previous => ({ ...previous, [id]: fn(previous[id] || []) }));
    const send = async (content, type = 'TEXT', replyToId = null) => {
        if (!active || !content || (type === 'TEXT' && !content.trim())) return false;
        if (!demo) {
            if (!client.current?.connected) { setConnected(false); setError('Chat chưa kết nối. Nội dung của bạn vẫn được giữ lại.'); return false; }
            const payload = active.isChannel
                ? { content, type, replyToId, sender: { id: me.id }, channel: { id: active.channelId } }
                : { content, type, replyToId, senderId: me.id, receiverId: active.id };
            const message = await UserService.sendChatMessage(active.isChannel ? 'CHANNEL' : 'PRIVATE', active.isChannel ? active.channelId : active.id, payload);
            update(active.id, previous => applyMessageEvent(previous, message));
            return true;
        }
        const id = active.id;
        update(id, previous => [...previous, { id: crypto.randomUUID(), senderId: me.id, content: type === 'TEXT' ? content.trim() : content, type, replyToId, timestamp: new Date().toISOString() }]);
        const timer = setTimeout(() => {
            update(id, previous => [...previous, { id: crypto.randomUUID(), senderId: active.isChannel ? PEOPLE[0].id : active.id, content: active.response || 'Mình thấy rồi! Cùng trao đổi thêm ở đây nhé ✨', type: 'TEXT', timestamp: new Date().toISOString() }]);
            setTyping(previous => ({ ...previous, [id]: Math.max(0, Number(previous[id]) - 1) }));
            timers.current.delete(timer);
        }, 1400 + Math.random() * 1000);
        // Count outstanding replies so rapid sends keep the typing indicator visible.
        setTyping(previous => ({ ...previous, [id]: (Number(previous[id]) || 0) + 1 }));
        timers.current.add(timer);
        return true;
    };
    const action = async (kind, message, value) => {
        try {
            if (demo) {
                update(active.id, previous => kind === 'delete' ? previous.filter(item => item.id !== message.id) : previous.map(item => item.id !== message.id ? item : kind === 'reaction' ? toggleReaction(item, value, me.id) : kind === 'edit' ? { ...item, content: value, edited: true } : { ...item, pinned: !item.pinned }));
                return true;
            }
            const result = kind === 'reaction' ? await UserService.toggleMessageReaction(message.id, value, active.isChannel)
                : kind === 'pin' ? await UserService.toggleMessagePin(message.id, active.isChannel)
                    : kind === 'edit' ? await UserService.editMessage(message.id, value, active.isChannel)
                        : await UserService.deleteMessage(message.id, active.isChannel);
            update(active.id, previous => kind === 'delete' ? previous.filter(item => item.id !== message.id) : result?.id ? applyMessageEvent(previous, result) : previous);
            return true;
        } catch { setError('Không thể cập nhật tin nhắn. Vui lòng thử lại.'); return false; }
    };
    const loadChannels = async server => {
        if (demo) {
            const next = ['chung', 'ý-tưởng', 'chia-sẻ'].map((name, index) => ({ id: `${server.id}:${index}`, name, isChannel: true, serverId: server.id, status: 'online', initials: '#', color: server.color, about: `Không gian dành cho cộng đồng ${server.name}.`, banner: 'purple' }));
            setChannels(next); setSelected(next[0].id); return;
        }
        try {
            const token = await UserService.getToken();
            const response = await axios.get(`${BASE_URL}/channels/server/${server.id}`, { headers: { Authorization: `Bearer ${token}` } });
            const next = response.data.filter(channel => channel.type === 'TEXT').map(channel => ({ ...channel, id: `channel:${channel.id}`, channelId: channel.id, isChannel: true, serverId: server.id, status: 'online', initials: '#', color: '#5865f2' }));
            setChannels(next); if (next.length) setSelected(next[0].id);
        } catch { setError('Không thể tải danh sách kênh.'); }
    };
    const startCall = async mode => {
        if (demo) return true;
        if (mode === 'voice') { setError('Để gọi thoại, hãy vào kênh thoại từ danh sách máy chủ. Bạn có thể gọi video trực tiếp tại đây.'); return false; }
        const connection = global.stompClient?.connected ? global.stompClient : client.current;
        if (!connection?.connected || global.activeVideoCall || global.inVoiceChannel) { setError('Không thể bắt đầu cuộc gọi. Kiểm tra kết nối hoặc kết thúc cuộc gọi hiện tại.'); return false; }
        global.activeVideoCall = { friendId: active.id, status: 'calling' };
        connection.send('/app/call.signal', {}, JSON.stringify({ type: 'CALL_REQUEST', fromUserId: me.id, toUserId: active.id, fromUsername: me.username, fromAvatarUrl: me.avatarUrl }));
        navigation?.navigate('VideoCall', { myId: me.id, myUsername: me.username, friendId: active.id, friendUsername: active.name, friendAvatarUrl: active.avatarUrl, isCaller: true });
        return false;
    };
    return { me, people, servers, channels, active, selected, select: setSelected, messages, typing: Boolean(typing[selected]), send, action, loadChannels, startCall, connected, loading, error, setError };
}
