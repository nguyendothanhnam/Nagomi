import { useEffect, useRef, useState } from 'react';
import { DeviceEventEmitter, Modal, Platform, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { attachNoticeHost, detachNoticeHost, NOTICE_EVENT } from '../utils/notifications';

const COLORS = { success: '#3ba55d', error: '#ff7478', info: '#a5adff' };
export default function NotificationHost() {
    const [notices, setNotices] = useState([]);
    const timers = useRef(new Map());
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const dismiss = id => {
        clearTimeout(timers.current.get(id)); timers.current.delete(id);
        setNotices(previous => previous.filter(notice => notice.id !== id));
    };
    useEffect(() => {
        const add = notice => {
            setNotices(previous => {
                const duplicate = previous.find(item => item.title === notice.title && item.message === notice.message);
                if (duplicate) { clearTimeout(timers.current.get(duplicate.id)); timers.current.delete(duplicate.id); }
                const next = previous.filter(item => item.id !== duplicate?.id).concat(notice);
                for (const item of next.slice(0, -3)) { clearTimeout(timers.current.get(item.id)); timers.current.delete(item.id); }
                return next.slice(-3);
            });
            timers.current.set(notice.id, setTimeout(() => dismiss(notice.id), notice.duration));
        };
        const listener = DeviceEventEmitter.addListener(NOTICE_EVENT, add);
        attachNoticeHost().forEach(add);
        return () => { listener.remove(); detachNoticeHost(); timers.current.forEach(clearTimeout); timers.current.clear(); };
    }, []);
    const content = <View pointerEvents="box-none" style={[styles.host, { top: Math.max(12, insets.top + 8), width: Math.min(400, width - 24) }]}>
        {notices.map(notice => <View key={notice.id} style={[styles.card, { borderLeftColor: COLORS[notice.type] || COLORS.info }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
            <View style={[styles.icon, { backgroundColor: `${COLORS[notice.type] || COLORS.info}20` }]}><Ionicons name={notice.type === 'success' ? 'checkmark-circle-outline' : notice.type === 'error' ? 'alert-circle-outline' : 'information-circle-outline'} size={24} color={COLORS[notice.type] || COLORS.info} /></View>
            <View style={styles.copy}><Text style={styles.title}>{notice.title}</Text><Text style={styles.message} numberOfLines={5}>{notice.message}</Text>{notice.onPress && <TouchableOpacity onPress={() => { dismiss(notice.id); notice.onPress(); }} accessibilityRole="button" accessibilityLabel="Mở cuộc trò chuyện từ thông báo"><Text style={{ color: '#b7c6ff', marginTop: 8, fontWeight: '600' }}>Mở cuộc trò chuyện</Text></TouchableOpacity>}</View>
            <TouchableOpacity style={styles.close} onPress={() => dismiss(notice.id)} accessibilityRole="button" accessibilityLabel={`Đóng thông báo ${notice.title}`}><Ionicons name="close" size={18} color="#b9bbbe" /></TouchableOpacity>
        </View>)}
    </View>;
    if (Platform.OS === 'web') return content;
    const closeAll = () => notices.forEach(notice => dismiss(notice.id));
    return <Modal transparent visible={notices.length > 0} animationType="fade" statusBarTranslucent onRequestClose={closeAll}>
        <View style={styles.nativeBackdrop}><TouchableOpacity style={StyleSheet.absoluteFillObject} onPress={closeAll} accessibilityLabel="Đóng thông báo" accessibilityRole="button" />{content}</View>
    </Modal>;
}
const styles = StyleSheet.create({
    host: { position: Platform.OS === 'web' ? 'fixed' : 'absolute', right: 12, zIndex: 2147483647, gap: 10, elevation: 100 },
    nativeBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.15)' },
    card: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: '#232428', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#454850', borderLeftWidth: 4, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 5 }, elevation: 14 },
    icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, copy: { flex: 1, minWidth: 0 }, title: { color: '#f2f3f5', fontSize: 14, fontWeight: '700' }, message: { color: '#c5c8ce', fontSize: 13, lineHeight: 20, marginTop: 4 }, close: { width: 26, height: 28, alignItems: 'center', justifyContent: 'center' },
});
