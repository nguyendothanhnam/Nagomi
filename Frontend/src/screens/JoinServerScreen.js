import { notify as showNotice } from '../utils/notifications';
import { useEffect, useState } from 'react';
import { parseServerInvite } from '../utils/serverInviteLinks';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import UserService from '../services/UserService';

export default function JoinServerScreen({ navigation, route }) {

    const [inviteCode, setInviteCode] = useState('');
    const [loading, setLoading] = useState(false);
    useEffect(() => { if (route?.params?.inviteCode) setInviteCode(route.params.inviteCode); }, [route?.params?.inviteCode]);

    const handleJoin = async () => {
        if (loading) return;
        const code = parseServerInvite(inviteCode);
        if (!code) {
            return showNotice("Link mời không hợp lệ", "Dán link mời Nagomi hoặc mã có dạng Nagomi-25282A97.", { type: 'error' });
        }

        setLoading(true);
        try {
            // Gọi API tham gia
            const message = await UserService.joinServer(code);

            // Thành công -> Báo & Quay lại
            showNotice('Tham gia thành công', message, { type: 'success' });
            if (navigation.popTo) navigation.popTo('Main');
            else navigation.navigate('Main');
        } catch (error) {
            const errorData = error.response?.data || (typeof error === 'string' ? error : null);
            if (errorData === "ALREADY_JOINED") {
                showNotice("Thông báo", "Bạn đã là thành viên của nhóm này rồi.");
            } else {
                showNotice("Thất bại", errorData || "Lỗi tham gia.");
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView style={styles.container} edges={['top']}>
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Quay lại từ tham gia máy chủ">
                    <Ionicons name="arrow-back" size={24} color="#dcddde" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Tham gia Server</Text>
                <View style={{ width: 30 }} />
            </View>

            <View style={styles.content}>
                <Text style={styles.title}>Tham gia máy chủ</Text>
                <Text style={styles.subtitle}>Dán link mời hoặc nhập mã mời được chia sẻ.</Text>

                <Text style={styles.label}>LINK HOẶC MÃ MỜI *</Text>
                <TextInput
                    style={styles.input}
                    value={inviteCode}
                    onChangeText={setInviteCode}
                    placeholder="https://.../?invite=Nagomi-A1B2C3D4"
                    placeholderTextColor="#72767d"
                    autoCapitalize="none"
                    autoCorrect={false}
                    accessibilityLabel="Link hoặc mã mời máy chủ"
                />

                <TouchableOpacity
                    onPress={handleJoin}
                    style={styles.joinButton}
                    disabled={loading}
                    accessibilityRole="button"
                    accessibilityLabel="Tham gia máy chủ"
                >
                    {loading ? (
                        <ActivityIndicator color="white" />
                    ) : (
                        <Text style={styles.joinButtonText}>THAM GIA NGAY</Text>
                    )}
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#36393f' },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 15, borderBottomWidth: 1, borderBottomColor: '#202225' },
    headerTitle: { color: 'white', fontSize: 18, fontWeight: 'bold' },

    content: { padding: 20, alignItems: 'center' },
    title: { color: 'white', fontSize: 22, fontWeight: 'bold', marginBottom: 10, marginTop: 20 },
    subtitle: { color: '#b9bbbe', fontSize: 14, marginBottom: 30 },

    label: { color: '#b9bbbe', fontSize: 12, fontWeight: 'bold', alignSelf: 'flex-start', marginBottom: 8 },
    input: { backgroundColor: '#202225', color: 'white', padding: 15, borderRadius: 5, marginBottom: 20, fontSize: 16, width: '100%' },

    joinButton: { backgroundColor: '#3ba55d', padding: 15, borderRadius: 5, alignItems: 'center', width: '100%' },
    joinButtonText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
});
