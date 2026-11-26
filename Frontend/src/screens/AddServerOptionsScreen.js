import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

export default function AddServerOptionsScreen({ navigation, route }) {
    // Nhận callback từ MainLayout để mở Modal Tạo Server
    const { openCreateServerModal, userId } = route.params;

    // Hàm điều hướng khi chọn 'Tạo nhóm'
    const handleSelectCreateServer = () => {
        if (navigation.popTo) navigation.popTo('Main', { openCreateServer: true });
        else navigation.navigate('Main', { openCreateServer: true });
    };

    // Hàm điều hướng khi chọn 'Tham gia nhóm' (Placeholder)
    const handleSelectJoinServer = () => {
        navigation.navigate('JoinServer', {
            userId: userId, // Truyền userId đi tiếp
        });
    };

    return (
        <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton} hitSlop={8} accessibilityRole="button" accessibilityLabel="Quay lại">
                    <Ionicons name="arrow-back" size={24} color="#dcddde" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Thêm Server</Text>
                <View style={{ width: 44 }} />
            </View>

            <ScrollView contentContainerStyle={styles.content}>
                <Text style={styles.contentTitle}>Tạo Server của bạn trong tích tắc</Text>

                {/* OPTION 1: TẠO NHÓM */}
                <TouchableOpacity style={styles.optionButton} onPress={handleSelectCreateServer} accessibilityRole="button" accessibilityLabel="Tạo nhóm của riêng tôi">
                    <View style={styles.optionIconContainer}>
                        <Ionicons name="add-circle" size={30} color="#5865F2" />
                    </View>
                    <View style={styles.optionTextContainer}>
                        <Text style={styles.optionTitle}>Tạo nhóm của riêng tôi</Text>
                        <Text style={styles.optionSubtitle}>Dành cho bạn bè và cộng đồng.</Text>
                    </View>
                </TouchableOpacity>

                {/* OPTION 2: THAM GIA NHÓM (Join Server) */}
                <TouchableOpacity style={styles.optionButton} onPress={handleSelectJoinServer} accessibilityRole="button" accessibilityLabel="Tham gia nhóm">
                    <View style={styles.optionIconContainer}>
                        <Ionicons name="compass" size={30} color="#3ba55d" />
                    </View>
                    <View style={styles.optionTextContainer}>
                        <Text style={styles.optionTitle}>Tham gia nhóm</Text>
                        <Text style={styles.optionSubtitle}>Tham gia server bằng link mời.</Text>
                    </View>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#2f3136' },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, backgroundColor: '#36393f', borderBottomWidth: 1, borderBottomColor: '#202225' },
    backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    headerTitle: { flex: 1, textAlign: 'center', color: 'white', fontSize: 18, fontWeight: 'bold' },

    content: { padding: 20, paddingBottom: 32 },
    contentTitle: { color: '#b9bbbe', fontSize: 14, marginBottom: 20, textAlign: 'center' },

    optionButton: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 15,
        backgroundColor: '#40444b', // Màu nền nút
        borderRadius: 8,
        marginBottom: 10,
        paddingHorizontal: 15,
    },
    optionIconContainer: { marginRight: 15, width: 30, alignItems: 'center' },
    optionTextContainer: { flex: 1 },
    optionTitle: { color: 'white', fontWeight: 'bold', fontSize: 16 },
    optionSubtitle: { color: '#b9bbbe', fontSize: 12 },
});
