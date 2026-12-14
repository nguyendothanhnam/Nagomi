const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const source = babel.transformSync(fs.readFileSync(path.join(__dirname, '../src/screens/VideoCallScreen.js'), 'utf8'), {
    babelrc: false, configFile: false,
    plugins: ['@babel/plugin-transform-react-jsx', '@babel/plugin-transform-modules-commonjs'],
}).code;

for (const streamless of [false, true]) test(`Android renders video in an owned stream (${streamless ? 'streamless' : 'separate remote audio/video streams'})`, async () => {
    let active;
    const timers = new Map(); let timerId = 0;
    const react = {
        createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
        useRef(value) {
            const index = active.cursor++;
            return active.slots[index] ||= { current: value };
        },
        useState(initial) {
            const owner = active, index = owner.cursor++;
            if (!(index in owner.slots)) owner.slots[index] = initial;
            return [owner.slots[index], value => { owner.slots[index] = typeof value === 'function' ? value(owner.slots[index]) : value; }];
        },
        useEffect(callback, deps) {
            const owner = active, index = owner.cursor++;
            const previous = owner.effects[index];
            if (!previous || deps.some((value, i) => value !== previous.deps[i])) {
                owner.pending.push(() => {
                    previous?.cleanup?.();
                    owner.effects[index] = { deps, cleanup: callback() };
                });
            }
        },
    };
    const streams = [];
    class Stream {
        constructor(tracks = []) { this.tracks = [...tracks]; this.id = streams.length; streams.push(this); }
        getTracks() { return [...this.tracks]; }
        getAudioTracks() { return this.tracks.filter(t => t.kind === 'audio'); }
        getVideoTracks() { return this.tracks.filter(t => t.kind === 'video'); }
        addTrack(track) { assert(!this.remote, 'native cannot add tracks to a remote stream'); this.tracks.push(track); }
        removeTrack(track) { this.tracks = this.tracks.filter(t => t !== track); }
        toURL() { return 'native-stream-' + this.id; }
        release(stopTracks) { this.released = true; assert.equal(stopTracks, false); }
    }
    const local = new Stream([{ id: 'local-video', kind: 'video', stop() {} }]);
    let peer, subscription;
    class Peer {
        constructor() { peer = this; }
        addTrack() {}
        async setRemoteDescription(value) { this.remoteDescription = value; }
        async createAnswer() { return { type: 'answer', sdp: 'test' }; }
        async setLocalDescription() {}
        close() {}
    }
    const rn = { Platform: { OS: 'android' }, StyleSheet: { create: x => x }, View: 'View' };
    const modules = {
        react, 'react-native': rn, '@expo/vector-icons': { Ionicons: 'Icon' },
        expo: { isRunningInExpoGo: () => false }, '../components/Avatar': 'Avatar',
        '../utils/notifications': { notify() {} },
        'react-native-incall-manager': { default: { start() {}, stop() {}, setForceSpeakerphoneOn() {} } },
        'react-native-webrtc': { mediaDevices: { getUserMedia: async () => local }, MediaStream: Stream,
            RTCPeerConnection: Peer, RTCView: 'RTCView', RTCSessionDescription: class { constructor(value) { Object.assign(this, value); } } },
    };
    const appGlobal = { stompClient: { connected: true, send() {}, subscribe(topic, handler) { subscription = handler; return { unsubscribe() {} }; } } };
    const module = { exports: {} };
    new Function('require', 'module', 'exports', 'React', 'global', 'process', 'setTimeout', 'clearTimeout', source)(
        name => { assert(name in modules, name); return modules[name]; }, module, module.exports, react, appGlobal, { env: {} },
        (callback, delay) => { timers.set(++timerId, { callback, delay }); return timerId; }, id => timers.delete(id));
    function mount(component, props) {
        const owner = { cursor: 0, slots: [], effects: [], pending: [] };
        owner.render = () => { active = owner; owner.cursor = 0; const tree = component(props); owner.pending.splice(0).forEach(fn => fn()); return tree; };
        owner.unmount = () => owner.effects.forEach(effect => effect?.cleanup?.());
        owner.render(); return owner;
    }
    const findAll = (node, predicate) => !node || typeof node !== 'object' ? [] : [
        ...(predicate(node) ? [node] : []), ...(node.props?.children || []).flat(Infinity).flatMap(child => findAll(child, predicate)),
    ];
    const screen = mount(module.exports.default, { route: { params: { myId: 2, friendId: 1, callType: 'video', isCaller: false } }, navigation: { goBack() {} } });
    await new Promise(resolve => setImmediate(resolve));
    subscription({ body: JSON.stringify({ fromUserId: 1, toUserId: 2, type: 'OFFER', sdp: { type: 'offer' } }) });
    await new Promise(resolve => setImmediate(resolve));
    const audio = { id: 'remote-audio', kind: 'audio' }, video = { id: 'remote-video', kind: 'video' };
    const audioStream = new Stream([audio]), videoStream = new Stream([video]);
    audioStream.remote = videoStream.remote = true;
    peer.ontrack({ track: audio, streams: streamless ? [] : [audioStream] });
    const before = findAll(screen.render(), node => node.type?.name === 'NativeCallVideo' && node.props.zOrder === 0)[0];
    assert.equal(before, undefined, 'audio alone does not mount an empty native video renderer');
    peer.ontrack({ track: video, streams: streamless ? [] : [videoStream] });
    const layers = findAll(screen.render(), node => node.type?.name === 'NativeCallVideo');
    const remote = layers.find(node => node.props.zOrder === 0), preview = layers.find(node => node.props.zOrder === 1);
    const owned = streams.find(stream => stream.toURL() === remote.props.streamURL);
    assert(!owned.remote, 'RTCView receives an application-owned stream registered with native');
    assert.deepEqual(owned.getTracks(), [video]);
    assert.equal(remote.props.style.flex, 1, 'full-screen video participates in native layout');
    assert(preview, 'local preview has its own Android surface layer');
    const renderer = mount(remote.type, remote.props);
    assert.equal(findAll(renderer.render(), node => node.type === 'RTCView').length, 0);
    renderer.render().props.onLayout({ nativeEvent: { layout: { width: 360, height: 720 } } });
    for (const [id, timer] of timers) if (timer.delay === 250) { timers.delete(id); timer.callback(); }
    const view = findAll(renderer.render(), node => node.type === 'RTCView')[0];
    assert.deepEqual(view.props.style, { width: 360, height: 720 });
    assert.equal(view.props.zOrder, 0);
    view.props.onDimensionsChange({ nativeEvent: { width: 640, height: 480 } });
    for (const [id, timer] of timers) if (timer.delay === 1800) { timers.delete(id); timer.callback(); }
    assert.equal(findAll(renderer.render(), node => node.type === 'RTCView')[0].props.key, view.props.key, 'received frames prevent unnecessary remounts');
    renderer.unmount(); screen.unmount();
    assert(owned.released, 'owned video stream is released when the call ends');
    assert(!videoStream.released, 'peer-owned remote streams are not released by the renderer');
    assert.equal(timers.size, 0, 'all renderer timers are cleaned up');
});
