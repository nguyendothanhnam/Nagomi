import { createElement, useEffect, useRef, useState } from 'react';
import { Alert, Platform, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isRunningInExpoGo } from 'expo';
import Avatar from '../components/Avatar';
import { notify } from '../utils/notifications';

// Web dùng WebRTC của trình duyệt; ứng dụng dùng module native.
const isExpoGo = isRunningInExpoGo();
const webrtc = Platform.OS === 'web' ? { mediaDevices: globalThis.navigator?.mediaDevices, RTCPeerConnection: globalThis.RTCPeerConnection, RTCIceCandidate: globalThis.RTCIceCandidate, RTCSessionDescription: globalThis.RTCSessionDescription, MediaStream: globalThis.MediaStream } : isExpoGo ? {} : require('react-native-webrtc');
const { mediaDevices, RTCPeerConnection, RTCIceCandidate, RTCSessionDescription, MediaStream, RTCView } = webrtc;
const InCallManager = Platform.OS === 'web' || isExpoGo ? null : require('react-native-incall-manager').default;

function NativeCallVideo({ streamURL, style, mirror = false, zOrder = 0 }) {
    const [ready, setReady] = useState(false);
    const [bounds, setBounds] = useState({ width: 0, height: 0 });
    const [attempt, setAttempt] = useState(0);
    const receivedFrame = useRef(false);
    useEffect(() => {
        setReady(false);
        setAttempt(0);
        receivedFrame.current = false;
        const timer = setTimeout(() => setReady(true), 250);
        return () => clearTimeout(timer);
    }, [streamURL]);
    useEffect(() => {
        if (!ready || !bounds.width || !bounds.height || attempt) return undefined;
        const timer = setTimeout(() => {
            if (!receivedFrame.current) setAttempt(1);
        }, 1800);
        return () => clearTimeout(timer);
    }, [ready, bounds.width, bounds.height, attempt]);
    return <View collapsable={false} pointerEvents="none" style={style} onLayout={event => {
        const { width, height } = event.nativeEvent.layout;
        setBounds(previous => previous.width === width && previous.height === height ? previous : { width, height });
    }}>
        {ready && bounds.width > 0 && bounds.height > 0 && <RTCView
            key={`${streamURL}:${attempt}`} streamURL={streamURL} collapsable={false}
            style={{ width: bounds.width, height: bounds.height }} objectFit="cover" mirror={mirror} zOrder={zOrder}
            onDimensionsChange={event => {
                if (event.nativeEvent.width > 0 && event.nativeEvent.height > 0) {
                    if (!receivedFrame.current) console.info('[Gọi video] Renderer có frame:', { streamURL, ...event.nativeEvent });
                    receivedFrame.current = true;
                }
            }}
        />}
    </View>;
}

function BrowserCallMedia({ stream, muted = false, mirror = false, audioOnly = false, style }) {
    const mediaRef = useRef(null);
    const [blocked, setBlocked] = useState(false);
    useEffect(() => {
        const element = mediaRef.current;
        if (!element) return;
        let active = true;
        element.srcObject = stream;
        element.play().catch(() => { if (active) setBlocked(true); });
        return () => { active = false; element.pause(); element.srcObject = null; };
    }, [stream]);
    return <View style={style}>
        {createElement(audioOnly ? 'audio' : 'video', { ref: mediaRef, autoPlay: true, playsInline: true, muted, style: { width: '100%', height: '100%', objectFit: 'cover', transform: mirror ? 'scaleX(-1)' : undefined } })}
        {blocked && <TouchableOpacity style={styles.resumeAudio} onPress={() => mediaRef.current?.play().then(() => setBlocked(false)).catch(() => notify('Âm thanh', 'Trình duyệt chưa cho phép phát âm thanh.'))} accessibilityRole="button" accessibilityLabel="Cho phép nghe cuộc gọi"><Text style={styles.topName}>Bấm để nghe cuộc gọi</Text></TouchableOpacity>}
    </View>;
}

export default function VideoCallScreen({ route, navigation }) {
    const { myId, myUsername, myAvatarUrl, friendId, friendUsername, friendAvatarUrl, isCaller, callType = 'video' } = route.params;
    const audioOnly = callType === 'audio';
    const [localStream, setLocalStream] = useState(null);
    const [remoteStream, setRemoteStream] = useState(null);
    const [remoteVideoRevision, setRemoteVideoRevision] = useState(0);
    const [isMicMuted, setIsMicMuted] = useState(false);
    const [isCameraOff, setIsCameraOff] = useState(audioOnly);
    const [isFrontCamera, setIsFrontCamera] = useState(true);
    const [isSpeakerOn, setIsSpeakerOn] = useState(true);
    const [callStatus, setCallStatus] = useState('Đang kết nối...');

    const localStreamRef = useRef(null);
    const remoteStreamRef = useRef(null);
    const peerRef = useRef(null);
    const subscriptionRef = useRef(null);
    const pendingIceCandidates = useRef([]);
    const endedRef = useRef(false);
    const shouldSendEnd = useRef(true);
    const callTimerRef = useRef(null);
    const videoStatsTimerRef = useRef(null);
    const mounted = useRef(true);
    const offerStarted = useRef(false);
    const signalQueue = useRef(Promise.resolve());

    const sendSignal = (type, extra = {}) => {
        const client = global.stompClient;
        if (!client?.connected) return false;
        client.send('/app/call.signal', {}, JSON.stringify({
            type,
            fromUserId: myId,
            toUserId: friendId,
            fromUsername: myUsername,
            fromAvatarUrl: myAvatarUrl || null,
            callType,
            ...extra,
        }));
        return true;
    };

    const flushIceCandidates = async (peer) => {
        const candidates = pendingIceCandidates.current.splice(0);
        for (const candidate of candidates) {
            try {
                await peer.addIceCandidate(new RTCIceCandidate(candidate));
            } catch (error) {
                console.log('Không thể thêm ICE candidate đang chờ:', error.message);
            }
        }
    };

    const createPeer = () => {
        if (peerRef.current) return peerRef.current;
        const peer = new RTCPeerConnection({
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                ...(process.env.EXPO_PUBLIC_TURN_URL ? [{ urls: process.env.EXPO_PUBLIC_TURN_URL, username: process.env.EXPO_PUBLIC_TURN_USERNAME, credential: process.env.EXPO_PUBLIC_TURN_CREDENTIAL }] : []),
                // Thêm TURN của bạn ở đây khi đã dựng coturn:
                // { urls: 'turn:turn.example.com:3478', username: 'user', credential: 'password' },
            ],
        });
        localStreamRef.current?.getTracks().forEach(track => peer.addTrack(track, localStreamRef.current));
        peer.onicecandidate = event => {
            if (event.candidate) sendSignal('ICE_CANDIDATE', { candidate: event.candidate.toJSON() });
        };
        peer.ontrack = event => {
            if (endedRef.current || !mounted.current) return;
            if (Platform.OS !== 'web') {
                // Native mediaStreamAddTrack only accepts application-created streams.
                // Audio plays through the peer; give RTCView its own video stream.
                if (event.track?.kind !== 'video') return;
                const stream = remoteStreamRef.current || new MediaStream();
                stream.getVideoTracks().forEach(track => {
                    if (track.id !== event.track.id) stream.removeTrack(track);
                });
                if (!stream.getTracks().some(track => track.id === event.track.id)) stream.addTrack(event.track);
                remoteStreamRef.current = stream;
                setRemoteStream(stream);
                setRemoteVideoRevision(value => value + 1);
                console.info('[Gọi video] Nhận video native:', { trackId: event.track.id, streamURL: stream.toURL() });
                return;
            }
            // Audio may arrive before video, and Unified Plan can omit streams.
            // Keep all tracks together and reattach the native renderer when video arrives.
            const stream = remoteStreamRef.current || event.streams?.[0] || new MediaStream();
            const tracks = [...(event.streams?.[0]?.getTracks() || []), event.track].filter(Boolean);
            tracks.forEach(track => {
                if (!stream.getTracks().some(existing => existing.id === track.id)) stream.addTrack(track);
            });
            remoteStreamRef.current = stream;
            setRemoteStream(stream);
            if (event.track?.kind === 'video') setRemoteVideoRevision(value => value + 1);
        };
        peer.onconnectionstatechange = () => {
            if (peer.connectionState === 'connected') {
                setCallStatus('Đang gọi');
                if (!audioOnly) {
                    clearTimeout(videoStatsTimerRef.current);
                    videoStatsTimerRef.current = setTimeout(async () => {
                        if (endedRef.current || peerRef.current !== peer) return;
                        try {
                            const stats = await peer.getStats();
                            const video = [...stats.values()].filter(report => (report.kind || report.mediaType) === 'video'
                                && ['inbound-rtp', 'outbound-rtp'].includes(report.type)).map(report => ({
                                direction: report.type, codec: stats.get(report.codecId)?.mimeType,
                                bytesReceived: report.bytesReceived, framesReceived: report.framesReceived,
                                framesDecoded: report.framesDecoded, framesSent: report.framesSent,
                            }));
                            console.info('[Gọi video] Video RTP:', { platform: Platform.OS, video });
                        } catch (error) { console.info('[Gọi video] Không đọc được thống kê:', error.message); }
                    }, 3000);
                }
            }
            if (peer.connectionState === 'failed') setCallStatus('Kết nối thất bại');
        };
        peerRef.current = peer;
        return peer;
    };

    const handleSignal = async (signal) => {
        if (endedRef.current || !mounted.current) return;
        if (String(signal.fromUserId) !== String(friendId) || String(signal.toUserId) !== String(myId)) return;

        if (signal.type === 'CALL_ACCEPT' && isCaller) {
            if (offerStarted.current) return;
            offerStarted.current = true;
            if (callTimerRef.current) clearTimeout(callTimerRef.current);
            setCallStatus('Đang thiết lập cuộc gọi...');
            try {
                const peer = createPeer();
                const offer = await peer.createOffer();
                await peer.setLocalDescription(offer);
                sendSignal('OFFER', { sdp: offer });
            } catch (error) {
                if (endedRef.current || !mounted.current) return;
                notify('Không thể bắt đầu cuộc gọi', error.message);
                endCall();
            }
            return;
        }

        if (signal.type === 'CALL_REJECT') {
            shouldSendEnd.current = false;
            endedRef.current = true;
            if (callTimerRef.current) clearTimeout(callTimerRef.current);
            cleanupCall();
            notify('Cuộc gọi bị từ chối', signal.reason || 'Bạn của bạn hiện không thể nghe máy.');
            navigation.goBack();
            return;
        }

        if (signal.type === 'CALL_END') {
            shouldSendEnd.current = false;
            endedRef.current = true;
            cleanupCall();
            navigation.goBack();
            return;
        }

        try {
            if (signal.type === 'OFFER' && signal.sdp) {
                const peer = createPeer();
                await peer.setRemoteDescription(new RTCSessionDescription(signal.sdp));
                await flushIceCandidates(peer);
                const answer = await peer.createAnswer();
                await peer.setLocalDescription(answer);
                sendSignal('ANSWER', { sdp: answer });
                setCallStatus('Đang kết nối...');
            } else if (signal.type === 'ANSWER' && signal.sdp && peerRef.current) {
                await peerRef.current.setRemoteDescription(new RTCSessionDescription(signal.sdp));
                await flushIceCandidates(peerRef.current);
                setCallStatus('Đang kết nối...');
            } else if (signal.type === 'ICE_CANDIDATE' && signal.candidate) {
                if (peerRef.current?.remoteDescription) {
                    await peerRef.current.addIceCandidate(new RTCIceCandidate(signal.candidate));
                } else {
                    pendingIceCandidates.current.push(signal.candidate);
                }
            }
        } catch (error) {
            console.log('Lỗi xử lý tín hiệu cuộc gọi:', error.message);
        }
    };

    const cleanupCall = () => {
        clearTimeout(videoStatsTimerRef.current);
        videoStatsTimerRef.current = null;
        if (callTimerRef.current) clearTimeout(callTimerRef.current);
        callTimerRef.current = null;
        try { subscriptionRef.current?.unsubscribe(); } catch (_) { }
        subscriptionRef.current = null;
        if (Platform.OS !== 'web') remoteStreamRef.current?.release?.(false);
        if (peerRef.current) {
            peerRef.current.onicecandidate = null;
            peerRef.current.ontrack = null;
            peerRef.current.onconnectionstatechange = null;
            peerRef.current.close();
            peerRef.current = null;
        }
        localStreamRef.current?.getTracks().forEach(track => track.stop());
        localStreamRef.current = null;
        remoteStreamRef.current = null;
        if (mounted.current) { setLocalStream(null); setRemoteStream(null); }
        pendingIceCandidates.current = [];
        try { InCallManager?.stop(); } catch (_) { }
        if (global.activeVideoCall && String(global.activeVideoCall.friendId) === String(friendId)) {
            global.activeVideoCall = null;
        }
    };

    const endCall = () => {
        if (endedRef.current) return;
        endedRef.current = true;
        if (shouldSendEnd.current) sendSignal('CALL_END');
        cleanupCall();
        navigation.goBack();
    };

    useEffect(() => {
        mounted.current = true;
        endedRef.current = false;
        if (isExpoGo && Platform.OS !== 'web') {
            notify('Cần bản development build', 'Expo Go không hỗ trợ gọi bằng WebRTC.');
            endCall();
            return undefined;
        }
        if (!mediaDevices?.getUserMedia || !RTCPeerConnection) {
            notify('Không thể gọi', 'Trình duyệt cần hỗ trợ WebRTC và mở ứng dụng bằng HTTPS hoặc localhost.');
            endCall();
            return undefined;
        }
        const client = global.stompClient;
        if (!client?.connected) {
            if (global.activeVideoCall && String(global.activeVideoCall.friendId) === String(friendId)) {
                global.activeVideoCall = null;
            }
            notify('Mất kết nối', 'Kết nối chat chưa sẵn sàng. Hãy quay lại và thử lại.');
            navigation.goBack();
            return undefined;
        }

        subscriptionRef.current = client.subscribe(`/topic/call.${myId}`, message => {
            signalQueue.current = signalQueue.current.then(() => handleSignal(JSON.parse(message.body))).catch(error => console.log('Lỗi tín hiệu:', error.message));
        });

        const startCall = async () => {
            try {
                const stream = await mediaDevices.getUserMedia({ audio: true, video: audioOnly ? false : { facingMode: 'user' } });
                if (endedRef.current) {
                    stream.getTracks().forEach(track => track.stop());
                    return;
                }
                localStreamRef.current = stream;
                setLocalStream(stream);
                InCallManager?.start({ media: audioOnly ? 'audio' : 'video' });
                InCallManager?.setForceSpeakerphoneOn(true);
                InCallManager?.setSpeakerphoneOn?.(true);
                if (isCaller) {
                    if (!sendSignal('CALL_REQUEST')) throw new Error('Mất kết nối chat.');
                    callTimerRef.current = setTimeout(() => { if (!endedRef.current) { notify('Không có phản hồi', 'Cuộc gọi đã kết thúc sau 30 giây.'); endCall(); } }, 30000);
                } else if (!sendSignal('CALL_ACCEPT')) throw new Error('Mất kết nối chat.');
                setCallStatus(isCaller ? 'Đang đổ chuông...' : 'Đang kết nối...');
            } catch (error) {
                if (endedRef.current) return;
                notify('Không thể bắt đầu cuộc gọi', 'Kiểm tra kết nối và quyền micro/camera trong trình duyệt hoặc cài đặt ứng dụng.');
                shouldSendEnd.current = true;
                endCall();
            }
        };
        startCall();

        return () => {
            mounted.current = false;
            if (!endedRef.current && shouldSendEnd.current) sendSignal('CALL_END');
            endedRef.current = true;
            cleanupCall();
        };
    }, []);

    const toggleMic = () => {
        const nextMuted = !isMicMuted;
        localStreamRef.current?.getAudioTracks().forEach(track => { track.enabled = !nextMuted; });
        setIsMicMuted(nextMuted);
    };

    const toggleCamera = () => {
        const nextOff = !isCameraOff;
        localStreamRef.current?.getVideoTracks().forEach(track => { track.enabled = !nextOff; });
        setIsCameraOff(nextOff);
    };

    const switchCamera = () => {
        localStreamRef.current?.getVideoTracks().forEach(track => track._switchCamera?.());
        setIsFrontCamera(value => !value);
    };

    const toggleSpeaker = () => {
        const nextOn = !isSpeakerOn;
        try {
            InCallManager?.setForceSpeakerphoneOn(nextOn);
            InCallManager?.setSpeakerphoneOn?.(nextOn);
        } catch (_) { }
        setIsSpeakerOn(nextOn);
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" backgroundColor="#000" />
            {remoteStream && !audioOnly ? (
                Platform.OS === 'web' ? <BrowserCallMedia stream={remoteStream} muted={!isSpeakerOn} style={styles.remoteVideo} /> : <NativeCallVideo key={remoteVideoRevision} streamURL={remoteStream.toURL()} style={styles.remoteNativeVideo} zOrder={0} />
            ) : (
                <View style={styles.waitingView}>
                    <Avatar uri={friendAvatarUrl} name={friendUsername} size={104} />
                    <Text style={styles.friendName}>{friendUsername}</Text>
                    <Text style={styles.callStatus}>{callStatus}</Text>
                </View>
            )}
            {remoteStream && audioOnly && Platform.OS === 'web' && <BrowserCallMedia stream={remoteStream} audioOnly muted={!isSpeakerOn} style={styles.audioMedia} />}
            {localStream && !isCameraOff && !audioOnly && (
                Platform.OS === 'web' ? <BrowserCallMedia stream={localStream} muted mirror style={styles.localVideo} /> : <NativeCallVideo streamURL={localStream.toURL()} style={styles.localVideo} mirror={isFrontCamera} zOrder={1} />
            )}
            <View style={styles.topBar}>
                <Text style={styles.topName}>{friendUsername}</Text>
                <Text style={styles.topStatus}>{callStatus}</Text>
            </View>
            <View style={styles.controls}>
                <TouchableOpacity style={[styles.controlButton, isMicMuted && styles.controlOff]} onPress={toggleMic} accessibilityRole="button" accessibilityLabel={isMicMuted ? 'Bật micro' : 'Tắt micro'}>
                    <Ionicons name={isMicMuted ? 'mic-off' : 'mic'} size={23} color="white" />
                </TouchableOpacity>
                {!audioOnly && <TouchableOpacity style={[styles.controlButton, isCameraOff && styles.controlOff]} onPress={toggleCamera} accessibilityRole="button" accessibilityLabel={isCameraOff ? 'Bật camera' : 'Tắt camera'}>
                    <Ionicons name={isCameraOff ? 'videocam-off' : 'videocam'} size={23} color="white" />
                </TouchableOpacity>}
                {!audioOnly && Platform.OS !== 'web' && <TouchableOpacity style={styles.controlButton} onPress={switchCamera}>
                    <Ionicons name="camera-reverse" size={23} color="white" />
                </TouchableOpacity>}
                <TouchableOpacity style={[styles.controlButton, !isSpeakerOn && styles.controlOff]} onPress={toggleSpeaker} accessibilityRole="button" accessibilityLabel={isSpeakerOn ? 'Tắt âm thanh' : 'Bật âm thanh'}>
                    <Ionicons name={isSpeakerOn ? 'volume-high' : 'volume-mute'} size={23} color="white" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.controlButton, styles.endButton]} onPress={endCall} accessibilityRole="button" accessibilityLabel="Kết thúc cuộc gọi">
                    <Ionicons name="call" size={23} color="white" />
                </TouchableOpacity>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    audioMedia: { position: 'absolute', left: 20, right: 20, top: 110, height: 48 },
    resumeAudio: { position: 'absolute', top: 0, alignSelf: 'center', backgroundColor: '#5865F2', borderRadius: 8, padding: 10 },
    container: { flex: 1, backgroundColor: '#202225' },
    remoteVideo: { ...StyleSheet.absoluteFillObject },
    remoteNativeVideo: { flex: 1, width: '100%' },
    waitingView: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2f3136' },
    friendName: { color: 'white', fontSize: 22, fontWeight: '700', marginTop: 18 },
    callStatus: { color: '#b9bbbe', fontSize: 15, marginTop: 8 },
    topBar: { position: 'absolute', top: 54, alignSelf: 'center', alignItems: 'center' },
    topName: { color: 'white', fontSize: 18, fontWeight: '700' },
    topStatus: { color: '#dcddde', fontSize: 13, marginTop: 4 },
    localVideo: { position: 'absolute', top: 104, right: 16, width: 112, height: 158, borderRadius: 12, overflow: 'hidden', backgroundColor: '#202225' },
    controls: { position: 'absolute', bottom: 38, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 13 },
    controlButton: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#4f545c', alignItems: 'center', justifyContent: 'center' },
    controlOff: { backgroundColor: '#ed4245' },
    endButton: { backgroundColor: '#ed4245', width: 62, height: 62, borderRadius: 31, transform: [{ rotate: '135deg' }] },
});
