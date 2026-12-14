import { notify as showNotice } from '../utils/notifications';
import { createAudioPlayer, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import useConversationMessages from '../hooks/useConversationMessages';
import MessageFinder from '../components/MessageFinder';
import MessageContextMenu from '../components/MessageContextMenu';
import { chatPreview, insertMention, mentionAt, messageParts } from '../utils/chatActivity';
import {
    Alert,
    DeviceEventEmitter,
    ActivityIndicator,
    FlatList,
    Image,
    KeyboardAvoidingView,
    Keyboard,
    LayoutAnimation,
    Modal,
    Platform, StyleSheet, Text,
    ScrollView, TextInput, TouchableOpacity,
    UIManager, useWindowDimensions,
    View
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import UserService from '../services/UserService';
import Avatar from '../components/Avatar';
import ForwardMessageModal from '../components/ForwardMessageModal';
import EmojiPicker from '../components/EmojiPicker';
import { ChatWallpaper, WallpaperSettings, useChatWallpaper } from '../components/ChatWallpaper';
import { BASE_URL_IMG } from '../utils/constants';
// Kích hoạt LayoutAnimation cho Android
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
}
const formatDuration = (seconds) => {
    if (!seconds) return "00:00";
    const min = Math.floor(seconds / 60);
    const sec = Math.floor(seconds % 60);
    return `${min < 10 ? '0' + min : min}:${sec < 10 ? '0' + sec : sec}`;
};
const formatMessageDate = (timestamp) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now - date;
    const diffDays = diffMs / (1000 * 60 * 60 * 24);

    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    if (diffDays < 1 && now.getDate() === date.getDate()) {
        return timeStr; // Hôm nay: "10:30"
    } else if (diffDays < 7) {
        // Trong tuần: "Th 2 10:30"
        const days = ['CN', 'Th 2', 'Th 3', 'Th 4', 'Th 5', 'Th 6', 'Th 7'];
        return `${days[date.getDay()]} ${timeStr}`;
    } else {
        // Lâu hơn: "01/12 10:30"
        return `${date.getDate()}/${date.getMonth() + 1} ${timeStr}`;
    }
};
const shouldShowTimestamp = (currentMsg, prevMsg) => {
    if (!prevMsg) return false;
    const currentDate = new Date(currentMsg.timestamp || 0);
    const prevDate = new Date(prevMsg.timestamp || 0);
    const isDifferentDay = currentDate.toDateString() !== prevDate.toDateString();
    if (isDifferentDay) return true;
    const diffMinutes = (currentDate - prevDate) / (1000 * 60);
    return diffMinutes > 10;
};
export default function ChatScreen({ route, navigation }) {
    const { myId, friendId, type, channelId } = route.params;
    return <ChatContent key={`${myId}:${type || 'PRIVATE'}:${channelId ?? friendId}`} route={route} navigation={navigation} />;
}

// Dùng chung logic chat cho màn hình riêng và khung chat nhúng trong MainLayout.
export function ChatContent({ route, navigation, embedded = false, friendStatus = 'OFFLINE', onOpenServerInfo, onToggleMembers, membersVisible = false, readEnabled = true }) {
    const { myId, friendId, friendUsername, friendAvatarUrl, type, channelId, channelName } = route.params;
    const isChannelMode = type === 'CHANNEL';
    const { width, height } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const wallpaper = useChatWallpaper({ myId, channelId, friendId, isChannelMode });
    const isWideLayout = !embedded && width >= 1000;
    const conversationName = isChannelMode ? (channelName || friendUsername || 'Kênh trò chuyện') : (friendUsername || 'Tin nhắn');
    const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
    const [messageActions, setMessageActions] = useState([]);
    const [messageActionsTitle, setMessageActionsTitle] = useState('');
    const [contextPoint, setContextPoint] = useState(null);
    const [webContextMenu, setWebContextMenu] = useState(null);
    const [isRecordingBusy, setIsRecordingBusy] = useState(false);

    const [recording, setRecording] = useState(null);
    const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
    const [isRecording, setIsRecording] = useState(false);
    const [recordingDuration, setRecordingDuration] = useState(0);
    const timerRef = useRef(null); // Để lưu interval đếm giờ


    const [sound, setSound] = useState(null);
    const [currentPlayingId, setCurrentPlayingId] = useState(null);
    const [isPlaying, setIsPlaying] = useState(false);

    const [input, setInput] = useState('');
    const [emojiOpen, setEmojiOpen] = useState(false);
    const inputRef = useRef(null);
    const inputSelection = useRef({ start: 0, end: 0 });
    const [forcedSelection, setForcedSelection] = useState(undefined);
    const deletingMessages = useRef(new Set());
    const [inputHeight, setInputHeight] = useState(44);
    const [isUploading, setIsUploading] = useState(false);

    const [modalVisible, setModalVisible] = useState(false);
    const [selectedImage, setSelectedImage] = useState(null);

    const [selectedMessageId, setSelectedMessageId] = useState(null);
    const [replyToMessage, setReplyToMessage] = useState(null);
    const [forwardMessage, setForwardMessage] = useState(null);
    const messagePreview = chatPreview;
    const messageAuthor = message => String(message?.senderId ?? message?.sender?.id) === String(myId) ? 'Bạn' : message?.sender?.username || friendUsername || 'Thành viên';
    const [editingMessage, setEditingMessage] = useState(null);
    const [editDraft, setEditDraft] = useState('');
    const [searchOpen, setSearchOpen] = useState(false);
    const [pinsOpen, setPinsOpen] = useState(false);
    const [mentionMembers, setMentionMembers] = useState([]);
    const [mentionRange, setMentionRange] = useState(null);
    const [sending, setSending] = useState(false);
    const sendingRef = useRef(false);
    const [highlightedMessage, setHighlightedMessage] = useState(null);
    const [myIdentity, setMyIdentity] = useState({ username: route.params.myUsername || 'Bạn', avatarUrl: route.params.myAvatarUrl });
    const [profileOpen, setProfileOpen] = useState(false);
    const [profileData, setProfileData] = useState(null);
    const [profileLoading, setProfileLoading] = useState(false);
    const [profileError, setProfileError] = useState('');
    const profileRequest = useRef(0);
    const focused = useIsFocused();
    const conversationType = isChannelMode ? 'CHANNEL' : 'PRIVATE';
    const conversationTarget = isChannelMode ? channelId : friendId;
    const chat = useConversationMessages({ myId, type: conversationType, target: conversationTarget,
        focused: focused && readEnabled && !searchOpen && !pinsOpen && !modalVisible && !forwardMessage && !profileOpen,
        onDelete: id => {
            setReplyToMessage(previous => String(previous?.id) === String(id) ? null : previous);
            setForwardMessage(previous => String(previous?.id) === String(id) ? null : previous);
            setEditingMessage(previous => String(previous?.id) === String(id) ? null : previous);
            setWebContextMenu(previous => String(previous?.message?.id) === String(id) ? null : previous);
        },
    });
    const { messages } = chat;
    useEffect(() => { setWebContextMenu(null); }, [conversationType, conversationTarget, focused, readEnabled]);
    useEffect(() => {
        if (!isChannelMode) return undefined;
        let active = true;
        UserService.getMentionMembers(channelId).then(rows => { if (active) setMentionMembers(rows); }).catch(() => {});
        return () => { active = false; };
    }, [channelId, isChannelMode]);


    const isMounted = useRef(false);
    const flatListRef = useRef(null);
    const [viewabilityConfig] = useState({ itemVisiblePercentThreshold: 60, minimumViewTime: 500 });

    const [menuOpen, setMenuOpen] = useState(false);

    const closeProfile = () => {
        profileRequest.current += 1;
        setProfileOpen(false);
        setProfileLoading(false);
    };

    const loadProfile = async () => {
        if (!isMounted.current) return;
        const requestId = ++profileRequest.current;
        setProfileLoading(true);
        setProfileError('');
        setProfileData(null);
        try {
            const data = await UserService.getProfileDetail(myId, friendId);
            if (isMounted.current && requestId === profileRequest.current) setProfileData(data);
        } catch (_) {
            if (isMounted.current && requestId === profileRequest.current) setProfileError('Không thể tải hồ sơ. Vui lòng thử lại.');
        } finally {
            if (isMounted.current && requestId === profileRequest.current) setProfileLoading(false);
        }
    };

    const toggleProfile = () => {
        if (profileOpen) closeProfile();
        else {
            setProfileOpen(true);
            loadProfile();
        }
    };

    useEffect(() => { if (!input.length) setInputHeight(44); }, [input.length]);

    useEffect(() => {
        if (Platform.OS === 'web') return undefined;
        const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setIsKeyboardVisible(true));
        const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setIsKeyboardVisible(false));
        return () => { show.remove(); hide.remove(); };
    }, []);

    const startVideoCall = async (callType = 'video') => {
        const notifyCall = (title, message) => Platform.OS === 'web' ? showNotice('Thông báo', `${title}: ${message}`) : showNotice(title, message);
        const client = global.stompClient;
        if (!client?.connected) {
            notifyCall('Chưa kết nối', 'Kết nối chat chưa sẵn sàng. Vui lòng thử lại.');
            return;
        }
        if (global.activeVideoCall || global.inVoiceChannel) {
            notifyCall('Đang bận', 'Hãy kết thúc cuộc gọi hoặc rời kênh thoại trước khi gọi.');
            return;
        }
        const myUsername = route.params?.myUsername || await AsyncStorage.getItem('username');
        if (!isMounted.current) return;
        if (!client.connected || global.activeVideoCall || global.inVoiceChannel) {
            notifyCall('Không thể gọi', 'Kết nối đã thay đổi hoặc bạn đang có cuộc gọi khác. Vui lòng thử lại.');
            return;
        }
        global.activeVideoCall = { friendId, status: 'calling' };
        navigation.navigate('VideoCall', {
            callType,
            myId,
            myUsername,
            myAvatarUrl: myIdentity.avatarUrl,
            friendId,
            friendUsername,
            friendAvatarUrl,
            isCaller: true,
        });
    };

    useEffect(() => {
        isMounted.current = true;
        if (!embedded) navigation.setOptions({ headerShown: false });
        AsyncStorage.multiGet(['username', 'avatarUrl']).then(entries => {
            if (!isMounted.current) return;
            const values = Object.fromEntries(entries);
            setMyIdentity({ username: values.username || route.params.myUsername || 'Bạn', avatarUrl: values.avatarUrl || route.params.myAvatarUrl });
        }).catch(() => {});

        // Cleanup khi thoát màn hình
        return () => {
            isMounted.current = false;
            stopTimer();
            try {
                if (audioRecorder.isRecording) {
                    audioRecorder.stop().catch(() => {});
                    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
                }
            } catch (_) { /* Bộ ghi âm có thể đã được hook giải phóng. */ }
        };
    }, []);
    // Giải phóng trình phát hiện tại khi đổi tin nhắn hoặc thoát màn hình.
    useEffect(() => () => { sound?.remove(); }, [sound]);
    // useEffect(() => {
    //     if (messages.length > 0) {
    //         setTimeout(() => {
    //             flatListRef.current?.scrollToEnd({ animated: true });
    //         }, 100);
    //     }
    // }, [messages]);
    const appendMessage = message => chat.applyEvent(message);
    const applyMessageEvent = event => chat.applyEvent(event);

    const startTimer = () => {
        setRecordingDuration(0);
        timerRef.current = setInterval(() => {
            setRecordingDuration(prev => prev + 1);
        }, 1000);
    };
    const stopTimer = () => {
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
    };
    const sendMessage = async (content, msgType = 'TEXT', duration = 0) => {
        if (!isMounted.current || sendingRef.current || !content?.trim()) return false;
        sendingRef.current = true; setSending(true);
        try {
            const saved = await UserService.sendChatMessage(conversationType, conversationTarget, {
                content, type: msgType, duration, replyToId: replyToMessage?.id || null,
            });
            if (!isMounted.current) return true;
            if (chat.historical) await chat.latest();
            appendMessage(saved); setReplyToMessage(null);
            if (msgType === 'TEXT') { setInput(current => current === content ? '' : current); setMentionRange(null); }
            flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
            return true;
        } catch (error) {
            if (isMounted.current) showNotice('Không thể gửi', typeof error.response?.data === 'string' ? error.response.data : 'Nội dung vẫn được giữ lại. Hãy thử lại.');
            return false;
        } finally { sendingRef.current = false; if (isMounted.current) setSending(false); }
    };
    const handleCopyMessage = async (content) => {
        // Chỉ copy nội dung là TEXT để tránh lỗi
        if (content) {
            await Clipboard.setStringAsync(content);
            setSelectedMessageId(null);
        }
    };
    const handleLongPress = (item, point = null) => {
        setContextPoint(point);
        Keyboard.dismiss();
        setSelectedMessageId(null);
        const senderId = item.senderId || item.sender?.id;
        const isMine = String(senderId) === String(myId);
        if (Platform.OS === 'web') {
            const actions = [
                { id: 'reply', text: 'Trả lời', icon: 'arrow-undo-outline', shortcut: 'R', onPress: () => { setReplyToMessage(item); inputRef.current?.focus(); } },
                ...(isMine && item.type === 'TEXT' ? [{ id: 'edit', text: 'Chỉnh sửa', icon: 'pencil-outline', shortcut: 'E', onPress: () => { setEditingMessage(item); setEditDraft(item.content); } }] : []),
                { id: 'pin', text: item.pinned ? 'Bỏ ghim tin nhắn' : 'Ghim tin nhắn', icon: 'pin-outline', onPress: () => runMessageAction(() => UserService.toggleMessagePin(item.id, isChannelMode)) },
                { id: 'forward', text: 'Chuyển tiếp', icon: 'arrow-redo-outline', onPress: () => setForwardMessage(item) },
                ...(item.type === 'TEXT' ? [{ id: 'copy', text: 'Sao chép văn bản', icon: 'copy-outline', shortcut: 'copy', onPress: () => handleCopyMessage(item.content) }] : []),
                ...(isMine ? [{ id: 'delete', text: deletingMessages.current.has(String(item.id)) ? 'Đang xóa...' : 'Xóa tin nhắn', icon: 'trash-outline', shortcut: 'Del', disabled: deletingMessages.current.has(String(item.id)), onPress: () => deleteMessage(item) }] : []),
            ];
            setWebContextMenu({ message: item, point, actions });
            return;
        }
        const actions = [{ text: 'Đóng', style: 'cancel' }];
        if (item.type === 'TEXT') actions.unshift({ text: 'Sao chép', onPress: () => handleCopyMessage(item.content) });
        actions.unshift({ text: 'Trả lời', onPress: () => setReplyToMessage(item) });
        actions.unshift({ text: 'Chuyển tiếp', onPress: () => setForwardMessage(item) });
        actions.unshift({ text: 'Thả cảm xúc', onPress: () => chooseReaction(item) });
        actions.unshift({ text: item.pinned ? 'Bỏ ghim' : 'Ghim tin nhắn', onPress: () => runMessageAction(() => UserService.toggleMessagePin(item.id, isChannelMode)) });
        if (isMine && item.type === 'TEXT') actions.unshift({ text: 'Chỉnh sửa', onPress: () => { setEditingMessage(item); setEditDraft(item.content); } });
        if (isMine) actions.unshift({ text: deletingMessages.current.has(String(item.id)) ? 'Đang xóa...' : 'Xóa', disabled: deletingMessages.current.has(String(item.id)), style: 'destructive', onPress: () => deleteMessage(item) });
        setMessageActionsTitle('Tùy chọn tin nhắn');
        setMessageActions(actions);
    };

    const chooseReaction = (message) => {
        setMessageActionsTitle('Thả cảm xúc');
        setMessageActions([
            ...['👍', '❤️', '😂', '😮', '😢', '🎉'].map(emoji => ({ text: emoji, onPress: () => runMessageAction(() => UserService.toggleMessageReaction(message.id, emoji, isChannelMode)) })),
            { text: 'Hủy', style: 'cancel' }
        ]);
    };
    const runMessageAction = async (action) => {
        try {
            const result = await action();
            if (result?.id != null) applyMessageEvent({ action: 'UPDATE', message: result });
        } catch (error) { showNotice('Lỗi', String(error.response?.data || error)); }
    };
    const deleteMessage = (message) => {
        if (String(message.senderId ?? message.sender?.id) !== String(myId) || deletingMessages.current.has(String(message.id))) return;
        const remove = async () => {
            const key = String(message.id);
            if (!isMounted.current || deletingMessages.current.has(key)) return;
            deletingMessages.current.add(key);
            try {
                await UserService.deleteMessage(message.id, isChannelMode);
                if (isMounted.current) applyMessageEvent({ action: 'DELETE', id: message.id });
            } catch (error) {
                if (!isMounted.current) return;
                const detail = String(error.response?.data || 'Không thể xóa tin nhắn. Vui lòng thử lại.');
                if (Platform.OS === 'web') showNotice('Thông báo', detail);
                else showNotice('Không thể xóa', detail);
            } finally {
                deletingMessages.current.delete(key);
            }
        };
        if (Platform.OS === 'web') {
            if (window.confirm('Bạn muốn xóa tin nhắn này? Không thể hoàn tác thao tác này.')) remove();
            return;
        }
        Alert.alert('Xóa tin nhắn', 'Bạn muốn xóa tin nhắn này?', [
            { text: 'Hủy', style: 'cancel' },
            { text: 'Xóa', style: 'destructive', onPress: remove }
        ]);
    };
    const saveEditedMessage = async () => {
        if (!editingMessage || !editDraft.trim()) return;
        try {
            const saved = await UserService.editMessage(editingMessage.id, editDraft.trim(), isChannelMode);
            applyMessageEvent({ action: 'UPDATE', message: saved });
            setEditingMessage(null);
        } catch (error) { showNotice('Lỗi', String(error.response?.data || error)); }
    };
    const readReactions = (raw) => {
        try { return typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {}); }
        catch { return {}; }
    };
    // 1. CHỌN ẢNH TỪ THƯ VIỆN
    const pickImage = async () => {
        try {
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') return showNotice('Thông báo', 'Cần quyền truy cập ảnh!');

            let result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                quality: 0.7,
                allowsMultipleSelection: true,
                selectionLimit: 10,
            });

            if (!result.canceled) {
                const assets = result.assets;
                setIsUploading(true);
                setMenuOpen(false);

                for (let i = 0; i < assets.length; i++) {
                    await handleUpload(assets[i].uri, 'IMAGE');
                }

                setIsUploading(false);
            }
        } catch (error) {
            console.error(error);
            setIsUploading(false);
        }
    };
    // 2. CHỤP ẢNH TỪ CAMERA (MỚI THÊM)
    const takePhoto = async () => {
        try {
            const { status } = await ImagePicker.requestCameraPermissionsAsync();
            if (status !== 'granted') return showNotice('Thông báo', 'Cần quyền Camera!');

            let result = await ImagePicker.launchCameraAsync({
                mediaTypes: ['images'],
                quality: 0.5,
            });

            if (!result.canceled) {
                handleUpload(result.assets[0].uri, 'IMAGE');
            }
        } catch (error) { console.error(error); }
    };
    // 3. CHỌN FILE
    const pickDocument = async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
            if (result.assets && result.assets.length > 0) {
                const file = result.assets[0];
                handleUpload(file.uri, 'FILE', file.mimeType, file.name);
            }
        } catch (err) { console.error(err); }
    };
    const startRecording = async () => {
        if (isRecordingBusy || isRecording) return;
        setIsRecordingBusy(true);
        setMenuOpen(false);
        try {
            // Dừng nhạc nếu đang phát trước khi ghi âm
            if (sound) {
                sound.pause();
                setSound(null);
                setCurrentPlayingId(null);
                setIsPlaying(false);
            }

            const permission = await requestRecordingPermissionsAsync();
            if (!isMounted.current) return;
            if (permission.status === 'granted') {
                await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
                await audioRecorder.prepareToRecordAsync();
                if (!isMounted.current) return;
                audioRecorder.record();
                setRecording(audioRecorder); setIsRecording(true); startTimer();
            } else showNotice('Thông báo', 'Cần quyền Micro');
        } catch (err) { console.error(err); }
        finally { setIsRecordingBusy(false); }
    };

    const stopRecording = async () => {
        if (!recording || isRecordingBusy) return;
        setIsRecordingBusy(true);
        stopTimer();
        try {
            await recording.stop();
            if (recording.uri) await handleUpload(recording.uri, 'VOICE', 'audio/m4a', `voice_${new Date().getTime()}.m4a`, recordingDuration);
        } catch (error) {
            showNotice('Lỗi ghi âm', 'Không thể lưu tin nhắn thoại.');
        } finally {
            stopTimer(); setIsRecording(false); setRecording(null); setRecordingDuration(0);
            setIsRecordingBusy(false);
            await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
        }
    };
    const cancelRecording = async () => {
        if (isRecordingBusy) return;
        setIsRecordingBusy(true);
        stopTimer();
        try {
            if (recording) await recording.stop();
        } finally {
            setIsRecording(false); setRecordingDuration(0); setRecording(null); setIsRecordingBusy(false);
            await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
        }
    };
    const playSound = async (uri, messageId) => {
        try {
            // 1. Nếu bấm vào chính tin nhắn đang phát -> Toggle Pause/Resume
            if (currentPlayingId === messageId) {
                if (isPlaying) {
                    sound.pause();
                    setIsPlaying(false);
                } else {
                    sound.play();
                    setIsPlaying(true);
                }
                return;
            }

            // 2. Nếu bấm vào tin nhắn KHÁC -> Dừng tin cũ trước
            if (sound) {
                // Dừng và Gỡ bỏ an toàn
                try {
                    sound.pause();
                } catch (e) { console.log("Lỗi unload sound cũ (không sao):", e); }

                setSound(null);
                setCurrentPlayingId(null);
                setIsPlaying(false);
            }

            // 3. Thiết lập chế độ âm thanh (Quan trọng cho iOS)
            await setAudioModeAsync({
                allowsRecording: false,
                playsInSilentMode: true, // Để nghe được kể cả khi để chế độ im lặng
            });

            // 4. Tạo và phát âm thanh mới
            const newSound = createAudioPlayer({ uri: uri.startsWith('http') ? uri : BASE_URL_IMG + uri });

            setSound(newSound);
            setCurrentPlayingId(messageId);
            setIsPlaying(true);

            // 5. Tự động reset khi phát xong
            newSound.addListener('playbackStatusUpdate', (status) => {
                if (status.didJustFinish) {
                    setIsPlaying(false);
                    setCurrentPlayingId(null);
                    setSound(null);
                }
            });
            newSound.play();

        } catch (error) {
            console.error("Lỗi phát nhạc:", error);
            showNotice("Lỗi", "Không thể phát tin nhắn này.");
            // Reset trạng thái nếu lỗi
            setIsPlaying(false);
            setCurrentPlayingId(null);
            setSound(null);
        }
    };
    // Hàm Upload chung
    const handleUpload = async (uri, typeMsg, fileType = null, fileName = null, duration = 0) => {
        setIsUploading(true);
        const serverPath = await UserService.uploadFile(uri, fileType, fileName);
        if (!isMounted.current) return;
        setIsUploading(false);
        if (serverPath) await sendMessage(serverPath, typeMsg, duration);
        else showNotice('Thông báo', "Lỗi upload file");
    };
    const toggleMenu = () => {
        if (!menuOpen) Keyboard.dismiss();
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setMenuOpen(!menuOpen);
    };
    const handleMessagePress = (id) => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setSelectedMessageId(selectedMessageId === id ? null : id); // Toggle
    };
    const renderMessage = ({ item, index }) => {
        const senderId = item.senderId || (item.sender ? item.sender.id : null);
        const senderName = item.sender ? item.sender.username : "";
        const isMyMessage = Number(senderId) === Number(myId);

        const isImage = item.type === 'IMAGE';
        const isFile = item.type === 'FILE';
        const isVoice = item.type === 'VOICE';

        // 👇 THAY ĐỔI QUAN TRỌNG: Lấy tin nhắn CŨ hơn (nằm ở index + 1)
        const olderItem = (embedded ? visibleMessages : messages)[index + 1];

        // So sánh item (tin mới hơn) với olderItem (tin cũ hơn)
        const showTimestamp = embedded
            ? !olderItem || new Date(item.timestamp).toDateString() !== new Date(olderItem.timestamp).toDateString()
            : shouldShowTimestamp(item, olderItem);
        const authorName = isMyMessage ? myIdentity.username : (isChannelMode ? senderName : friendUsername);
        const authorAvatar = isMyMessage ? myIdentity.avatarUrl : (isChannelMode ? item.sender?.avatarUrl : friendAvatarUrl);
        const messageDate = new Date(item.timestamp);
        const isToday = messageDate.toDateString() === new Date().toDateString();
        const messageTime = messageDate.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        const isSelected = selectedMessageId === item.id;
        const reactions = readReactions(item.reactions);
        const replyTarget = item.replyToId ? messages.find(message => String(message.id) === String(item.replyToId)) : null;
        return (
            <View>
                {showTimestamp && (
                    <View style={[styles.timestampContainer, embedded && styles.embeddedDateDivider]}>
                        {embedded && <View style={styles.embeddedDateLine} />}
                        <Text testID="message-date" style={[styles.timestampText, embedded && styles.embeddedDateLabel]}>{embedded ? (isToday ? 'Hôm nay' : messageDate.toLocaleDateString('vi-VN')) : formatMessageDate(item.timestamp)}</Text>
                        {embedded && <View style={styles.embeddedDateLine} />}
                    </View>
                )}
                <View testID={isMyMessage ? 'message-row-own' : 'message-row-peer'} {...(Platform.OS === 'web' ? { onContextMenu: event => {
                    event.preventDefault(); event.stopPropagation();
                    handleLongPress(item, { x: event.nativeEvent?.clientX ?? event.clientX ?? 16, y: event.nativeEvent?.clientY ?? event.clientY ?? 16 });
                } } : {})} style={[highlightedMessage === String(item.id) && { backgroundColor: 'rgba(250,190,60,0.15)' }, styles.msgRow, embedded ? [styles.embeddedMessageRow, isMyMessage && styles.embeddedOwnMessageRow] : isMyMessage ? { justifyContent: 'flex-end' } : { justifyContent: 'flex-start' }]}>
                    {embedded && <View testID="message-avatar" style={styles.embeddedAvatar}><Avatar uri={authorAvatar} name={authorName} size={40} /></View>}
                    <View style={embedded ? [styles.embeddedMessageBody, isMyMessage && styles.embeddedOwnMessageBody] : { maxWidth: '80%' }}>
                        {embedded && <View testID="message-meta" style={[styles.embeddedMessageMeta, isMyMessage && styles.embeddedOwnMessageMeta, !!wallpaper.uri && styles.wallpaperMessageMeta]}>
                            <Text style={[styles.embeddedAuthorName, { color: isMyMessage ? '#8ea1e1' : '#b7c6f5' }]} numberOfLines={1}>{authorName || 'Thành viên'}</Text>
                            <Text style={styles.embeddedMessageTime}>{isToday ? 'Hôm nay' : messageDate.toLocaleDateString('vi-VN')} lúc {messageTime}</Text>
                        </View>}
                        {/* Hiện tên người gửi trong nhóm */}
                        {item.pinned && <Text style={{ color: '#d4b6ff', fontSize: 11, marginBottom: 4 }}>📌 Đã ghim</Text>}
                        {!embedded && isChannelMode && !isMyMessage && senderName !== "" && (
                            <Text style={styles.senderName}>
                                {senderName}
                            </Text>
                        )}
                        <TouchableOpacity style={embedded && styles.embeddedMessagePressable} activeOpacity={0.9} onPress={() => handleMessagePress(item.id)} onLongPress={() => handleLongPress(item)}>
                            <View testID="message-bubble" style={[
                                styles.bubble,
                                isMyMessage ? styles.myBubble : styles.friendBubble,
                                embedded && styles.embeddedMessageContent,
                                embedded && (isMyMessage ? styles.embeddedOwnMessageContent : styles.embeddedFriendMessageContent),
                                isImage && { padding: 0, backgroundColor: 'transparent' }
                            ]}>
                                {item.replyToId != null && <Text style={styles.replySnippet} numberOfLines={2}>↪ {replyTarget ? `${messageAuthor(replyTarget)}: ${messagePreview(replyTarget)}` : 'Tin nhắn gốc không còn trong lịch sử'}</Text>}
                                {isImage ? (
                                    <TouchableOpacity onPress={() => { setSelectedImage(BASE_URL_IMG + item.content); setModalVisible(true); }} onLongPress={() => handleLongPress(item)} accessibilityRole="button" accessibilityLabel="Mở ảnh">
                                        <Image
                                            source={{ uri: BASE_URL_IMG + item.content }}
                                            style={embedded ? styles.embeddedMessageImage : { width: 200, height: 200, borderRadius: 10 }}
                                            resizeMode={embedded ? 'contain' : 'cover'}
                                        />
                                    </TouchableOpacity>
                                ) : isFile ? (
                                    // 👇 TRƯỜNG HỢP FILE (Mới thêm vào đây)
                                    <TouchableOpacity
                                        style={{ flexDirection: 'row', alignItems: 'center', padding: 5, minHeight: 44 }}
                                        onPress={() => Linking.openURL(BASE_URL_IMG + item.content)}
                                        onLongPress={() => handleLongPress(item)}
                                        accessibilityRole="button" accessibilityLabel="Mở tệp đính kèm"
                                    >
                                        <Ionicons name="document-text" size={30} color="#edd5b4" />
                                        <View style={{ marginLeft: 10 }}>
                                            <Text style={{ color: isMyMessage ? 'white' : 'white', fontWeight: 'bold', maxWidth: 150 }} numberOfLines={1}>
                                                {/* Cắt tên file cho gọn */}
                                                {item.content.split('/').pop().split('_').slice(1).join('_') || "Tài liệu"}
                                            </Text>
                                            <Text style={styles.mediaCaption}>Bấm để tải</Text>
                                        </View>
                                    </TouchableOpacity>
                                ) : isVoice ? (
                                    // 👇 GIAO DIỆN TIN NHẮN THOẠI
                                    <TouchableOpacity
                                        style={{ flexDirection: 'row', alignItems: 'center', padding: 5, minHeight: 44 }}
                                        onPress={() => playSound(item.content, item.id)} // Truyền thêm item.id
                                        onLongPress={() => handleLongPress(item)}
                                        accessibilityRole="button" accessibilityLabel="Phát hoặc tạm dừng tin nhắn thoại"
                                    >
                                        {/* 👇 ĐỔI ICON DỰA TRÊN TRẠNG THÁI */}
                                        <Ionicons
                                            name={(currentPlayingId === item.id && isPlaying) ? "pause-circle" : "play-circle"}
                                            size={32}
                                            color="#edd5b4"
                                        />

                                        <View style={{ marginLeft: 10 }}>
                                            <Text style={{ color: isMyMessage ? 'white' : 'white', fontWeight: 'bold' }}>
                                                {(currentPlayingId === item.id && isPlaying) ? "Đang phát..." : "Tin nhắn thoại"}
                                            </Text>
                                            <Text style={styles.mediaCaption}>
                                                {formatDuration(item.duration)}
                                            </Text>
                                        </View>
                                    </TouchableOpacity>
                                ) : (
                                    <Text style={[styles.messageText, embedded && styles.embeddedMessageText]}>{messageParts(item.content).map((part, index) => part.userId ? <Text key={index} style={{ color: String(part.userId) === String(myId) ? '#ffe29a' : '#bcc7ff', fontWeight: '700', backgroundColor: '#404660' }}>{part.text}</Text> : part.text)}{item.edited ? ' (đã sửa)' : ''}</Text>
                                )}
                            </View>
                        </TouchableOpacity>
                        {Object.keys(reactions).length > 0 && <View style={styles.reactionsRow}>
                            {Object.entries(reactions).map(([emoji, users]) => (
                                <TouchableOpacity key={emoji} style={[styles.reactionChip, users.some(id => String(id) === String(myId)) && { backgroundColor: '#4752a5', borderWidth: 1, borderColor: '#b4bcff' }]} accessibilityLabel={`${emoji}, ${users.length} lượt`} accessibilityState={{ selected: users.some(id => String(id) === String(myId)) }}
                                    onPress={() => runMessageAction(() => UserService.toggleMessageReaction(item.id, emoji, isChannelMode))}>
                                    <Text style={styles.reactionText}>{emoji} {users.length}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>}
                        {isSelected && (
                            <Text style={[styles.detailTime, isMyMessage ? { textAlign: 'right' } : { textAlign: 'left' }]}>
                                {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </Text>
                        )}
                    </View>
                </View>
            </View>
        );
    };

    const visibleMessages = messages;
    const suggestionMembers = mentionRange ? mentionMembers.filter(member => String(member.id) !== String(myId)
        && member.username?.toLocaleLowerCase('vi').includes(mentionRange.query.toLocaleLowerCase('vi'))).slice(0, 8) : [];
    const jumpToMessage = async id => {
        setSearchOpen(false); setPinsOpen(false); setHighlightedMessage(String(id));
        const index = await chat.jump(id);
        if (index >= 0 && isMounted.current) setTimeout(() => flatListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 }), 150);
    };
    const goLatest = async () => { setHighlightedMessage(null); await chat.latest(); flatListRef.current?.scrollToOffset({ offset: 0, animated: true }); };
    const openLatestNotice = useEffectEvent(event => {
        if (event.type === conversationType && String(event.target) === String(conversationTarget)) goLatest();
    });
    useEffect(() => {
        const listener = DeviceEventEmitter.addListener('nagomi:chat-open-latest', event => openLatestNotice(event));
        return () => listener.remove();
    }, []);

    return (
        <View style={[styles.container, embedded && styles.embeddedContainer]}>
        {!embedded && !isWideLayout && !wallpaper.uri && <ChatWallpaper uri={null} />}
        <SafeAreaView style={[styles.safeContent, isWideLayout && styles.desktopLayout, embedded && styles.embeddedSafeContent]} edges={embedded ? [] : ['top', 'left', 'right']}>
        {isWideLayout && <View style={styles.wallpaperColumn}>
            <ChatWallpaper uri={wallpaper.uri} />
            <View style={styles.wallpaperTopRow}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.wallpaperIconButton} accessibilityRole="button" accessibilityLabel="Quay lại">
                    <Ionicons name="arrow-back" size={22} color="#fff6e9" />
                </TouchableOpacity>
                <Text style={styles.wallpaperEyebrow}>{isChannelMode ? 'KHÔNG GIAN KÊNH' : 'KHÔNG GIAN RIÊNG'}</Text>
            </View>
            {!wallpaper.uri && <TouchableOpacity style={styles.wallpaperPlaceholder} onPress={() => wallpaper.setOpen(true)} accessibilityRole="button" accessibilityLabel="Chọn ảnh cho không gian trò chuyện">
                <Ionicons name="image-outline" size={36} color="#f3dfc3" />
                <Text style={styles.wallpaperPlaceholderTitle}>Không gian của bạn</Text>
                <Text style={styles.wallpaperDescription}>Chọn một bức ảnh để bắt đầu.</Text>
            </TouchableOpacity>}
            <View style={styles.wallpaperCaption}>
                <View style={styles.wallpaperBadge}><Ionicons name={isChannelMode ? 'chatbubbles-outline' : 'lock-closed-outline'} size={15} color="#ead5b7" /><Text style={styles.wallpaperBadgeText}>{isChannelMode ? 'Cùng nhau trò chuyện' : 'Một góc để kết nối'}</Text></View>
                <Text style={styles.wallpaperTitle} numberOfLines={3}>{conversationName}</Text>
                <TouchableOpacity style={styles.changeWallpaperButton} onPress={() => wallpaper.setOpen(true)} accessibilityRole="button" accessibilityLabel="Đổi ảnh nền riêng cho cuộc trò chuyện này">
                    <Ionicons name="image-outline" size={18} color="#fff6e9" /><Text style={styles.changeWallpaperText}>{wallpaper.uri ? 'Đổi ảnh nền' : 'Chọn ảnh nền'}</Text>
                </TouchableOpacity>
            </View>
        </View>}
        <KeyboardAvoidingView style={[styles.keyboardContent, embedded && styles.embeddedKeyboardContent]} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined} keyboardVerticalOffset={0}>
            {!isWideLayout && wallpaper.uri && <View nativeID={embedded ? 'embedded-chat-wallpaper' : 'chat-wallpaper'} style={StyleSheet.absoluteFillObject} pointerEvents="none"><ChatWallpaper uri={wallpaper.uri} /></View>}
            <View nativeID="chat-header" style={[styles.chatHeader, embedded && styles.embeddedHeader]}>
                {!embedded && !isWideLayout && <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Quay lại">
                    <Ionicons name="arrow-back" size={23} color="#d8d9dd" />
                </TouchableOpacity>}
                {embedded ? (isChannelMode ? <Text style={styles.channelHash}>#</Text> : <Avatar uri={friendAvatarUrl} name={friendUsername} size={32} />) : <Avatar uri={friendAvatarUrl} name={friendUsername} size={36} />}
                <View style={styles.chatIdentity}>
                    <View style={embedded && styles.embeddedIdentity}>
                        <Text style={styles.chatName} numberOfLines={1}>{conversationName}</Text>
                        {embedded && !isChannelMode && <View style={[styles.embeddedStatus, { backgroundColor: friendStatus === 'ONLINE' ? '#3ba55d' : '#72767d' }]} accessibilityLabel={friendStatus === 'ONLINE' ? 'Trực tuyến' : 'Ngoại tuyến'} />}
                    </View>
                    {!embedded && <Text style={styles.presenceText}>{isChannelMode ? 'Trò chuyện trong kênh' : 'Tin nhắn riêng'}</Text>}
                </View>
                <View style={styles.headerTools}>
                    <TouchableOpacity onPress={() => wallpaper.setOpen(true)} style={styles.headerSearchButton} accessibilityRole="button" accessibilityLabel="Đổi ảnh nền trò chuyện">
                        <Ionicons name="image-outline" size={20} color="#eadbc8" />
                    </TouchableOpacity>
                    {!isChannelMode && <TouchableOpacity onPress={() => startVideoCall('audio')} style={styles.headerSearchButton} accessibilityRole="button" accessibilityLabel="Gọi thoại">
                        <Ionicons name="call-outline" size={21} color="#b9bbbe" />
                    </TouchableOpacity>}
                    {!isChannelMode && (
                        <TouchableOpacity onPress={() => startVideoCall('video')} style={styles.headerSearchButton} accessibilityRole="button" accessibilityLabel="Gọi video">
                            <Ionicons name="videocam" size={21} color="#b9bbbe" />
                        </TouchableOpacity>
                    )}
                    {embedded && <>
                        {!isChannelMode && <TouchableOpacity onPress={toggleProfile} style={[styles.headerSearchButton, profileOpen && styles.headerToolActive]} accessibilityRole="button" accessibilityState={{ expanded: profileOpen }} accessibilityLabel="Hồ sơ người dùng">
                            <Ionicons name="person-outline" size={21} color="#b9bbbe" />
                        </TouchableOpacity>}
                        {isChannelMode && <>
                            <TouchableOpacity onPress={onToggleMembers} disabled={!onToggleMembers} style={[styles.headerSearchButton, membersVisible && styles.headerToolActive, !onToggleMembers && styles.disabledButton]} accessibilityRole="button" accessibilityState={{ disabled: !onToggleMembers, expanded: membersVisible }} accessibilityLabel="Danh sách thành viên">
                                <Ionicons name="people-outline" size={21} color="#b9bbbe" />
                            </TouchableOpacity>
                        </>}
                    </>}
                    <TouchableOpacity onPress={() => { setPinsOpen(false); setSearchOpen(!searchOpen); }} style={[styles.headerSearchButton, searchOpen && styles.headerToolActive]} accessibilityRole="button" accessibilityLabel={searchOpen ? 'Đóng tìm kiếm' : 'Tìm tin nhắn'}>
                        <Ionicons name="search" size={19} color="#d4d5da" />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => { setSearchOpen(false); setPinsOpen(!pinsOpen); }} style={[styles.headerSearchButton, pinsOpen && styles.headerToolActive]} accessibilityRole="button" accessibilityLabel="Mở tin nhắn đã ghim">
                        <Ionicons name="pin-outline" size={20} color="#d4d5da" />
                    </TouchableOpacity>
                    {embedded && isChannelMode && <TouchableOpacity onPress={onOpenServerInfo} disabled={!onOpenServerInfo} style={[styles.headerSearchButton, !onOpenServerInfo && styles.disabledButton]} accessibilityRole="button" accessibilityState={{ disabled: !onOpenServerInfo }} accessibilityLabel="Thông tin máy chủ">
                        <Ionicons name="information-circle-outline" size={21} color="#b9bbbe" />
                    </TouchableOpacity>}
                </View>
            </View>
            {!!chat.error && <TouchableOpacity onPress={goLatest} style={{ padding: 10, backgroundColor: '#4a3034' }} accessibilityLabel="Thử tải lại tin nhắn"><Text style={{ color: '#ffb8bd' }}>{chat.error} · Thử lại</Text></TouchableOpacity>}
            {chat.loading && <ActivityIndicator color="#b8c3ff" style={{ padding: 10 }} />}
            {(chat.historical || chat.hasNew) && <TouchableOpacity onPress={goLatest} style={{ padding: 10, backgroundColor: '#404b85' }} accessibilityLabel="Về tin nhắn mới nhất"><Text style={{ color: '#fff', textAlign: 'center' }}>{chat.historical ? 'Đang xem vị trí trong lịch sử · Về tin mới nhất' : 'Có tin mới · Về tin mới nhất'}</Text></TouchableOpacity>}
            {messages.length === 0 && !chat.loading ? (
                <ScrollView style={styles.messageList} contentContainerStyle={styles.welcomeScroll} keyboardShouldPersistTaps="handled">
                    <View style={[styles.welcomeContent, embedded && styles.embeddedWelcome, !!wallpaper.uri && styles.wallpaperWelcome]}>
                        <View style={[styles.welcomeAvatar, embedded && styles.embeddedWelcomeAvatar]}><Avatar uri={friendAvatarUrl} name={friendUsername} size={62} /></View>
                        <Text style={[styles.welcomeName, embedded && styles.embeddedWelcomeText]}>{isChannelMode ? `# ${conversationName}` : (friendUsername || 'Cuộc trò chuyện mới')}</Text>
                        <Text style={[styles.welcomeTitle, embedded && styles.embeddedWelcomeText]}>{isChannelMode ? 'Bắt đầu trò chuyện cùng mọi người trong kênh.' : 'Gửi lời chào để bắt đầu cuộc trò chuyện.'}</Text>
                        <Text style={styles.composerHint}>{embedded ? 'Nhấn giữ tin nhắn để trả lời hoặc sao chép.' : 'Nhấn giữ tin nhắn để trả lời, sao chép hoặc thả cảm xúc.'}</Text>
                    </View>
                </ScrollView>
            ) : (
                <FlatList
                    ref={flatListRef} inverted={true} data={visibleMessages} keyExtractor={(item) => String(item.id)}
                    renderItem={renderMessage}
                    onScroll={chat.onScroll} scrollEventThrottle={100}
                    onViewableItemsChanged={chat.onViewableItemsChanged}
                    viewabilityConfig={viewabilityConfig}
                    onScrollToIndexFailed={info => { flatListRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false }); }}
                    onEndReached={() => { if (chat.hasMore && !chat.loading) chat.older(); }} onEndReachedThreshold={0.1}
                    ListFooterComponent={chat.loadingOlder ? <ActivityIndicator color="#a8b3ff" style={{ padding: 12 }} /> : chat.hasMore ? <TouchableOpacity onPress={chat.older} accessibilityLabel="Tải tin nhắn cũ hơn"><Text style={{ color: '#b7c6ff', padding: 14, textAlign: 'center' }}>Tải tin nhắn cũ hơn</Text></TouchableOpacity> : null}
                    style={styles.messageList}
                    contentContainerStyle={[styles.messageListContent, embedded && styles.embeddedMessageList]}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                    ListEmptyComponent={<Text style={styles.noSearchResults}>Không tìm thấy tin nhắn phù hợp.</Text>}
                />
            )}

            {isChannelMode && suggestionMembers.length > 0 && <ScrollView style={{ maxHeight: 200, backgroundColor: '#232428', borderTopWidth: 1, borderTopColor: '#45474e' }} keyboardShouldPersistTaps="handled">
                {suggestionMembers.map(member => <TouchableOpacity key={String(member.id)} style={{ padding: 12 }} accessibilityLabel={`Nhắc đến ${member.username}`} onPress={() => {
                    const inserted = insertMention(input, mentionRange, member); setInput(inserted.text); setMentionRange(null);
                    inputSelection.current = { start: inserted.cursor, end: inserted.cursor }; setForcedSelection(inputSelection.current); inputRef.current?.focus();
                }}><Text style={{ color: '#bcc7ff' }}>@{member.username}</Text></TouchableOpacity>)}
            </ScrollView>}
            {replyToMessage && <View style={styles.replyComposer}>
                <Text style={styles.replyComposerText} numberOfLines={1}>Trả lời {messageAuthor(replyToMessage)} — {messagePreview(replyToMessage)}</Text>
                <TouchableOpacity style={styles.backButton} onPress={() => setReplyToMessage(null)} accessibilityRole="button" accessibilityLabel="Hủy trả lời"><Ionicons name="close" size={20} color="#b9bbbe" /></TouchableOpacity>
            </View>}

            {isUploading && <View style={styles.uploadStatus}><ActivityIndicator size="small" color="#b3baff" /><Text style={styles.uploadText}>Đang gửi tệp...</Text></View>}
            {menuOpen && !isRecording && <View style={styles.attachmentPanel}>
                <TouchableOpacity onPress={() => { setMenuOpen(false); takePhoto(); }} disabled={isUploading} style={styles.attachmentButton} accessibilityRole="button" accessibilityLabel="Chụp ảnh">
                    <Ionicons name="camera" size={20} color="#b3baff" /><Text style={styles.attachmentLabel} numberOfLines={1}>Chụp ảnh</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => { setMenuOpen(false); pickImage(); }} disabled={isUploading} style={styles.attachmentButton} accessibilityRole="button" accessibilityLabel="Chọn ảnh từ thư viện">
                    <Ionicons name="images" size={20} color="#88dbb0" /><Text style={styles.attachmentLabel} numberOfLines={1}>Ảnh</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => { setMenuOpen(false); pickDocument(); }} disabled={isUploading} style={styles.attachmentButton} accessibilityRole="button" accessibilityLabel="Đính kèm tệp">
                    <Ionicons name="document-attach" size={20} color="#e3b2e9" /><Text style={styles.attachmentLabel} numberOfLines={1}>Tệp</Text>
                </TouchableOpacity>
            </View>}
            <View style={[styles.inputArea, { paddingBottom: isKeyboardVisible ? 8 : Math.max(8, insets.bottom) }, embedded && styles.embeddedInputArea]}>
                {!isRecording && <TouchableOpacity onPress={toggleMenu} disabled={isUploading || isRecordingBusy} style={[styles.composerRoundButton, menuOpen && styles.headerToolActive]} accessibilityRole="button" accessibilityLabel={menuOpen ? 'Đóng đính kèm' : 'Mở đính kèm'} accessibilityState={{ expanded: menuOpen }}>
                    <Ionicons
                        name={menuOpen ? "close" : "add"}
                        size={23}
                        color="#d5d6da"
                    />
                </TouchableOpacity>}
                {isRecording ? (
                    // 👇 GIAO DIỆN KHI ĐANG GHI ÂM
                    <View style={styles.recordingContainer}>
                        {/* Nút Hủy (Thùng rác) */}
                        <TouchableOpacity onPress={cancelRecording} disabled={isRecordingBusy} style={styles.composerActionButton} accessibilityRole="button" accessibilityLabel="Hủy ghi âm">
                            <Ionicons name="trash" size={24} color="#ed4245" />
                        </TouchableOpacity>

                        {/* Thời gian đang chạy */}
                        <Text style={styles.recordingText} numberOfLines={1}>
                            {formatDuration(recordingDuration)} · {isRecordingBusy ? 'Đang gửi...' : 'Đang ghi âm'}
                        </Text>

                        {/* Nút Gửi (Mũi tên lên) */}
                            <TouchableOpacity onPress={stopRecording} disabled={isRecordingBusy} style={[styles.composerActionButton, styles.sendButton, embedded && styles.embeddedSendButton]} accessibilityRole="button" accessibilityLabel="Gửi tin nhắn thoại">
                            {isRecordingBusy ? <ActivityIndicator color="#fff" /> : <Ionicons name="send" size={22} color="#fff" />}
                        </TouchableOpacity>
                    </View>
                ) : (
                    <>
                        <View style={styles.composerInputWrap}>
                        <TextInput
                            ref={inputRef}
                            selection={forcedSelection}
                            onSelectionChange={event => { inputSelection.current = event.nativeEvent.selection; if (isChannelMode) setMentionRange(mentionAt(input, event.nativeEvent.selection.start)); }}
                            style={[styles.input, { height: inputHeight }]}
                            value={input}
                            onChangeText={value => { setForcedSelection(undefined); setInput(value); if (isChannelMode) setMentionRange(mentionAt(value, value.length)); }}
                            placeholder={isChannelMode ? `Nhắn tin vào #${conversationName.replace(/^#\s*/, '')}` : embedded ? `Nhắn tin @${friendUsername || 'bạn bè'}` : 'Nhắn tin...'}
                            placeholderTextColor="#c6cbc8"
                            onFocus={() => setMenuOpen(false)}
                            accessibilityLabel="Nội dung tin nhắn"
                            onContentSizeChange={event => setInputHeight(Math.max(44, Math.min(128, event.nativeEvent.contentSize.height)))}
                            onKeyPress={event => {
                                if (Platform.OS === 'web' && event.nativeEvent.key === 'Enter' && !event.nativeEvent.shiftKey && !event.shiftKey && !event.nativeEvent.isComposing) {
                                    event.preventDefault();
                                    if (!isUploading && !sending && input.trim()) sendMessage(input, 'TEXT');
                                }
                            }}

                            // 👇 CÁC THUỘC TÍNH QUAN TRỌNG ĐỂ SỬA LỖI DÁN TRÊN IOS 👇
                            multiline={true}                // Bắt buộc để nhập nhiều dòng
                            textAlignVertical="top"

                            // ⛔ CHẶN AUTOFILL CỦA IOS
                            textContentType="none"          // Báo cho iOS: Đây không phải password/OTP
                            autoComplete="off"              // Tắt gợi ý điền form
                            dataDetectorTypes="none"        // Tắt phát hiện số điện thoại/link khi đang gõ

                            // ⚙️ CẤU HÌNH BÀN PHÍM
                            keyboardType="default"          // Dùng bàn phím mặc định
                            autoCorrect={false}             // Tắt tự sửa lỗi chính tả (chat code dễ hơn)
                            spellCheck={false}              // Tắt gạch chân đỏ

                            // ✅ BẬT MENU NGỮ CẢNH (Copy/Paste)
                            contextMenuHidden={false}
                            enablesReturnKeyAutomatically={true}
                        />
                        </View>

                        {/* Logic nút gửi: Nếu có chữ -> Gửi Text, Nếu trống -> Nút Ghi âm */}
                        <TouchableOpacity onPress={() => {
                            if (Platform.OS === 'web' && Number.isInteger(inputRef.current?.selectionStart)) {
                                inputSelection.current = { start: inputRef.current.selectionStart, end: inputRef.current.selectionEnd };
                            }
                            setMenuOpen(false); setEmojiOpen(true);
                        }} style={styles.composerActionButton} accessibilityRole="button" accessibilityLabel="Chọn emoji"><Ionicons name="happy-outline" size={23} color="#b9bbbe" /></TouchableOpacity>
                        {input.length > 0 ? (
                            <TouchableOpacity onPress={() => sendMessage(input, 'TEXT')} disabled={!input.trim() || isUploading || sending} style={[styles.composerActionButton, styles.sendButton, embedded && styles.embeddedSendButton, (!input.trim() || isUploading) && styles.disabledButton]} accessibilityRole="button" accessibilityLabel="Gửi tin nhắn">
                                <Ionicons name="send" size={22} color="#fff" />
                            </TouchableOpacity>
                        ) : (
                            <TouchableOpacity onPress={startRecording} disabled={isUploading || isRecordingBusy} style={styles.composerActionButton} accessibilityRole="button" accessibilityLabel="Ghi âm tin nhắn">
                                {isRecordingBusy ? <ActivityIndicator color="#b3baff" /> : <Ionicons name="mic" size={24} color="#dcddde" />}
                            </TouchableOpacity>
                        )}
                    </>
                )}
            </View>
            {Platform.OS === 'web' && <Text style={[styles.keyboardHint, embedded && styles.embeddedKeyboardHint, !!wallpaper.uri && styles.wallpaperHint]}>Enter để gửi · Shift + Enter để xuống dòng</Text>}

            <Modal visible={modalVisible} transparent={true} onRequestClose={() => setModalVisible(false)}>
                <SafeAreaView style={styles.imagePreview}>
                    <TouchableOpacity style={styles.imageCloseButton} onPress={() => setModalVisible(false)} accessibilityRole="button" accessibilityLabel="Đóng ảnh">
                        <Ionicons name="close" size={28} color="white" />
                    </TouchableOpacity>
                    {/* Dùng height đã fix lỗi */}
                    <Image source={{ uri: selectedImage }} style={{ width: width, flex: 1 }} resizeMode="contain" />
                </SafeAreaView>
            </Modal>
            <Modal visible={!!editingMessage} transparent animationType="fade" onRequestClose={() => setEditingMessage(null)}>
                <KeyboardAvoidingView style={styles.editBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
                    <View style={styles.editCard}>
                        <Text style={styles.editTitle}>Chỉnh sửa tin nhắn</Text>
                        <TextInput style={styles.editInput} value={editDraft} onChangeText={setEditDraft} multiline autoFocus />
                        <View style={styles.editActions}>
                            <TouchableOpacity style={styles.editActionButton} onPress={() => setEditingMessage(null)} accessibilityRole="button" accessibilityLabel="Hủy chỉnh sửa"><Text style={styles.editCancel}>Hủy</Text></TouchableOpacity>
                            <TouchableOpacity style={styles.editActionButton} onPress={saveEditedMessage} accessibilityRole="button" accessibilityLabel="Lưu chỉnh sửa"><Text style={styles.editSave}>Lưu</Text></TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
            <MessageContextMenu menu={webContextMenu} onClose={() => setWebContextMenu(null)}
                onReact={(message, emoji) => runMessageAction(() => UserService.toggleMessageReaction(message.id, emoji, isChannelMode))} />
            <Modal visible={Platform.OS !== 'web' && messageActions.length > 0} transparent animationType="slide" onRequestClose={() => setMessageActions([])}>
                <View style={[styles.actionBackdrop, Platform.OS === 'web' && styles.contextBackdrop]}>
                    <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={() => setMessageActions([])} accessibilityRole="button" accessibilityLabel="Đóng tùy chọn tin nhắn" />
                    <SafeAreaView edges={Platform.OS === 'web' ? [] : ['bottom', 'left', 'right']} style={[styles.actionSheet, { maxHeight: height * 0.75 }, Platform.OS === 'web' && [styles.contextMenu, { left: Math.max(8, Math.min(contextPoint?.x ?? (width - 248) / 2, width - 248)), top: Math.max(8, Math.min(contextPoint?.y ?? height * 0.2, height - Math.min(height * 0.75, messageActions.length * 48 + 64) - 8)) }]]} accessibilityLabel="Menu tin nhắn">
                        {Platform.OS !== 'web' && <View style={styles.sheetHandle} />}
                        <Text style={styles.actionTitle}>{messageActionsTitle}</Text>
                        <ScrollView keyboardShouldPersistTaps="handled">
                            {messageActions.map(action => <TouchableOpacity key={action.text} disabled={action.disabled} style={styles.messageAction} accessibilityRole="button" accessibilityLabel={action.text} onPress={() => { setMessageActions([]); action.onPress?.(); }}>
                                <Text style={[styles.messageActionText, action.style === 'destructive' && styles.destructiveText, action.style === 'cancel' && styles.cancelActionText]}>{action.text}</Text>
                            </TouchableOpacity>)}
                        </ScrollView>
                    </SafeAreaView>
                </View>
            </Modal>
            <WallpaperSettings wallpaper={wallpaper} conversationName={conversationName} />
            <EmojiPicker visible={emojiOpen} onClose={() => setEmojiOpen(false)} onSelect={emoji => {
                const start = Math.min(inputSelection.current.start, input.length);
                const end = Math.min(inputSelection.current.end, input.length);
                setInput(input.slice(0, start) + emoji + input.slice(end));
                const selection = { start: start + emoji.length, end: start + emoji.length };
                inputSelection.current = selection;
                setForcedSelection(selection);
                setEmojiOpen(false);
                setTimeout(() => { if (isMounted.current) inputRef.current?.focus(); }, 50);
            }} />
            <MessageFinder key={`${conversationType}:${conversationTarget}:${pinsOpen ? 'pins' : 'search'}`} mode={pinsOpen ? 'pins' : searchOpen ? 'search' : null}
                type={conversationType} target={conversationTarget} myId={myId} peerName={friendUsername} members={mentionMembers}
                onClose={() => { setSearchOpen(false); setPinsOpen(false); }} onJump={jumpToMessage} />
            <ForwardMessageModal message={forwardMessage} myId={myId} onClose={() => setForwardMessage(null)} onSend={async target => {
                if (!forwardMessage) return false;
                try {
                    await UserService.sendChatMessage(target.type, target.id, { content: forwardMessage.content, type: forwardMessage.type || 'TEXT', duration: forwardMessage.duration || 0, replyToId: null });
                    return true;
                } catch (_) { showNotice('Lỗi', 'Không thể chuyển tiếp. Hãy thử lại.'); return false; }
            }} />
        </KeyboardAvoidingView>
        </SafeAreaView>
        {embedded && profileOpen && <>
            {width < 1200 && <TouchableOpacity style={styles.profileScrim} activeOpacity={1} onPress={closeProfile} accessibilityRole="button" accessibilityLabel="Đóng bảng hồ sơ" />}
            <View style={[styles.profilePanel, width < 1200 && styles.profilePanelOverlay]} accessibilityLabel="Bảng hồ sơ người dùng">
                <View style={styles.profilePanelHeader}>
                    <Text style={styles.profilePanelHeading}>Hồ sơ người dùng</Text>
                    <TouchableOpacity onPress={closeProfile} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Đóng hồ sơ người dùng">
                        <Ionicons name="close" size={22} color="#b9bbbe" />
                    </TouchableOpacity>
                </View>
                <ScrollView contentContainerStyle={styles.profilePanelContent} keyboardShouldPersistTaps="handled">
                    <View style={styles.profileAvatarWrap}>
                        <Avatar uri={profileData ? profileData.avatarUrl : friendAvatarUrl} name={profileData?.username || friendUsername} size={80} />
                        <View style={[styles.profileStatusDot, { backgroundColor: friendStatus === 'ONLINE' ? '#3ba55d' : '#72767d' }]} />
                    </View>
                    <Text style={styles.profileUsername}>{profileData?.username || friendUsername || 'Không tên'}</Text>
                    <View style={styles.profileStatusRow}>
                        <View style={[styles.embeddedStatus, { backgroundColor: friendStatus === 'ONLINE' ? '#3ba55d' : '#72767d' }]} />
                        <Text style={styles.profileStatusText}>{friendStatus === 'ONLINE' ? 'Trực tuyến' : 'Ngoại tuyến'}</Text>
                    </View>
                    {profileLoading && <View style={styles.profileLoadingRow} accessibilityLiveRegion="polite">
                        <ActivityIndicator size="small" color="#5865F2" />
                        <Text style={styles.profileStatusText}>Đang tải hồ sơ...</Text>
                    </View>}
                    {!!profileError && <View style={styles.profileErrorBox} accessibilityLiveRegion="polite">
                        <Text style={styles.profileErrorText}>{profileError}</Text>
                        <TouchableOpacity onPress={loadProfile} disabled={profileLoading} style={styles.profileRetryButton} accessibilityRole="button" accessibilityLabel="Thử tải lại hồ sơ">
                            <Text style={styles.profileRetryText}>Thử lại</Text>
                        </TouchableOpacity>
                    </View>}
                    {typeof profileData?.mutualFriends === 'number' && profileData.mutualFriends >= 0 && <View style={styles.profileInfoRow}>
                        <Ionicons name="people-outline" size={20} color="#b9bbbe" />
                        <Text style={styles.profileInfoText}>{profileData.mutualFriends} bạn chung</Text>
                    </View>}
                </ScrollView>
            </View>
        </>}
        </View>
    );
}

const styles = StyleSheet.create({
    contextBackdrop: { backgroundColor: 'transparent' },
    contextMenu: { position: 'absolute', width: 240, borderRadius: 10, paddingBottom: 4, borderWidth: 1, borderColor: '#454850', backgroundColor: '#232428', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 12, elevation: 12 },
    wallpaperMessageMeta: { backgroundColor: 'rgba(23,24,28,0.92)', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4 },
    wallpaperWelcome: { backgroundColor: 'rgba(23,24,28,0.9)', borderRadius: 12 },
    wallpaperHint: { color: '#dcddde', backgroundColor: 'rgba(23,24,28,0.92)' },
    // Giao diện chat nhúng dùng màu và bố cục của khu vực chính.
    embeddedContainer: { flex: 1, minWidth: 0, minHeight: 0, flexDirection: 'row', backgroundColor: '#36393f' },
    embeddedSafeContent: { minWidth: 0 },
    embeddedKeyboardContent: { borderRadius: 0, backgroundColor: '#36393f' },
    embeddedHeader: { minHeight: 60, paddingVertical: 6, backgroundColor: '#36393f', borderBottomColor: '#202225' },
    embeddedIdentity: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
    channelHash: { color: '#8e9297', fontSize: 26, width: 24, textAlign: 'center' },
    embeddedStatus: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
    embeddedMessageList: { maxWidth: '100%', paddingHorizontal: 0, paddingVertical: 12 },
    embeddedMessageRow: { justifyContent: 'flex-start', alignItems: 'flex-start', gap: 10, paddingHorizontal: 16, marginVertical: 6 },
    embeddedAvatar: { width: 40, height: 40, flexShrink: 0, alignSelf: 'flex-end' },
    embeddedOwnMessageRow: { flexDirection: 'row-reverse' },
    embeddedMessageBody: { flexShrink: 1, minWidth: 0, maxWidth: '78%', alignItems: 'flex-start' },
    embeddedOwnMessageBody: { alignItems: 'flex-end' },
    embeddedMessageMeta: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', maxWidth: '100%', columnGap: 8, rowGap: 2, marginBottom: 5 },
    embeddedOwnMessageMeta: { flexDirection: 'row-reverse' },
    embeddedMessagePressable: { maxWidth: '100%' },
    embeddedAuthorName: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
    embeddedMessageTime: { color: '#c5c8ce', fontSize: 11 },
    embeddedMessageContent: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 0, borderRadius: 12, minHeight: 40, minWidth: 40 },
    embeddedOwnMessageContent: { backgroundColor: '#5865F2', borderBottomRightRadius: 4 },
    embeddedFriendMessageContent: { backgroundColor: '#2f3136', borderBottomLeftRadius: 4 },
    embeddedMessageText: { color: '#dcddde', fontSize: 16, lineHeight: 24 },
    embeddedMessageImage: { width: 400, maxWidth: '100%', height: 240, borderRadius: 8, marginTop: 4 },
    embeddedDateDivider: { flexDirection: 'row', gap: 12, marginHorizontal: 20, marginVertical: 12 },
    embeddedDateLine: { flex: 1, height: 1, backgroundColor: '#72767d' },
    embeddedDateLabel: { backgroundColor: '#232428', color: '#dcddde', fontSize: 11, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
    embeddedInputArea: { width: '96%', maxWidth: '100%', backgroundColor: '#40444b', borderWidth: 0, borderRadius: 8, marginBottom: 0 },
    embeddedSendButton: { backgroundColor: '#5865F2' },
    embeddedKeyboardHint: { color: '#8e9297', textShadowRadius: 0, paddingVertical: 7 },
    embeddedWelcome: { marginVertical: 0, width: '100%', maxWidth: '100%', borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent', alignItems: 'flex-start' },
    embeddedWelcomeAvatar: { alignSelf: 'flex-start' },
    embeddedWelcomeText: { textAlign: 'left' },
    // Bảng hồ sơ chỉ xuất hiện sau khi bấm icon, không thay đổi khung chat.
    profilePanel: { width: 300, flexShrink: 0, minHeight: 0, backgroundColor: '#2f3136', borderLeftWidth: 1, borderLeftColor: '#202225' },
    profilePanelOverlay: { position: 'absolute', right: 0, top: 60, bottom: 0, maxWidth: '90%', zIndex: 2 },
    profileScrim: { position: 'absolute', left: 0, right: 0, top: 60, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)', zIndex: 1 },
    profilePanelHeader: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 6, borderBottomWidth: 1, borderBottomColor: '#202225' },
    profilePanelHeading: { flex: 1, color: '#dcddde', fontSize: 14, fontWeight: '600' },
    profilePanelContent: { padding: 20 },
    profileAvatarWrap: { width: 80, height: 80, marginBottom: 16 },
    profileStatusDot: { position: 'absolute', right: 0, bottom: 0, width: 20, height: 20, borderRadius: 10, borderWidth: 4, borderColor: '#2f3136' },
    profileUsername: { color: '#fff', fontSize: 22, fontWeight: 'bold', marginBottom: 8 },
    profileStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    profileStatusText: { color: '#b9bbbe', fontSize: 13 },
    profileLoadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 24 },
    profileErrorBox: { marginTop: 24, gap: 12 },
    profileErrorText: { color: '#ed4245', fontSize: 13, lineHeight: 20 },
    profileRetryButton: { alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 4, backgroundColor: '#5865F2' },
    profileRetryText: { color: '#fff', fontSize: 13, fontWeight: '600' },
    profileInfoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 24, paddingTop: 20, borderTopWidth: 1, borderTopColor: '#4f545c' },
    profileInfoText: { color: '#dcddde', fontSize: 14 },
    container: { flex: 1, minHeight: 0, backgroundColor: '#23363c' },
    safeContent: { flex: 1, minHeight: 0 },
    desktopLayout: { flexDirection: 'row', padding: 16, gap: 16 },
    wallpaperColumn: { width: '36%', maxWidth: 640, minWidth: 300, overflow: 'hidden', borderRadius: 26, justifyContent: 'space-between', backgroundColor: '#56686a' },
    wallpaperTopRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 22 },
    wallpaperIconButton: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20, 35, 40, 0.7)' },
    wallpaperEyebrow: { flex: 1, color: '#fff6e9', fontSize: 11, fontWeight: '700', letterSpacing: 2, textShadowColor: '#142328', textShadowRadius: 4 },
    wallpaperPlaceholder: { alignItems: 'center', padding: 24, gap: 12 },
    wallpaperPlaceholderTitle: { color: '#fff6e9', fontSize: 22, fontWeight: '600', textAlign: 'center' },
    wallpaperDescription: { color: '#f1e9dc', fontSize: 13, lineHeight: 21, textAlign: 'center' },
    wallpaperCaption: { padding: 28, paddingTop: 24, backgroundColor: 'rgba(17, 32, 38, 0.76)', gap: 16 },
    wallpaperBadge: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    wallpaperBadgeText: { color: '#ead5b7', fontSize: 12 },
    wallpaperTitle: { color: '#fff6e9', fontSize: 32, lineHeight: 40, fontWeight: '700' },
    changeWallpaperButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 44, paddingHorizontal: 16, alignSelf: 'flex-start', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(239, 222, 197, 0.3)', backgroundColor: 'rgba(239, 222, 197, 0.08)' },
    changeWallpaperText: { color: '#fff6e9', fontSize: 13, fontWeight: '600' },
    keyboardContent: { flex: 1, minHeight: 0, minWidth: 0, overflow: 'hidden', borderRadius: 24, backgroundColor: 'rgba(20, 35, 40, 0.44)' },
    chatHeader: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, backgroundColor: 'rgba(20, 35, 40, 0.76)', borderBottomWidth: 1, borderBottomColor: 'rgba(239, 222, 197, 0.18)', gap: 8, ...Platform.select({ web: { backdropFilter: 'blur(22px)' } }) },
    backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    chatIdentity: { flex: 1, minWidth: 0, marginLeft: 1 },
    chatName: { color: '#fff6e9', fontSize: 16, fontWeight: '700' },
    presenceText: { color: '#d0d5d2', fontSize: 12, marginTop: 4 },
    headerTools: { flexDirection: 'row', alignItems: 'center', gap: 2 },
    headerSearchButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: 'rgba(239, 222, 197, 0.07)' },
    headerToolActive: { backgroundColor: 'rgba(194, 156, 113, 0.34)' },
    messageList: { flex: 1, minHeight: 0 },
    messageListContent: { width: '100%', maxWidth: 880, alignSelf: 'center', paddingVertical: 18, paddingHorizontal: 12 },
    welcomeScroll: { flexGrow: 1 },
    welcomeContent: { justifyContent: 'center', minHeight: 245, paddingHorizontal: 24, paddingVertical: 32, marginVertical: 'auto', maxWidth: 480, width: '92%', alignSelf: 'center', borderRadius: 28, borderWidth: 1, borderColor: 'rgba(239, 222, 197, 0.2)', backgroundColor: 'rgba(20, 35, 40, 0.78)' },
    welcomeAvatar: { alignSelf: 'center', marginBottom: 12 },
    welcomeName: { color: '#f2f3f5', textAlign: 'center', fontSize: 22, fontWeight: '700', marginBottom: 10 },
    welcomeTitle: { color: '#c9cbd1', textAlign: 'center', fontSize: 14, lineHeight: 21 },
    composerHint: { color: '#d0d5d2', fontSize: 12, lineHeight: 19, textAlign: 'center', marginTop: 18 },
    noSearchResults: { color: '#fff6e9', textAlign: 'center', padding: 24, backgroundColor: 'rgba(20, 35, 40, 0.8)', borderRadius: 16 },
    msgRow: { flexDirection: 'row', marginVertical: 5, paddingHorizontal: 10 },
    bubble: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18, minHeight: 44, minWidth: 44, borderWidth: 1, borderColor: 'rgba(239, 222, 197, 0.2)' },
    myBubble: { backgroundColor: 'rgba(103, 77, 55, 0.92)', borderBottomRightRadius: 5 },
    friendBubble: { backgroundColor: 'rgba(23, 42, 48, 0.88)', borderBottomLeftRadius: 5 },
    messageText: { color: '#fff6e9', fontSize: 16, lineHeight: 24 },
    senderName: { color: '#fff0da', fontSize: 12, fontWeight: '600', marginBottom: 5, marginLeft: 4, backgroundColor: 'rgba(20, 35, 40, 0.8)', alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
    mediaCaption: { color: '#d7ded9', fontSize: 11, marginTop: 3 },
    inputArea: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        paddingTop: 8,
        paddingBottom: 8,
        paddingHorizontal: 12,
        backgroundColor: 'rgba(20, 35, 40, 0.86)',
        gap: 8,
        width: '96%',
        maxWidth: 880,
        alignSelf: 'center',
        borderRadius: 24,
        borderWidth: 1,
        borderColor: 'rgba(239, 222, 197, 0.24)',
        marginBottom: Platform.OS === 'web' ? 0 : 10,
        ...Platform.select({ web: { backdropFilter: 'blur(22px)' } }),
    },
    composerRoundButton: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(239, 222, 197, 0.1)' },
    composerInputWrap: { flex: 1, minWidth: 0, backgroundColor: 'transparent', borderRadius: 14, paddingHorizontal: 6, minHeight: 44 },
    composerActionButton: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(239, 222, 197, 0.1)' },
    sendButton: { backgroundColor: '#80634c' },
    disabledButton: { opacity: 0.45 },
    attachmentPanel: { flexDirection: 'row', gap: 6, padding: 6, marginBottom: 6, marginLeft: '2%', width: '96%', maxWidth: 360, alignSelf: 'flex-start', borderRadius: 10, backgroundColor: '#2f3136', borderWidth: 1, borderColor: '#202225' },
    attachmentButton: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6, borderRadius: 7, backgroundColor: '#36393f' },
    attachmentLabel: { flexShrink: 1, color: '#dcddde', fontSize: 12, fontWeight: '500' },
    uploadStatus: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: 'rgba(20, 35, 40, 0.94)' },
    uploadText: { color: '#c4c8e5', fontSize: 12 },
    keyboardHint: { color: '#fff6e9', fontSize: 11, paddingVertical: 10, textAlign: 'center', textShadowColor: '#142328', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
    input: {
        alignSelf: 'stretch',
        color: '#f0f1f3',
        paddingHorizontal: 3,
        paddingVertical: 8,
        fontSize: 16,
        lineHeight: 22,
        maxHeight: 128,
        minHeight: 44,
    },
    recordingContainer: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
    recordingText: { flex: 1, color: '#ff9199', fontWeight: '600', fontSize: 14 },
    timestampContainer: { alignItems: 'center', marginVertical: 15 },
    timestampText: { color: '#f3e8d9', fontSize: 11, fontWeight: '500', backgroundColor: 'rgba(20, 35, 40, 0.8)', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12 },
    detailTime: { color: '#fff0da', fontSize: 11, marginTop: 4, marginHorizontal: 5, backgroundColor: 'rgba(20, 35, 40, 0.8)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-end' },
    replySnippet: { color: '#c7c9ce', fontSize: 12, borderLeftWidth: 2, borderLeftColor: '#b9bbbe', paddingLeft: 6, marginBottom: 4 },
    reactionsRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4, justifyContent: 'flex-end' },
    reactionChip: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(239, 222, 197, 0.4)', backgroundColor: 'rgba(20, 35, 40, 0.9)', paddingHorizontal: 8, paddingVertical: 6, margin: 2 },
    reactionText: { color: '#dcddde', fontSize: 13 },
    searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 4, backgroundColor: 'rgba(20, 35, 40, 0.94)', borderBottomWidth: 1, borderBottomColor: 'rgba(239, 222, 197, 0.2)' },
    searchInput: { flex: 1, minWidth: 0, minHeight: 48, color: 'white', paddingVertical: 10, fontSize: 15 },
    replyComposer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(20, 35, 40, 0.94)', paddingHorizontal: 14, paddingVertical: 8, width: '96%', maxWidth: 1040, alignSelf: 'center', borderRadius: 18, marginBottom: 8, borderLeftWidth: 3, borderLeftColor: '#cfad83' },
    replyComposerText: { color: '#dcddde', flex: 1, marginRight: 8 },
    editBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 24 },
    editCard: { backgroundColor: '#23363c', borderRadius: 22, padding: 20, width: '100%', maxWidth: 560, alignSelf: 'center', borderWidth: 1, borderColor: 'rgba(239, 222, 197, 0.24)' },
    editTitle: { color: 'white', fontWeight: 'bold', fontSize: 17, marginBottom: 12 },
    editInput: { backgroundColor: 'rgba(239, 222, 197, 0.1)', color: '#fff6e9', borderRadius: 12, minHeight: 90, padding: 12, textAlignVertical: 'top' },
    editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20, marginTop: 16 },
    editActionButton: { minWidth: 64, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
    editCancel: { color: '#b9bbbe' },
    editSave: { color: '#edd5b4', fontWeight: 'bold' },
    actionBackdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.6)' },
    actionSheet: { width: '100%', maxWidth: 560, backgroundColor: '#23363c', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingBottom: 8 },
    sheetHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#72767d', alignSelf: 'center', marginTop: 10, marginBottom: 16 },
    actionTitle: { color: '#f2f3f5', fontSize: 17, fontWeight: '700', marginBottom: 12 },
    messageAction: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#454850', justifyContent: 'center' },
    messageActionText: { color: '#f2f3f5', fontSize: 16 },
    destructiveText: { color: '#ff858e' },
    cancelActionText: { color: '#b9bbbe', textAlign: 'center' },
    imagePreview: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', alignItems: 'center' },
    imageCloseButton: { width: 48, height: 48, alignSelf: 'flex-end', alignItems: 'center', justifyContent: 'center', marginRight: 8 },

    musicBar: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#202225',
        padding: 10,
        borderTopLeftRadius: 15,
        borderTopRightRadius: 15,
        borderBottomWidth: 1,
        borderBottomColor: '#2f3136'
    },
    musicTitle: { color: 'white', fontWeight: 'bold', fontSize: 13 },
    musicSub: { color: '#72767d', fontSize: 11 },
});
