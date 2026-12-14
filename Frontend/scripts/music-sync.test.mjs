import test from 'node:test';
import assert from 'node:assert/strict';
import { musicTargetSeconds, isOlderMusicState, orderMusicQueue } from '../src/utils/musicSync.js';

test('Playback compensates for clock difference and time spent loading', () => {
    const state = { playing: true, position: 10000, serverTime: 50000, duration: 60000 };
    assert.equal(musicTargetSeconds(state, 47000, 5000), 12);
    assert.equal(musicTargetSeconds(state, 50000, 5000), 15);
    assert.equal(musicTargetSeconds({ ...state, playing: false }, 50000, 5000), 10);
});

test('Looping wraps position and finished tracks clamp to duration', () => {
    const state = { playing: true, position: 59000, serverTime: 1000, duration: 60000 };
    assert.equal(musicTargetSeconds(state, 4000), 60);
    assert.equal(musicTargetSeconds({ ...state, loop: true }, 4000), 2);
});

test('Delayed REST replies and duplicate broadcasts cannot overwrite newer state', () => {
    const current = { revision: 5, serverTime: 1000 };
    assert(isOlderMusicState({ revision: 4, serverTime: 2000 }, current));
    assert(isOlderMusicState({ revision: 5, serverTime: 999 }, current));
    assert(isOlderMusicState(current, current));
    assert(!isOlderMusicState({ revision: 5, serverTime: 1001 }, current));
    assert(!isOlderMusicState({ revision: 6, serverTime: 1000 }, current));
});

test('Server queue order handles numeric IDs and newly uploaded tracks', () => {
    const songs = [{ id: 1 }, { id: 2 }, { id: 3 }];
    assert.deepEqual(orderMusicQueue(songs, ['2', 1]).map(song => song.id), [2, 1, 3]);
    assert.deepEqual(songs.map(song => song.id), [1, 2, 3]);
});
