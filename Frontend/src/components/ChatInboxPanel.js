import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import UnreadBadge from './UnreadBadge';
export default function ChatInboxPanel({ open, inbox, onClose, onOpen }) {
    const rows = inbox.items.filter(item => item.unread > 0).sort((a, b) => b.latestMessageId - a.latestMessageId);
    return <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.backdrop}><View style={styles.card}>
            <View style={styles.heading}><Text style={styles.title}>Tin chưa đọc</Text><TouchableOpacity onPress={onClose} accessibilityLabel="Đóng tin chưa đọc"><Text style={styles.link}>Đóng</Text></TouchableOpacity></View>
            {!!inbox.error && <TouchableOpacity onPress={inbox.refresh}><Text style={styles.error}>{inbox.error} · Thử lại</Text></TouchableOpacity>}
            <ScrollView>{rows.map(item => <TouchableOpacity key={`${item.type}:${item.targetId}`} style={styles.row} onPress={() => { onClose(); onOpen(item); }} accessibilityLabel={`Mở ${item.title}, ${item.unread} tin chưa đọc`}>
                <View style={{ flex: 1 }}><Text style={styles.text}>{item.type === 'CHANNEL' ? '# ' : ''}{item.title || 'Cuộc trò chuyện'}</Text><Text style={styles.hint}>{item.type === 'CHANNEL' ? 'Kênh trong máy chủ' : 'Tin nhắn riêng'}</Text></View>
                <UnreadBadge count={item.unread} mentions={item.mentions} />
            </TouchableOpacity>)}{!rows.length && <Text style={[styles.hint, { paddingVertical: 24 }]}>Bạn đã xem hết tin nhắn.</Text>}</ScrollView>
        </View></View>
    </Modal>;
}
const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.6)', padding: 20, alignItems: 'center', justifyContent: 'center' }, card: { width: '100%', maxWidth: 480, maxHeight: '80%', padding: 18, borderRadius: 12, backgroundColor: '#2b2d31' },
    heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }, title: { color: '#fff', fontSize: 18, fontWeight: '700' }, link: { color: '#b7c6ff', padding: 8 },
    row: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#41434b', flexDirection: 'row', alignItems: 'center' }, text: { color: '#f2f3f5', fontSize: 15 }, hint: { color: '#b5bac1', fontSize: 12, marginTop: 5 }, error: { color: '#ffb8bd', padding: 8 },
});
