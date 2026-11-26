import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { notify } from '../utils/notifications';

const notifyError = message => notify('Ảnh nền trò chuyện', message, { type: 'error' });
const fileSystem = Platform.OS === 'web' ? null : require('expo-file-system/legacy');

export function useChatWallpaper({ myId, channelId, friendId, isChannelMode }) {
    const scope = isChannelMode ? `channel:${channelId}` : `private:${friendId}`;
    const storageKey = `nagomi.chat.wallpaper:${myId}:${scope}`;
    const [wallpapers, setWallpapers] = useState({});
    const [openKey, setOpenKey] = useState(null);
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const alive = useRef(false);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    const directory = fileSystem?.documentDirectory ? `${fileSystem.documentDirectory}chat-wallpapers/` : null;
    const removeOldFile = async value => {
        if (directory && value?.startsWith(directory)) await fileSystem.deleteAsync(value, { idempotent: true });
    };
    const uri = wallpapers[storageKey] || null;
    const open = openKey === storageKey;
    const setOpen = value => setOpenKey(value ? storageKey : null);

    useEffect(() => {
        let mounted = true;
        AsyncStorage.getItem(storageKey).then(value => {
            // A delayed read must not replace a wallpaper selected in the meantime.
            if (mounted) setWallpapers(previous => Object.prototype.hasOwnProperty.call(previous, storageKey)
                ? previous : { ...previous, [storageKey]: value });
        }).catch(() => {});
        return () => { mounted = false; };
    }, [storageKey]);

    const choose = async () => {
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        let copiedUri;
        try {
            if (Platform.OS !== 'web') {
                const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
                if (!permission.granted && permission.status !== 'granted') { notifyError('Cần cấp quyền truy cập ảnh để chọn ảnh nền.'); return; }
            }
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'], allowsMultipleSelection: false,
                allowsEditing: false, quality: 0.65, base64: Platform.OS === 'web',
            });
            if (result.canceled) return;
            const asset = result.assets[0];
            let nextUri;
            if (Platform.OS === 'web') {
                if (!asset.base64) throw new Error('missing image data');
                nextUri = `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}`;
                if (nextUri.length > 4 * 1024 * 1024) { notifyError('Ảnh quá lớn. Vui lòng chọn ảnh nhỏ hơn 3 MB.'); return; }
            } else {
                if (!directory || !asset.uri) throw new Error('missing local image');
                await fileSystem.makeDirectoryAsync(directory, { intermediates: true });
                copiedUri = `${directory}${encodeURIComponent(`${myId}-${scope}`)}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
                await fileSystem.copyAsync({ from: asset.uri, to: copiedUri });
                nextUri = copiedUri;
            }
            const previous = await AsyncStorage.getItem(storageKey).catch(() => null);
            await AsyncStorage.setItem(storageKey, nextUri);
            copiedUri = null;
            if (alive.current) { setWallpapers(previous => ({ ...previous, [storageKey]: nextUri })); setOpen(false); }
            await removeOldFile(previous).catch(() => {});
        } catch {
            if (copiedUri) await removeOldFile(copiedUri).catch(() => {});
            notifyError('Không thể lưu ảnh nền. Vui lòng kiểm tra quyền truy cập ảnh hoặc chọn ảnh nhỏ hơn.');
        } finally { busyRef.current = false; if (alive.current) setBusy(false); }
    };

    const reset = async () => {
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        try {
            const previous = await AsyncStorage.getItem(storageKey).catch(() => null);
            await AsyncStorage.removeItem(storageKey);
            if (alive.current) { setWallpapers(previous => ({ ...previous, [storageKey]: null })); setOpen(false); }
            await removeOldFile(previous).catch(() => {});
        } catch { notifyError('Không thể đặt lại ảnh nền. Vui lòng thử lại.'); }
        finally { busyRef.current = false; if (alive.current) setBusy(false); }
    };

    return { uri, open, setOpen, busy, choose, reset };
}

export function ChatWallpaper({ uri }) {
    return <View pointerEvents="none" style={styles.background}>
        <View style={styles.sunlight} />
        <View style={styles.mist} />
        {uri && <Image source={{ uri }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />}
        <View style={styles.shade} />
    </View>;
}

export function WallpaperSettings({ wallpaper, conversationName }) {
    return <Modal visible={wallpaper.open} transparent animationType="fade" onRequestClose={() => !wallpaper.busy && wallpaper.setOpen(false)}>
        <View style={styles.backdrop}>
            <TouchableOpacity style={StyleSheet.absoluteFillObject} disabled={wallpaper.busy} onPress={() => wallpaper.setOpen(false)} accessibilityRole="button" accessibilityLabel="Đóng cài đặt ảnh nền" />
            <View style={styles.card}>
                <View style={styles.titleRow}>
                    <Text style={styles.title}>Ảnh nền trò chuyện</Text>
                    <TouchableOpacity style={styles.close} disabled={wallpaper.busy} onPress={() => wallpaper.setOpen(false)} accessibilityRole="button" accessibilityLabel="Đóng">
                        <Ionicons name="close" size={22} color="#f4eee5" />
                    </TouchableOpacity>
                </View>
                <Text style={styles.description}>Ảnh nền riêng cho {conversationName || 'cuộc trò chuyện này'}, được lưu trên thiết bị của bạn. Các kênh và cuộc trò chuyện khác giữ ảnh nền riêng.</Text>
                <View style={styles.preview}><ChatWallpaper uri={wallpaper.uri} /><View style={styles.sample}><Text style={styles.sampleText}>Một chút bình yên, một lời chào.</Text></View></View>
                <TouchableOpacity style={styles.choose} disabled={wallpaper.busy} onPress={wallpaper.choose} accessibilityRole="button" accessibilityLabel="Chọn ảnh nền từ thiết bị">
                    {wallpaper.busy ? <ActivityIndicator color="#fff6e9" /> : <Ionicons name="image-outline" size={20} color="#fff6e9" />}
                    <Text style={styles.buttonText}>{wallpaper.busy ? 'Đang xử lý…' : 'Chọn ảnh từ thiết bị'}</Text>
                </TouchableOpacity>
                {wallpaper.uri && <TouchableOpacity style={styles.reset} disabled={wallpaper.busy} onPress={wallpaper.reset} accessibilityRole="button" accessibilityLabel="Đặt lại nền mặc định"><Text style={styles.description}>Đặt lại nền mặc định</Text></TouchableOpacity>}
            </View>
        </View>
    </Modal>;
}

const styles = StyleSheet.create({
    background: { ...StyleSheet.absoluteFillObject, overflow: 'hidden', backgroundColor: '#56686a' },
    sunlight: { position: 'absolute', top: '-25%', left: '-35%', width: '120%', height: '110%', borderRadius: 9999, backgroundColor: '#bca18a', opacity: 0.7 },
    mist: { position: 'absolute', bottom: '-45%', right: '-35%', width: '150%', height: '100%', borderRadius: 9999, backgroundColor: '#233e46', opacity: 0.7 },
    shade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(13, 24, 28, 0.34)' },
    backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(10, 19, 23, 0.7)' },
    card: { width: '100%', maxWidth: 440, alignSelf: 'center', padding: 22, borderRadius: 24, backgroundColor: '#23363c', borderWidth: 1, borderColor: 'rgba(241, 223, 196, 0.22)' },
    titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    title: { flex: 1, fontSize: 20, fontWeight: '700', color: '#f4eee5' },
    close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    description: { color: '#d0d5d2', fontSize: 13, lineHeight: 21 },
    preview: { height: 180, marginVertical: 20, borderRadius: 16, overflow: 'hidden', justifyContent: 'flex-end', padding: 16 },
    sample: { alignSelf: 'flex-start', backgroundColor: 'rgba(24, 40, 45, 0.85)', padding: 12, borderRadius: 14 },
    sampleText: { color: '#fff6e9', fontSize: 13 },
    choose: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 48, borderRadius: 14, backgroundColor: '#80634c' },
    buttonText: { color: '#fff6e9', fontWeight: '600', fontSize: 14 },
    reset: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
});
