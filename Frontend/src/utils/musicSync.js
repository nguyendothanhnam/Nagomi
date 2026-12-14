// Server timestamps are translated using the midpoint of an authenticated REST round trip.
export function musicTargetSeconds(state, localNow, clockOffset = 0) {
    const playing = state.playing === true || state.isPlaying === true;
    const elapsed = playing ? Math.max(0, localNow + clockOffset - state.serverTime) : 0;
    const position = Math.max(0, (Number(state.position) || 0) + elapsed) / 1000;
    const duration = (Number(state.duration) || 0) / 1000;
    return duration > 0 ? (state.loop ? position % duration : Math.min(position, duration)) : position;
}

export function isOlderMusicState(incoming, current) {
    return incoming.revision < current.revision
        || (incoming.revision === current.revision && incoming.serverTime <= current.serverTime);
}

export function orderMusicQueue(playlist, queue) {
    const ranks = new Map(queue.map((id, index) => [String(id), index]));
    return [...playlist].sort((a, b) => (ranks.get(String(a.id)) ?? Infinity) - (ranks.get(String(b.id)) ?? Infinity));
}
