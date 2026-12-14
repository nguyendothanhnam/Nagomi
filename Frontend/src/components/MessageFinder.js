import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, DeviceEventEmitter, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import UserService from '../services/UserService';
import { chatPreview, mergeChatMessages } from '../utils/chatActivity';

export default function MessageFinder({ mode, type, target, myId, peerName, members = [], onJump, onClose }) {
    const [query, setQuery] = useState(''); const [author, setAuthor] = useState(null);
    const [from, setFrom] = useState(''); const [to, setTo] = useState('');
    const [items, setItems] = useState([]); const [cursor, setCursor] = useState(null);
    const [loading, setLoading] = useState(false); const [error, setError] = useState(''); const [retry, setRetry] = useState(0);
    const request = useRef(0); const morePending = useRef(false);
    useEffect(() => {
        if (!mode) return undefined;
        const listener = DeviceEventEmitter.addListener('nagomi:message-updated', event => {
            if (event.type === type && String(event.target) === String(target)) setRetry(value => value + 1);
        });
        return () => listener.remove();
    }, [mode, type, target]);
    const filters = useMemo(() => ({ q: query.trim() || undefined, senderId: author || undefined, from: from || undefined, to: to || undefined, pinned: mode === 'pins', limit: 25 }), [query, author, from, to, mode]);
    useEffect(() => {
        const version = ++request.current;
        if (!mode) return undefined;
        const timer = setTimeout(async () => {
            setItems([]); setCursor(null); setError(''); morePending.current = false;
            if ((from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) || (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) || (from && to && from > to)) {
                setError('Nhập ngày theo YYYY-MM-DD; ngày bắt đầu phải trước ngày kết thúc.'); setLoading(false); return;
            }
            setLoading(true);
            try {
                const page = await UserService.getMessagePage(type, target, filters);
                if (version === request.current) { setItems(page.items); setCursor(page.hasMore ? page.nextBefore : null); }
            } catch (error) {
                if (version === request.current) setError(error.response?.status === 403 ? 'Bạn không có quyền xem tin nhắn này.' : 'Không tải được kết quả. Hãy thử lại.');
            } finally { if (version === request.current) setLoading(false); }
        }, 350);
        return () => { clearTimeout(timer); request.current = version + 1; };
    }, [mode, type, target, filters, from, to, retry]);
    const more = async () => {
        if (!cursor || morePending.current) return;
        const version = request.current; morePending.current = true; setLoading(true); setError('');
        try {
            const page = await UserService.getMessagePage(type, target, { ...filters, before: cursor });
            if (version === request.current) { setItems(rows => mergeChatMessages(rows, page.items)); setCursor(page.hasMore ? page.nextBefore : null); }
        } catch (_) { if (version === request.current) setError('Chưa tải được trang tiếp theo. Hãy thử lại.'); }
        finally { if (version === request.current) { morePending.current = false; setLoading(false); } }
    };
    const unpin = async item => {
        try { await UserService.toggleMessagePin(item.id, type === 'CHANNEL'); setRetry(value => value + 1); }
        catch (_) { setError('Bạn không có quyền bỏ ghim hoặc kết nối chưa sẵn sàng.'); }
    };
    const authors = type === 'CHANNEL' ? members : [{ id: myId, username: 'Bạn' }, { id: target, username: peerName || 'Người nhận' }];
    return <Modal visible={!!mode} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.backdrop}><View style={styles.card}>
            <View style={styles.row}><Text style={styles.title}>{mode === 'pins' ? 'Tin nhắn đã ghim' : 'Tìm trong toàn bộ lịch sử'}</Text><TouchableOpacity onPress={onClose} accessibilityLabel="Đóng bảng tin nhắn"><Text style={styles.link}>Đóng</Text></TouchableOpacity></View>
            <TextInput style={styles.input} value={query} onChangeText={setQuery} placeholder="Nội dung tin nhắn…" placeholderTextColor="#a2a6b0" accessibilityLabel="Từ khóa tìm tin nhắn" maxLength={100} />
            <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={styles.authors}>
                {[{ id: null, username: 'Mọi người' }, ...authors].map(user => <TouchableOpacity key={String(user.id)} onPress={() => setAuthor(user.id)} style={[styles.chip, String(author) === String(user.id) && styles.active]} accessibilityLabel={`Lọc theo ${user.username}`} accessibilityState={{ selected: String(author) === String(user.id) }}><Text style={styles.text}>{user.username}</Text></TouchableOpacity>)}
            </ScrollView>
            <View style={styles.row}><TextInput style={[styles.input, styles.date]} value={from} onChangeText={setFrom} placeholder="Từ: YYYY-MM-DD" placeholderTextColor="#a2a6b0" accessibilityLabel="Tìm từ ngày YYYY-MM-DD" /><TextInput style={[styles.input, styles.date]} value={to} onChangeText={setTo} placeholder="Đến: YYYY-MM-DD" placeholderTextColor="#a2a6b0" accessibilityLabel="Tìm đến ngày YYYY-MM-DD" /></View>
            {!!error && <TouchableOpacity onPress={() => setRetry(value => value + 1)} accessibilityLabel="Thử lại tìm kiếm"><Text style={styles.error}>{error}</Text></TouchableOpacity>}
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.results}>
                {items.map(item => <View key={String(item.id)} style={styles.result}>
                    <TouchableOpacity onPress={() => onJump(item.id)} accessibilityLabel={`Đến tin nhắn ${item.id}`}>
                        <Text style={styles.meta}>{item.sender?.username || (String(item.senderId) === String(myId) ? 'Bạn' : peerName || 'Thành viên')} · {new Date(item.timestamp).toLocaleString('vi-VN')}</Text>
                        <Text style={styles.text} numberOfLines={5}>{chatPreview(item)}</Text>
                        <Text style={styles.link}>Đến tin nhắn</Text>
                    </TouchableOpacity>
                    {mode === 'pins' && <TouchableOpacity onPress={() => unpin(item)} accessibilityLabel={`Bỏ ghim tin nhắn ${item.id}`}><Text style={styles.link}>Bỏ ghim</Text></TouchableOpacity>}
                </View>)}
                {!loading && !items.length && <Text style={styles.meta}>{cursor ? 'Chưa có kết quả trong phần đã quét. Tiếp tục tìm ở các tin cũ hơn.' : mode === 'pins' ? 'Chưa có tin nhắn được ghim phù hợp.' : 'Không tìm thấy tin nhắn phù hợp.'}</Text>}
                {loading && <ActivityIndicator color="#a8b3ff" style={{ margin: 16 }} />}
                {!!cursor && !loading && <TouchableOpacity style={styles.chip} onPress={more} accessibilityLabel="Tải thêm kết quả tin nhắn"><Text style={styles.link}>Tiếp tục tìm trong tin cũ hơn</Text></TouchableOpacity>}
            </ScrollView>
        </View></View>
    </Modal>;
}
const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.65)', justifyContent: 'center', alignItems: 'center', padding: 16 },
    card: { backgroundColor: '#2b2d31', borderRadius: 14, padding: 18, width: '100%', maxWidth: 680, maxHeight: '90%', flexShrink: 1 },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, title: { color: '#fff', fontSize: 18, fontWeight: '700', flex: 1 },
    input: { backgroundColor: '#1e1f22', color: '#f2f3f5', borderRadius: 8, padding: 12, marginVertical: 10, minHeight: 44 }, date: { flex: 1, minWidth: 0 },
    authors: { gap: 8, paddingVertical: 4 }, chip: { backgroundColor: '#404249', borderRadius: 8, padding: 10 }, active: { backgroundColor: '#5865f2' },
    text: { color: '#e6e7eb', fontSize: 14, lineHeight: 22 }, link: { color: '#b7c6ff', paddingVertical: 7 }, meta: { color: '#b5bac1', fontSize: 12, lineHeight: 20 },
    error: { color: '#ff9b9b', paddingVertical: 8 }, results: { flexShrink: 1, minHeight: 80 }, result: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#45474e' },
});
