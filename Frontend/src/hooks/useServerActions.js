import { useRef, useState } from 'react';
import { Alert, DeviceEventEmitter, Platform } from 'react-native';
import UserService from '../services/UserService';
import { notify } from '../utils/notifications';

// Dùng chung thao tác rời/giải tán cho menu máy chủ và trang hồ sơ nhóm.
export default function useServerActions({ server, navigation, returnToMain = true }) {
    const [isLeavingServer, setIsLeavingServer] = useState(false);
    const busy = useRef(false);

    const performAction = async (removeServer) => {
        if (!server || busy.current) return;
        busy.current = true;
        setIsLeavingServer(true);
        try {
            if (removeServer) await UserService.deleteServer(server.id);
            else await UserService.leaveServer(server.id);
            if (String(global.activeVoiceSession?.serverId) === String(server.id)) global.activeVoiceSession.leave?.();
            DeviceEventEmitter.emit('NagomiServerLeft', { serverId: server.id });
            if (removeServer) notify('Thành công', 'Nhóm đã được giải tán.');
            if (returnToMain) {
                if (navigation.popTo) navigation.popTo('Main');
                else navigation.navigate('Main');
            }
        } catch (error) {
            const raw = error?.response?.data || error?.message || String(error);
            const detail = raw === 'OWNER_CANNOT_LEAVE'
                ? 'Chủ máy chủ cần chuyển quyền hoặc giải tán máy chủ trước khi rời.'
                : String(raw);
            notify(removeServer ? 'Không thể giải tán nhóm' : 'Không thể rời máy chủ', detail);
        } finally {
            busy.current = false;
            setIsLeavingServer(false);
        }
    };

    const handleLeaveServer = () => {
        if (!server || busy.current) return;
        const message = 'Bạn có chắc chắn muốn rời khỏi ' + server.name + '?';
        if (Platform.OS === 'web') {
            if (globalThis.confirm(message)) return performAction(false);
        } else {
            Alert.alert('Rời khỏi máy chủ', message, [
                { text: 'Hủy', style: 'cancel' },
                { text: 'Rời máy chủ', style: 'destructive', onPress: () => performAction(false) },
            ]);
        }
    };

    const handleDeleteServer = () => {
        if (!server || busy.current) return;
        const message = `Hành động này không thể hoàn tác. Bạn có chắc chắn muốn xóa nhóm "${server.name}"?`;
        if (Platform.OS === 'web') {
            if (globalThis.confirm(message)) return performAction(true);
        } else {
            Alert.alert('Giải tán nhóm', message, [
                { text: 'Hủy', style: 'cancel' },
                { text: 'XÓA NHÓM', style: 'destructive', onPress: () => performAction(true) },
            ]);
        }
    };

    return { isLeavingServer, handleLeaveServer, handleDeleteServer };
}
