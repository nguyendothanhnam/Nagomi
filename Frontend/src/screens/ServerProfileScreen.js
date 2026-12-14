import { notify as showNotice } from '../utils/notifications';

import { useFocusEffect } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Avatar from '../components/Avatar';
import MemberSelectionModal from '../components/MemberSelectionModal'; // 👈 IMPORT MODAL MỚI
import UserService from '../services/UserService';
import useServerActions from '../hooks/useServerActions';
import SockJS from 'sockjs-client';
import { Stomp } from 'stompjs/lib/stomp';
import { SOCKET_URL } from '../utils/constants';
import { notify } from '../utils/notifications';
import { getApiErrorMessage } from '../utils/apiErrors';

const uniqueMembers = (items = []) => {
    const seen = new Set();
    return items.filter(member => {
        if (member?.id == null) return false;
        const id = String(member.id);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
    });
};
const confirmAction = (title, message, action) => {
    if (Platform.OS === 'web') { if (window.confirm(message)) action(); }
    else Alert.alert(title, message, [{ text: 'Hủy', style: 'cancel' }, { text: 'Xác nhận', style: 'destructive', onPress: action }]);
};

// --- Component phụ: Hiển thị 1 thành viên ---
const MemberItem = ({ member, isCurrentUserOwner, isCurrentUserAdmin, ownerId, currentUserId, onManage }) => {
    const protectedMember = String(member.id) === String(ownerId) || String(member.id) === String(currentUserId);
    const canManage = !protectedMember && (isCurrentUserOwner || (isCurrentUserAdmin && member.role !== 'ADMIN'));
    return (
        <View style={styles.memberRow}>
            <View style={styles.memberInfo}>
                <Avatar uri={member.avatarUrl} name={member.username} size={36} style={{ marginRight: 10 }} />
                <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.memberName} numberOfLines={1}>{member.username}</Text>
                    <View style={styles.memberMeta}>
                        <View style={[styles.presenceDot, member.status === 'ONLINE' ? styles.onlineDot : styles.offlineDot]} />
                        <Text style={styles.memberStatus}>{member.status === 'ONLINE' ? 'Online' : 'Offline'}</Text>
                        <Text style={styles.memberRole}>{String(member.id) === String(ownerId) ? 'CHỦ NHÓM' : member.role === 'ADMIN' ? 'QUẢN TRỊ' : 'THÀNH VIÊN'}</Text>
                        {member.canCreateInviteLink && String(member.id) !== String(ownerId) && <Text style={styles.inviteBadge}>ĐƯỢC TẠO LINK MỜI</Text>}
                    </View>
                </View>
            </View>

            {canManage && <TouchableOpacity style={styles.manageButton} onPress={() => onManage(member)} accessibilityRole="button" accessibilityLabel={`Quản lý thành viên ${member.username}`}><Ionicons name="ellipsis-horizontal" size={20} color="#dcddde" /></TouchableOpacity>}
        </View>
    );
};

export default function ServerProfileScreen({ route, navigation }) {
    const { server, currentUser } = route.params;

    const [currentServer, setCurrentServer] = useState(server);
    const { isLeavingServer, handleLeaveServer, handleDeleteServer } = useServerActions({ server: currentServer, navigation });
    // Tạm thời dùng list có sẵn từ server.members. Backend cần phải trả về list này.
    const [members, setMembers] = useState(() => uniqueMembers(server.members || [{
        id: server.owner.id,
        username: server.owner.username,
        avatarUrl: server.owner.avatarUrl,
        // Giả định owner là member duy nhất nếu không có list members
    }]));

    const [isUploading, setIsUploading] = useState(false);
    const [inviteModalVisible, setInviteModalVisible] = useState(false); // 👈 STATE MODAL MỜI
    const isCurrentUserOwner = String(currentServer.owner?.id ?? currentServer.ownerId) === String(currentUser.id);
    const [managedMember, setManagedMember] = useState(null);
    const [renameOpen, setRenameOpen] = useState(false);
    const [nameDraft, setNameDraft] = useState('');
    const [renameError, setRenameError] = useState('');
    const [renaming, setRenaming] = useState(false);
    const renamePending = useRef(false);
    const profileMounted = useRef(false);
    const profileRequest = useRef(0);
    const invitePermissionOverrides = useRef(new Map());
    useEffect(() => { profileMounted.current = true; return () => { profileMounted.current = false; profileRequest.current += 1; }; }, []);
    const currentMembership = members.find(member => String(member.id) === String(currentUser.id));
    const isCurrentUserAdmin = currentMembership?.role === 'ADMIN';
    const canCreateInviteLink = isCurrentUserOwner || (currentMembership?.canCreateInviteLink ?? isCurrentUserAdmin);
    const [permissionPending, setPermissionPending] = useState(false);
    const permissionLock = useRef(false);

    useEffect(() => {
        const socket = new SockJS(SOCKET_URL);
        const client = Stomp.over(socket);
        client.debug = null;
        client.connect({}, () => {
            if (!profileMounted.current) { client.disconnect(); return; }
            client.subscribe('/topic/status', message => {
                if (!profileMounted.current) return;
                const presence = JSON.parse(message.body);
                setMembers(previous => previous.map(member => String(member.id) === String(presence.id)
                    ? { ...member, status: presence.status }
                    : member));
            });
            client.subscribe(`/topic/server.permissions.${currentUser.id}`, message => {
                const event = JSON.parse(message.body);
                if (profileMounted.current && String(event.serverId) === String(currentServer.id)) {
                    invitePermissionOverrides.current.set(String(currentUser.id), { allowed: event.canCreateInviteLink === true, receivedAt: Date.now() });
                    setMembers(previous => previous.map(member => String(member.id) === String(currentUser.id) ? { ...member, canCreateInviteLink: event.canCreateInviteLink === true } : member));
                }
            });
        });
        return () => {
            if (client.connected) client.disconnect();
            else socket.close();
        };
    }, []);

    // --- LOGIC TẢI LẠI THÀNH VIÊN SAU KHI MỜI/XÓA ---
    const reloadMembers = useCallback(async () => {
        const requestId = ++profileRequest.current;
        const requestStartedAt = Date.now();
        try {
            const serverId = currentServer.id;

            // 🔥 GỌI API THỰC TẾ ĐỂ LẤY SERVER OBJECT (Có danh sách members mới nhất)
            // Yêu cầu: Bạn phải có hàm UserService.getServerById() và Backend API GET /api/servers/{id}
            const [serverData, memberData] = await Promise.all([
                UserService.getServerById(serverId),
                UserService.getServerMemberDetails(serverId)
            ]);
            if (!profileMounted.current || requestId !== profileRequest.current) return;
            if (Array.isArray(memberData)) setMembers(uniqueMembers(memberData).map(member => {
                const override = invitePermissionOverrides.current.get(String(member.id));
                return override && override.receivedAt >= requestStartedAt ? { ...member, canCreateInviteLink: override.allowed } : member;
            }));
            if (serverData) setCurrentServer(serverData);
        } catch (e) {
            console.error("❌ Lỗi tải lại thành viên khi focus:", e);
            // Alert.alert("Lỗi tải", "Không thể cập nhật danh sách nhóm."); 
        }
    }, [currentServer.id]);

    // --- CHỨC NĂNG 1: SAO CHÉP LINK MỜI ---
    const handleCopyInviteLink = async () => {
        if (!canCreateInviteLink) return notify('Chưa được cấp quyền', 'Chủ nhóm cần cấp quyền tạo link mời cho bạn.', { type: 'error' });

        try {
            const inviteCode = await UserService.getInviteLink(currentServer.id);
            if (inviteCode) {
                await Clipboard.setStringAsync(inviteCode);
                notify("Đã sao chép link mời", 'Gửi link này cho bạn bè để họ tham gia máy chủ.', { type: 'success' });
            } else {
                notify("Lỗi", "Không thể lấy link mời.");
            }
        } catch (e) {
            notify("Lỗi", "Không thể lấy link mời.");
        }
    };

    // --- CHỨC NĂNG 2: ĐỔI ICON SERVER (UPLOAD) ---
    const handleEditIcon = async () => {
        if (!isCurrentUserOwner) return; // Chỉ chủ nhóm mới được đổi

        try {
            // 1. Xin quyền và Chọn ảnh
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') return showNotice("Lỗi", "Cần cấp quyền truy cập ảnh!");

            let result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: 'Images', allowsEditing: true, aspect: [1, 1], quality: 0.7,
            });

            if (result.canceled) return;

            setIsUploading(true);

            // 2. Upload ảnh lên Server và nhận đường dẫn
            const serverPath = await UserService.uploadImage(result.assets[0].uri);

            if (serverPath) {
                // 3. GỌI API CẬP NHẬT ĐỂ LƯU ĐƯỜNG DẪN MỚI VÀO DATABASE
                const updatedServer = await UserService.updateServerInfo(
                    currentServer.id,
                    { iconUrl: serverPath } // Truyền data cần cập nhật
                );

                // 4. Cập nhật State với Cache Busting
                const newIconUrlWithCacheBust = `${serverPath}?t=${new Date().getTime()}`;

                // Cập nhật currentServer với icon mới (để giao diện thay đổi ngay)
                setCurrentServer(prev => ({
                    ...prev,
                    iconUrl: newIconUrlWithCacheBust,
                }));

                showNotice("Thành công", "Đã cập nhật Icon nhóm.");
            } else {
                showNotice("Lỗi", "Upload ảnh thất bại (Server trả về null).");
            }
        } catch (error) {
            console.error("Lỗi đổi icon:", error);
            // Hiển thị lỗi từ Backend nếu có (ví dụ: "Cập nhật server thất bại.")
            const errorMessage = error.response?.data || "Có lỗi xảy ra khi đổi Icon.";
            showNotice("Lỗi", errorMessage.toString());
        } finally {
            setIsUploading(false);
        }
    };

    // --- CHỨC NĂNG 3: MỜI THÀNH VIÊN (Mở modal cục bộ) ---
    const handleInviteMember = () => {
        setInviteModalVisible(true); // 👈 Dùng state cục bộ
    };
    useFocusEffect(
        useCallback(() => {
            // Hàm này sẽ chạy mỗi khi màn hình được mở (focus)
            reloadMembers();

            return () => {
                // Cleanup function (không cần thiết ở đây)
            };
        }, [reloadMembers])
    );
    // --- CHỨC NĂNG 4: XÓA THÀNH VIÊN ---
    const handleDeleteMember = (memberId, username) => {
        // Chủ nhóm không thể tự xóa mình
        if (String(memberId) === String(currentUser.id)) {
            return showNotice("Lỗi", "Không thể xóa chính bạn khỏi nhóm.");
        }

        confirmAction('Xóa thành viên', `Bạn có chắc chắn muốn xóa ${username} khỏi nhóm?`, async () => {
                        try {
                            // 👇 GỌI API THỰC TẾ
                            const message = await UserService.deleteMember(currentServer.id, memberId);
                            // Cập nhật State để loại bỏ thành viên ngay lập tức
                            await reloadMembers();
                            // Nếu cần, bạn có thể gọi reloadMembers() ở đây
                        } catch (e) {
                            notify("Lỗi", e.toString());
                        }
        });
    };

    const handleChangeRole = (member) => {
        const nextRole = member.role === 'ADMIN' ? 'MEMBER' : 'ADMIN';
        confirmAction('Phân quyền thành viên', `Đổi ${member.username} thành ${nextRole === 'ADMIN' ? 'quản trị viên' : 'thành viên'}?`, async () => {
                try {
                    await UserService.updateServerMemberRole(currentServer.id, member.id, nextRole);
                    await reloadMembers();
                } catch (error) {
                    notify('Lỗi', String(error.response?.data || error));
                }
        });
    };
    const handleInvitePermission = async member => {
        if (!isCurrentUserOwner || permissionLock.current) return;
        const allowed = !member.canCreateInviteLink;
        permissionLock.current = true; setPermissionPending(true);
        try {
            await UserService.updateServerInvitePermission(currentServer.id, member.id, allowed);
            if (profileMounted.current) setMembers(previous => previous.map(item => String(item.id) === String(member.id) ? { ...item, canCreateInviteLink: allowed } : item));
            await reloadMembers();
            if (!profileMounted.current) return;
            setManagedMember(null);
            notify(allowed ? 'Đã cấp quyền tạo link mời' : 'Đã thu hồi quyền tạo link mời', member.username, { type: 'success' });
        } catch (error) {
            if (profileMounted.current) notify('Không thể cập nhật quyền', getApiErrorMessage(error,
                'Máy chủ chưa thể lưu quyền tạo link mời. Vui lòng thử lại.', {
                    404: 'Không tìm thấy API cấp quyền hoặc thành viên. Khởi động lại backend với mã nguồn mới, tải lại danh sách thành viên rồi thử lại.',
                    405: 'Backend đang chạy chưa hỗ trợ cập nhật quyền. Khởi động lại backend với mã nguồn mới rồi thử lại.',
                }), { type: 'error' });
        } finally { permissionLock.current = false; if (profileMounted.current) setPermissionPending(false); }
    };

    // --- CHỨC NĂNG 5: CHỈNH SỬA TÊN NHÓM ---
    const handleEditName = () => {
        if (!isCurrentUserOwner) return;
        setNameDraft(currentServer.name || '');
        setRenameError('');
        setRenameOpen(true);
    };
    const saveServerName = async () => {
        if (!isCurrentUserOwner || renamePending.current) return;
        const name = nameDraft.trim();
        if (!name) { setRenameError('Tên nhóm không được để trống.'); return; }
        renamePending.current = true;
        const requestId = ++profileRequest.current;
        setRenaming(true); setRenameError('');
        try {
            const updated = await UserService.updateServerInfo(currentServer.id, { name });
            if (!profileMounted.current || requestId !== profileRequest.current) return;
            setCurrentServer(previous => ({ ...previous, name: updated.name }));
            setRenameOpen(false);
        } catch (error) {
            if (profileMounted.current) setRenameError(String(error.response?.data || error || 'Không thể đổi tên nhóm.'));
        } finally { renamePending.current = false; if (profileMounted.current) setRenaming(false); }
    };

    return (
        <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Quay lại từ hồ sơ nhóm">
                    <Ionicons name="arrow-back" size={24} color="#fff" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Hồ sơ nhóm</Text>
            </View>

            <ScrollView style={styles.content} contentContainerStyle={styles.contentInner}>

                {/* 1. THÔNG TIN CHUNG (AVATAR & TÊN) */}
                <View style={styles.profileSection}>
                    <TouchableOpacity onPress={handleEditIcon} disabled={!isCurrentUserOwner || isUploading}>
                        <View style={styles.avatarWrapper}>
                            {isUploading ? (
                                <ActivityIndicator size="large" color="white" style={{ width: 100, height: 100, borderRadius: 50, backgroundColor: '#36393f' }} />
                            ) : (
                                <Avatar uri={currentServer.iconUrl} name={currentServer.name} size={100} />
                            )}
                            {isCurrentUserOwner && (
                                <View style={styles.cameraIcon}>
                                    <Ionicons name="create" size={20} color="white" />
                                </View>
                            )}
                        </View>
                    </TouchableOpacity>

                    <TouchableOpacity onPress={handleEditName} disabled={!isCurrentUserOwner} accessibilityRole="button" accessibilityLabel="Đổi tên nhóm">
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Text style={styles.serverName}>{currentServer.name}</Text>
                            {isCurrentUserOwner && <Ionicons name="pencil" size={16} color="#b9bbbe" style={{ marginLeft: 8 }} />}
                        </View>
                    </TouchableOpacity>

                    <Text style={styles.ownerText}>Chủ nhóm: {currentServer.owner?.username || 'Không xác định'}</Text>
                </View>

                {/* 2. CHỨC NĂNG CHÍNH */}
                <View style={styles.buttonGroup}>
                    {/* Chủ nhóm và thành viên được cấp quyền có thể lấy link mời. */}
                    {canCreateInviteLink && (
                        <TouchableOpacity style={[styles.actionButton, { backgroundColor: '#5865F2' }]} onPress={handleCopyInviteLink}>
                            <Ionicons name="link-outline" size={20} color="white" style={{ marginRight: 10 }} />
                            <Text style={styles.actionButtonText}>SAO CHÉP LINK MỜI</Text>
                        </TouchableOpacity>
                    )}
                    {(isCurrentUserOwner || isCurrentUserAdmin) && <TouchableOpacity style={[styles.actionButton, { backgroundColor: '#3ba55d' }]} onPress={handleInviteMember}>
                            <Ionicons name="person-add-outline" size={20} color="white" style={{ marginRight: 10 }} />
                            <Text style={styles.actionButtonText}>MỜI THÀNH VIÊN</Text>
                        </TouchableOpacity>}

                </View>

                {/* 3. DANH SÁCH THÀNH VIÊN */}
                <Text style={styles.memberListTitle}>Thành viên ({members.length})</Text>
                <View style={styles.memberListContainer}>
                    {members.map(member => (
                        <MemberItem
                            key={member.id}
                            member={member}
                            isCurrentUserOwner={isCurrentUserOwner}
                            isCurrentUserAdmin={isCurrentUserAdmin}
                            ownerId={currentServer.owner?.id ?? currentServer.ownerId}
                            currentUserId={currentUser.id}
                            onManage={setManagedMember}
                        />
                    ))}
                </View>


                {!isCurrentUserOwner && (
                    <TouchableOpacity
                        style={styles.leaveServerButton}
                        onPress={handleLeaveServer}
                        disabled={isLeavingServer}
                    >
                        <Ionicons name="log-out-outline" size={20} color="#ed4245" style={{ marginRight: 10 }} />
                        <Text style={styles.leaveServerButtonText}>RỜI KHỎI MÁY CHỦ</Text>
                    </TouchableOpacity>
                )}
                {isCurrentUserOwner && (
                    <TouchableOpacity style={styles.deleteServerButton} onPress={handleDeleteServer} disabled={isLeavingServer}>
                        <Ionicons name="trash-outline" size={20} color="#ed4245" style={{ marginRight: 10 }} />
                        <Text style={styles.deleteServerButtonText}>GIẢI TÁN NHÓM</Text>
                    </TouchableOpacity>
                )}
            </ScrollView>
            <Modal visible={renameOpen} transparent animationType="fade" onRequestClose={() => !renaming && setRenameOpen(false)}>
                <View style={styles.modalBackdrop}><View style={styles.modalCard}>
                    <Text style={styles.modalTitle}>Đổi tên nhóm</Text>
                    <TextInput value={nameDraft} onChangeText={setNameDraft} maxLength={100} editable={!renaming} autoFocus style={styles.nameInput} accessibilityLabel="Tên nhóm mới" placeholderTextColor="#8e9297" onSubmitEditing={saveServerName} />
                    {!!renameError && <Text style={styles.formError} accessibilityRole="alert">{renameError}</Text>}
                    <View style={styles.modalActions}>
                        <TouchableOpacity style={styles.modalButton} disabled={renaming} onPress={() => setRenameOpen(false)} accessibilityRole="button" accessibilityLabel="Hủy đổi tên nhóm"><Text style={styles.modalButtonText}>Hủy</Text></TouchableOpacity>
                        <TouchableOpacity style={[styles.modalButton, styles.saveButton]} disabled={renaming} onPress={saveServerName} accessibilityRole="button" accessibilityLabel="Lưu tên nhóm">{renaming ? <ActivityIndicator color="#fff" /> : <Text style={styles.modalButtonText}>Lưu thay đổi</Text>}</TouchableOpacity>
                    </View>
                </View></View>
            </Modal>
            <Modal visible={!!managedMember} transparent animationType="fade" onRequestClose={() => !permissionPending && setManagedMember(null)}>
                <View style={styles.modalBackdrop}>
                    <TouchableOpacity disabled={permissionPending} style={StyleSheet.absoluteFillObject} onPress={() => setManagedMember(null)} accessibilityRole="button" accessibilityLabel="Đóng quản lý thành viên" />
                    <View style={styles.modalCard}>
                        <Text style={styles.modalTitle}>{managedMember?.username}</Text>
                        {isCurrentUserOwner && managedMember && <TouchableOpacity style={styles.memberAction} disabled={permissionPending} onPress={() => handleInvitePermission(managedMember)} accessibilityRole="button" accessibilityLabel={managedMember.canCreateInviteLink ? 'Thu hồi quyền tạo link mời' : 'Cấp quyền tạo link mời'}>
                            {permissionPending ? <ActivityIndicator color="#b7c6f5" /> : <Ionicons name={managedMember.canCreateInviteLink ? 'lock-closed-outline' : 'link-outline'} size={20} color="#b7c6f5" />}
                            <Text style={styles.modalButtonText}>{managedMember.canCreateInviteLink ? 'Thu hồi quyền tạo link mời' : 'Cho phép tạo link mời'}</Text>
                        </TouchableOpacity>}
                        {isCurrentUserOwner && managedMember && <TouchableOpacity style={styles.memberAction} disabled={permissionPending} onPress={() => { const member = managedMember; setManagedMember(null); handleChangeRole(member); }} accessibilityRole="button" accessibilityLabel="Đổi vai trò thành viên"><Ionicons name="shield-checkmark-outline" size={20} color="#b7c6f5" /><Text style={styles.modalButtonText}>{managedMember.role === 'ADMIN' ? 'Gỡ quyền quản trị viên' : 'Đặt làm quản trị viên'}</Text></TouchableOpacity>}
                        {managedMember && <TouchableOpacity style={[styles.memberAction, styles.removeAction]} disabled={permissionPending} onPress={() => { const member = managedMember; setManagedMember(null); handleDeleteMember(member.id, member.username); }} accessibilityRole="button" accessibilityLabel="Xóa khỏi nhóm"><Ionicons name="person-remove-outline" size={20} color="#ed4245" /><Text style={styles.formError}>Xóa khỏi nhóm</Text></TouchableOpacity>}
                        <TouchableOpacity style={styles.modalButton} disabled={permissionPending} onPress={() => setManagedMember(null)} accessibilityRole="button" accessibilityLabel="Hủy quản lý thành viên"><Text style={styles.modalButtonText}>Hủy</Text></TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* MODAL MỜI THÀNH VIÊN (Tự quản lý) */}
            <MemberSelectionModal
                serverId={currentServer.id}
                visible={inviteModalVisible}
                onClose={() => setInviteModalVisible(false)}
                onMemberInvited={reloadMembers} // Tải lại danh sách thành viên sau khi mời thành công
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#2f3136' },
    header: { flexDirection: 'row', alignItems: 'center', padding: 15, borderBottomWidth: 1, borderBottomColor: '#202225', backgroundColor: '#36393f' },
    backButton: { marginRight: 15 },
    headerTitle: { color: 'white', fontSize: 18, fontWeight: 'bold' },
    content: { flex: 1 },
    contentInner: { padding: 20, width: '100%', maxWidth: 960, alignSelf: 'center' },
    manageButton: { width: 36, height: 36, borderRadius: 8, backgroundColor: '#2b2d31', alignItems: 'center', justifyContent: 'center', marginLeft: 10 },
    modalBackdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.7)' },
    modalCard: { width: '100%', maxWidth: 420, alignSelf: 'center', backgroundColor: '#2f3136', borderRadius: 12, padding: 20, gap: 14 },
    modalTitle: { fontSize: 19, color: '#fff', fontWeight: '700' }, nameInput: { backgroundColor: '#202225', color: '#fff', padding: 12, borderRadius: 6, fontSize: 16 },
    modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }, modalButton: { minHeight: 42, paddingHorizontal: 16, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: '#40444b' },
    modalButtonText: { color: '#dcddde', fontSize: 14 }, saveButton: { backgroundColor: '#5865F2' }, formError: { color: '#ff7478', fontSize: 13 },
    memberAction: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 8, backgroundColor: '#383a40' }, removeAction: { backgroundColor: 'rgba(237,66,69,0.12)' },
    profileSection: { alignItems: 'center', paddingVertical: 20, marginBottom: 20, backgroundColor: '#36393f', borderRadius: 8 },
    avatarWrapper: { position: 'relative', marginBottom: 15 },
    cameraIcon: { position: 'absolute', bottom: 0, right: 0, backgroundColor: '#5865F2', borderRadius: 15, width: 30, height: 30, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: '#36393f' },
    serverName: { color: 'white', fontSize: 24, fontWeight: 'bold', marginBottom: 5 },
    ownerText: { color: '#b9bbbe', fontSize: 14 },
    buttonGroup: { marginBottom: 20 },
    actionButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 12, borderRadius: 5, marginBottom: 10 },
    actionButtonText: { color: 'white', fontWeight: 'bold', fontSize: 16 },
    memberListTitle: { color: '#b9bbbe', fontSize: 14, fontWeight: 'bold', marginBottom: 10, paddingHorizontal: 10 },
    memberListContainer: { backgroundColor: '#36393f', borderRadius: 8, padding: 10 },
    memberRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#2f3136' },
    memberInfo: { flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0 },
    memberName: { color: 'white', fontSize: 16, fontWeight: '500' },
    memberRole: { color: '#5865F2', fontSize: 10, marginLeft: 8, fontWeight: 'bold' },
    memberMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 3, rowGap: 4 },
    inviteBadge: { color: '#a9d7dc', fontSize: 9, marginLeft: 8, fontWeight: '600' },
    presenceDot: { width: 7, height: 7, borderRadius: 4, marginRight: 4 },
    onlineDot: { backgroundColor: '#3ba55d' },
    offlineDot: { backgroundColor: '#747f8d' },
    memberStatus: { color: '#b9bbbe', fontSize: 11 },
    roleButton: { padding: 8, marginRight: 4 },
    deleteButton: { padding: 5, backgroundColor: 'rgba(237, 66, 69, 0.2)', borderRadius: 5 },
    leaveServerButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 15,
        backgroundColor: '#36393f',
        borderRadius: 5,
        marginTop: 30,
        marginBottom: 40, // Khoảng cách để không bị dính đáy
        borderWidth: 1,
        borderColor: '#ed4245',
    },
    leaveServerButtonText: {
        color: '#ed4245',
        fontWeight: 'bold',
        fontSize: 14,
    },
    deleteServerButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 15,
        backgroundColor: 'rgba(237, 66, 69, 0.1)',
        borderRadius: 5,
        marginTop: 30,
        marginBottom: 40,
        borderWidth: 1,
        borderColor: '#ed4245',
    },
    deleteServerButtonText: {
        color: '#ed4245',
        fontWeight: 'bold',
        fontSize: 14,
    },
});
