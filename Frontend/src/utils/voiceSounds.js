import { createAudioPlayer } from 'expo-audio';

const sounds = {
    join: require('../../assets/sounds/voice-join.wav'),
    leave: require('../../assets/sounds/voice-leave.wav'),
};
const lastPlayed = {};

// Âm báo ngắn tự giải phóng; tiếng rời phòng vẫn phát hết sau khi tháo màn hình.
export function playVoiceSound(kind) {
    if (!sounds[kind] || Date.now() - (lastPlayed[kind] || 0) < 250) return;
    lastPlayed[kind] = Date.now();
    let player, subscription, timer, disposed = false;
    const dispose = () => {
        if (disposed) return;
        disposed = true;
        clearTimeout(timer);
        try { subscription?.remove(); player?.remove(); } catch { }
    };
    try {
        player = createAudioPlayer(sounds[kind], { keepAudioSessionActive: true });
        player.volume = 0.4;
        subscription = player.addListener('playbackStatusUpdate', status => { if (status.didJustFinish || status.error) dispose(); });
        timer = setTimeout(dispose, 1800);
        const result = player.play();
        result?.catch?.(dispose);
    } catch { dispose(); }
}
