import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const GROUPS = [
    { name: 'Cảm xúc', keywords: 'mặt cười vui buồn khóc yêu giận', emoji: ['😀','😃','😄','😁','😆','😅','😂','🤣','😊','🙂','🙃','😉','😍','🥰','😘','😋','😎','🤩','🥳','🥹','🥺','😢','😭','😤','😡','🤔','🤗','🤭','🫡','😴','🤯','😱','😳','🙄','😬','🤮'] },
    { name: 'Cử chỉ', keywords: 'tay đồng ý chào cảm ơn thích', emoji: ['👍','👎','👏','🙌','🤝','🙏','👋','✌️','🤞','🤟','🤘','👌','💪','🫶','👀','🧠'] },
    { name: 'Trái tim', keywords: 'yêu thương tim tình cảm', emoji: ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','🩷','💔','❤️‍🔥','💕','💖','💗','💯','✨','🔥','🎉','🎊'] },
    { name: 'Thiên nhiên', keywords: 'động vật mèo chó hoa cây trời', emoji: ['🐱','🐶','🐰','🐼','🦊','🐻','🐸','🐧','🦋','🐝','🌸','🌹','🌻','🌿','🍀','🌈','☀️','🌙','⭐','❄️'] },
    { name: 'Đồ ăn', keywords: 'ăn uống cà phê bánh trà', emoji: ['🍕','🍔','🍟','🍜','🍣','🍚','🥟','🍰','🎂','🍩','🍪','🍫','🍎','🍓','🍉','☕','🍵','🧋','🥤','🍻'] },
    { name: 'Hoạt động', keywords: 'chơi game nhạc học thể thao quà', emoji: ['🎮','🎧','🎵','🎶','🎤','🎸','🎹','⚽','🏀','🏆','🎯','🎁','📚','✏️','💻','📷','🚀','✅','❌','💤'] },
];
const normalize = value => value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
export default function EmojiPicker({ visible, onClose, onSelect }) {
    const [query, setQuery] = useState('');
    const filtered = GROUPS.filter(group => normalize(`${group.name} ${group.keywords}`).includes(normalize(query.trim())));
    return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.backdrop}>
            <TouchableOpacity style={StyleSheet.absoluteFillObject} onPress={onClose} accessibilityRole="button" accessibilityLabel="Đóng bảng emoji" />
            <View style={styles.card}>
                <View style={styles.heading}><Text style={styles.title}>Chọn emoji</Text><TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Đóng emoji"><Text style={styles.close}>Đóng</Text></TouchableOpacity></View>
                <TextInput value={query} onChangeText={setQuery} placeholder="Tìm: cảm xúc, tim, mèo, đồ ăn..." placeholderTextColor="#8e9297" style={styles.search} accessibilityLabel="Tìm emoji" />
                <ScrollView keyboardShouldPersistTaps="handled" style={styles.list}>{filtered.map(group => <View key={group.name}>
                    <Text style={styles.group}>{group.name}</Text><View style={styles.grid}>{group.emoji.map(emoji => <TouchableOpacity key={emoji} style={styles.emoji} onPress={() => { onSelect(emoji); setQuery(''); }} accessibilityRole="button" accessibilityLabel={`Chèn emoji ${emoji}`}><Text style={styles.symbol}>{emoji}</Text></TouchableOpacity>)}</View>
                </View>)}{!filtered.length && <Text style={styles.group}>Không tìm thấy nhóm emoji phù hợp.</Text>}</ScrollView>
            </View>
        </View>
    </Modal>;
}
const styles = StyleSheet.create({
    backdrop: { flex: 1, justifyContent: 'center', padding: 16, backgroundColor: 'rgba(0,0,0,0.65)' },
    card: { width: '100%', maxWidth: 400, maxHeight: '80%', alignSelf: 'center', borderRadius: 12, padding: 16, backgroundColor: '#2f3136' },
    heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }, title: { color: '#fff', fontSize: 18, fontWeight: '700' }, close: { color: '#b7c6f5', padding: 8 },
    search: { color: '#fff', backgroundColor: '#202225', borderRadius: 6, padding: 10, marginBottom: 8 }, list: { flexGrow: 0 }, group: { color: '#b9bbbe', fontSize: 12, fontWeight: '600', marginTop: 14, marginBottom: 6 },
    grid: { flexDirection: 'row', flexWrap: 'wrap' }, emoji: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, symbol: { fontSize: 25 },
});
