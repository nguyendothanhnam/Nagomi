import { StyleSheet, Text, View } from 'react-native';
export default function UnreadBadge({ count = 0, mentions = 0, floating = false }) {
    if (!count && !mentions) return null;
    const value = mentions ? `@${mentions > 99 ? '99+' : mentions}` : count > 99 ? '99+' : String(count);
    return <View style={[styles.badge, floating && styles.floating]} accessibilityLabel={`${count} tin chưa đọc${mentions ? `, ${mentions} lượt nhắc tên` : ''}`}>
        <Text style={styles.text}>{value}</Text>
    </View>;
}
const styles = StyleSheet.create({
    badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: '#ed4245', alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
    floating: { position: 'absolute', right: -2, bottom: -3, borderWidth: 2, borderColor: '#202225', height: 24, minWidth: 24 },
    text: { color: '#fff', fontSize: 11, fontWeight: '700' },
});
