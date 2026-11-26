import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Avatar from './Avatar';
import UserService from '../services/UserService';

export default function ServerMemberList({ server, currentUser, loading, error, onRefresh, onClose }) {
    const [removingId, setRemovingId] = useState(null);
    const [removeError, setRemoveError] = useState('');
    const busy = useRef(false);
    const mounted = useRef(false);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    const ownerId = server.owner?.id ?? server.ownerId;
    const isOwner = ownerId != null && String(ownerId) === String(currentUser.id);
    const members = [...new Map((server.members || []).filter(member => member?.id != null).map(member => [String(member.id), member])).values()];
    const groups = [
        { label: 'TRỰC TUYẾN', online: true, members: members.filter(member => member.status === 'ONLINE') },
        { label: 'NGOẠI TUYẾN', online: false, members: members.filter(member => member.status !== 'ONLINE') },
    ];
    const removeMember = member => {
        if (!isOwner || busy.current || String(member.id) === String(ownerId) || String(member.id) === String(currentUser.id)) return;
        const remove = async () => {
            if (busy.current || !mounted.current) return;
            busy.current = true;
            setRemovingId(member.id);
            setRemoveError('');
            try {
                await UserService.deleteMember(server.id, member.id);
                await onRefresh(server.id);
            } catch (failure) {
                if (mounted.current) setRemoveError(String(failure.response?.data || 'Không thể xóa thành viên. Vui lòng thử lại.'));
            } finally {
                busy.current = false;
                if (mounted.current) setRemovingId(null);
            }
        };
        const message = `Bạn có chắc chắn muốn xóa ${member.username || 'thành viên này'} khỏi nhóm?`;
        if (Platform.OS === 'web') {
            if (globalThis.confirm(message)) remove();
        } else {
            Alert.alert('Xóa thành viên', message, [{ text: 'Hủy', style: 'cancel' }, { text: 'Đồng ý', style: 'destructive', onPress: remove }]);
        }
    };
    return <View nativeID="server-members-panel" style={styles.panel} accessibilityLabel="Thành viên máy chủ">
        <View style={styles.header}>
            <Text style={styles.title}>Thành viên — {members.length}</Text>
            <TouchableOpacity onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Đóng danh sách thành viên"><Ionicons name="close" size={20} color="#b9bbbe" /></TouchableOpacity>
        </View>
        {loading && <ActivityIndicator color="#5865F2" style={styles.notice} accessibilityLabel="Đang tải thành viên" />}
        {!!error && <View style={styles.notice}><Text style={styles.error}>{error}</Text><TouchableOpacity onPress={() => onRefresh(server.id)} accessibilityRole="button" accessibilityLabel="Tải lại thành viên"><Text style={styles.retry}>Thử lại</Text></TouchableOpacity></View>}
        {!!removeError && <Text style={[styles.error, styles.notice]} accessibilityRole="alert">{removeError}</Text>}
        <ScrollView contentContainerStyle={styles.list}>
            {groups.map(group => <View key={group.label} style={styles.group}>
                <Text style={styles.groupTitle}>{group.label} — {group.members.length}</Text>
                {group.members.map(member => <View key={member.id} style={styles.row} accessibilityLabel={`${member.username || 'Không tên'}, ${group.online ? 'trực tuyến' : 'ngoại tuyến'}`}>
                    <View><Avatar uri={member.avatarUrl} name={member.username} size={32} /><View style={[styles.status, { backgroundColor: group.online ? '#3ba55d' : '#72767d' }]} /></View>
                    <View style={styles.identity}><Text style={[styles.name, !group.online && styles.offline]} numberOfLines={1}>{member.username || 'Không tên'}</Text>{String(member.id) === String(ownerId) && <Text style={styles.owner}>CHỦ NHÓM</Text>}</View>
                    {isOwner && String(member.id) !== String(ownerId) && String(member.id) !== String(currentUser.id) && <TouchableOpacity onPress={() => removeMember(member)} disabled={busy.current} style={styles.close} accessibilityRole="button" accessibilityLabel={`Xóa thành viên ${member.username || member.id}`} accessibilityState={{ disabled: busy.current }}>
                        {String(removingId) === String(member.id) ? <ActivityIndicator size="small" color="#ed4245" /> : <Ionicons name="person-remove-outline" size={17} color="#ed4245" />}
                    </TouchableOpacity>}
                </View>)}
            </View>)}
            {!loading && !error && !members.length && <Text style={styles.empty}>Chưa có thành viên.</Text>}
        </ScrollView>
    </View>;
}

const styles = StyleSheet.create({
    panel: { width: 240, flexBasis: 240, flexShrink: 0, minHeight: 0, backgroundColor: '#2f3136', borderLeftWidth: 1, borderLeftColor: '#202225' },
    header: { height: 60, paddingLeft: 16, paddingRight: 6, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#202225' },
    title: { flex: 1, color: '#dcddde', fontWeight: '600', fontSize: 14 },
    close: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
    list: { padding: 12 }, group: { marginBottom: 20 }, groupTitle: { fontSize: 11, fontWeight: '700', color: '#8e9297', marginBottom: 10 },
    row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
    status: { width: 12, height: 12, borderRadius: 6, position: 'absolute', right: -2, bottom: -2, borderWidth: 3, borderColor: '#2f3136' },
    identity: { flex: 1, minWidth: 0 }, name: { fontSize: 14, color: '#dcddde' }, offline: { color: '#8e9297' },
    owner: { color: '#b7c6f5', fontSize: 9, fontWeight: '700', marginTop: 3 }, notice: { padding: 12 },
    error: { color: '#ed4245', fontSize: 12 }, retry: { color: '#b7c6f5', marginTop: 8 }, empty: { color: '#8e9297', fontSize: 13 },
});
