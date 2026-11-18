import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMessageEvent, sameGroup, toggleReaction, reactionsOf } from '../src/web/chatModel.js';

test('Socket echoes and edits replace existing messages without duplication', () => {
    const first = { id: 1, senderId: 3, timestamp: '2026-11-18T10:00:00', content: 'before' };
    const second = { id: 2, senderId: 3, timestamp: '2026-11-18T10:01:00', content: 'second' };
    let messages = applyMessageEvent([second], first);
    messages = applyMessageEvent(messages, first);
    assert.deepEqual(messages.map(item => item.id), [1, 2]);
    messages = applyMessageEvent(messages, { action: 'UPDATE', message: { ...first, content: 'edited' } });
    assert.equal(messages[0].content, 'edited');
    messages = applyMessageEvent(messages, { action: 'DELETE', id: '1' });
    assert.deepEqual(messages.map(item => item.id), [2]);
});
test('Grouping respects sender, five-minute gap, replies and date boundaries', () => {
    const first = { senderId: 1, timestamp: '2026-11-18T23:58:00' };
    assert(sameGroup({ sender: { id: '1' }, timestamp: '2026-11-18T23:59:00' }, first));
    assert(!sameGroup({ senderId: 2, timestamp: '2026-11-18T23:59:00' }, first));
    assert(!sameGroup({ senderId: 1, timestamp: '2026-11-19T00:00:00' }, first));
    assert(!sameGroup({ senderId: 1, timestamp: '2026-11-18T23:59:00', replyToId: 4 }, first));
    assert(!sameGroup({ senderId: 1, timestamp: '2026-11-18T23:58:00' }, { ...first, timestamp: '2026-11-18T23:53:00' }));
});
test('Reaction toggles normalize string/numeric IDs and preserve other participants', () => {
    const message = { id: 1, reactions: '{"❤️":[1,2]}' };
    const removed = toggleReaction(message, '❤️', '1');
    assert.deepEqual(removed.reactions['❤️'], [2]);
    const added = toggleReaction(removed, '❤️', '1');
    assert.deepEqual(added.reactions['❤️'], [2, '1']);
    assert.equal(message.reactions, '{"❤️":[1,2]}');
    assert.deepEqual(toggleReaction({ reactions: { '👍': [1] } }, '👍', 1).reactions, {});
    assert.deepEqual(reactionsOf('broken JSON'), {});
});
