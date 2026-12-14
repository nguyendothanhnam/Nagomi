import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import axios from 'axios';
import UserService from '../services/UserService';
import Avatar from './Avatar';
import { BASE_URL } from '../utils/constants';

export default function ForwardMessageModal({ message, myId, onClose, onSend }) {
    const [friends, setFriends] = useState([]);
    const [servers, setServers] = useState([]);
    const [serverId, setServerId] = useState(null);
    const [channels, setChannels] = useState([]);
    const [query, setQuery] = useState('');
    const [loading, setLoading] = useState(false);
    const [channelsLoading, setChannelsLoading] = useState(false);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    const [sent, setSent] = useState([]);
    const sentTargets = useRef(new Set());
    const [sendingTargets, setSendingTargets] = useState([]);
    const sendingRef = useRef(new Set());
    const generation = useRef(0);
    const forward = async target => {
        const key = `${target.type}:${target.id}`;
        if (sendingRef.current.has(key) || sentTargets.current.has(key)) return;
        const version = generation.current;
        sendingRef.current.add(key); setSendingTargets(previous => [...previous, key]);
        try {
            if (await onSend(target) && version === generation.current) { sentTargets.current.add(key); setSent(previous => [...previous, key]); }
        } finally {
            if (version === generation.current) { sendingRef.current.delete(key); setSendingTargets(previous => previous.filter(item => item !== key)); }
        }
    };
    useEffect(() => {
        generation.current++; sendingRef.current.clear(); setSendingTargets([]);
        if (!message) return;
        let active = true;
        setLoading(true); setError(''); setSent([]); sentTargets.current.clear(); setServerId(null); setQuery('');
        (async () => {
            try {
                const token = await UserService.getToken();
                const results = await Promise.allSettled([UserService.getFriends(myId), axios.get(`${BASE_URL}/servers/my/${myId}`, { headers: { Authorization: `Bearer ${token}` } })]);
                if (!active) return;
                setFriends(results[0].status === 'fulfilled' ? results[0].value : []);
                setServers(results[1].status === 'fulfilled' ? results[1].value.data : []);
                if (results.some(result => result.status === 'rejected')) setError('Một số danh sách chưa tải được. Hãy thử lại.');
            } catch { if (active) setError('Không thể tải danh sách nhận.'); }
            finally { if (active) setLoading(false); }
        })();
        return () => { active = false; };
    }, [message, myId, retry]);
    useEffect(() => {
        if (serverId == null) { setChannelsLoading(false); return; }
        let active = true;
        setChannels([]); setChannelsLoading(true); setError('');
        (async () => {
            try {
                const token = await UserService.getToken();
                const response = await axios.get(`${BASE_URL}/channels/server/${serverId}`, { headers: { Authorization: `Bearer ${token}` } });
                if (active) setChannels(response.data.filter(channel => channel.type === 'TEXT'));
            } catch { if (active) setError('Không thể tải kênh. Hãy chọn lại máy chủ.'); }
            finally { if (active) setChannelsLoading(false); }
        })();
        return () => { active = false; };
    }, [serverId]);
    const targets = serverId == null ? friends.map(friend => ({ id: friend.id, name: friend.username, avatarUrl: friend.avatarUrl, type: 'PRIVATE' })) : channels.map(channel => ({ id: channel.id, name: channel.name, type: 'CHANNEL' }));
    const filtered = targets.filter(target => (target.name || '').toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')));
    return <Modal visible={!!message} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.backdrop}><View style={styles.card}>
            <View style={styles.heading}><Text style={styles.title}>Chuyển tiếp tin nhắn</Text><TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Đóng chuyển tiếp"><Text style={styles.link}>Đóng</Text></TouchableOpacity></View>
            <Text style={styles.preview} numberOfLines={2}>{message?.type === 'TEXT' ? message.content : ({ IMAGE: 'Ảnh', FILE: 'Tệp đính kèm', VOICE: 'Tin nhắn thoại' }[message?.type] || 'Tin nhắn')}</Text>
            <ScrollView horizontal style={styles.tabs}><TouchableOpacity onPress={() => setServerId(null)} accessibilityRole="button" accessibilityLabel="Chọn bạn bè chuyển tiếp"><Text style={styles.link}>Bạn bè</Text></TouchableOpacity>{servers.map(server => <TouchableOpacity key={server.id} onPress={() => setServerId(server.id)} accessibilityRole="button" accessibilityLabel={`Chọn máy chủ chuyển tiếp ${server.name}`}><Text style={[styles.link, serverId === server.id && styles.active]}>{server.name}</Text></TouchableOpacity>)}</ScrollView>
            <TextInput value={query} onChangeText={setQuery} placeholder="Tìm người hoặc kênh nhận..." placeholderTextColor="#8e9297" style={styles.input} accessibilityLabel="Tìm nơi chuyển tiếp" />
            {!!error && <TouchableOpacity onPress={() => setRetry(value => value + 1)}><Text style={styles.error}>{error}</Text></TouchableOpacity>}
            {(loading || channelsLoading) && <ActivityIndicator color="#5865F2" />}
            <ScrollView style={styles.list}>{filtered.map(target => {
                const key = `${target.type}:${target.id}`;
                return <View key={key} style={styles.row}><Avatar name={target.name} uri={target.avatarUrl} size={32} /><Text style={styles.name} numberOfLines={1}>{target.type === 'CHANNEL' ? '# ' : ''}{target.name}</Text><TouchableOpacity disabled={sent.includes(key) || sendingTargets.includes(key)} onPress={() => forward(target)} accessibilityRole="button" accessibilityLabel={`Chuyển tiếp tới ${target.name}`}><Text style={styles.link}>{sent.includes(key) ? 'Đã gửi' : sendingTargets.includes(key) ? 'Đang gửi…' : 'Gửi'}</Text></TouchableOpacity></View>;
            })}{!loading && !channelsLoading && !filtered.length && <Text style={styles.preview}>Không có người hoặc kênh phù hợp.</Text>}</ScrollView>
        </View></View>
    </Modal>;
}
const styles = StyleSheet.create({
    backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.7)' }, card: { width: '100%', maxWidth: 480, maxHeight: '85%', alignSelf: 'center', backgroundColor: '#2f3136', borderRadius: 12, padding: 20, gap: 14 },
    heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }, title: { color: '#fff', fontSize: 18, fontWeight: '700', flex: 1 }, preview: { color: '#b9bbbe', fontSize: 13 },
    tabs: { flexGrow: 0, maxHeight: 44 }, link: { color: '#b7c6f5', padding: 8 }, active: { backgroundColor: '#40444b', borderRadius: 6 }, input: { backgroundColor: '#202225', color: '#fff', padding: 12, borderRadius: 6 },
    list: { flexGrow: 0, maxHeight: 320 }, row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 }, name: { flex: 1, color: '#dcddde' }, error: { color: '#ed4245' },
});
