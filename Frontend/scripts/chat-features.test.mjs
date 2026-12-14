import test from 'node:test';
import assert from 'node:assert/strict';
import { chatKey, mergeChatMessages, mentionAt, insertMention, messageParts, chatPreview, setChatView, removeChatView, isChatReading } from '../src/utils/chatActivity.js';

test('Older-page merges retain latest updates, deduplicate echoes and respect deleted IDs', () => {
    const page = [{ id: 3, content: 'old copy' }, { id: 2 }, { id: 1 }];
    const current = [{ id: '3', content: 'edited live' }, { id: 4 }];
    const merged = mergeChatMessages(page, current, new Set(['2']));
    assert.deepEqual(merged.map(message => message.id), [4, '3', 1]);
    assert.equal(merged[1].content, 'edited live');
});
test('Mention suggestions follow the caret without treating email addresses or tokens as new mentions', () => {
    assert.deepEqual(mentionAt('hello @na', 9), { start: 6, end: 9, query: 'na' });
    assert.equal(mentionAt('user@example.com', 16), null);
    assert.equal(mentionAt('@[Nam](2)', 9), null);
    assert.equal(mentionAt('hi @nam text', 7).query, 'nam');
});
test('Mentions store stable IDs even if display names collide and preserve surrounding draft text', () => {
    const inserted = insertMention('Hi @na later', { start: 3, end: 6 }, { id: 42, username: 'Nam' });
    assert.equal(inserted.text, 'Hi @[Nam](42)  later');
    assert.equal(inserted.cursor, 14);
    assert.deepEqual(messageParts(inserted.text)[1], { text: '@Nam', userId: '42' });
    assert.equal(chatPreview({ type: 'TEXT', content: inserted.text }), 'Hi @Nam  later');
});
test('Unread notification suppression distinguishes conversation, visibility and overlapping mounted routes', () => {
    const main = Symbol('main'); const chat = Symbol('chat');
    setChatView(main, chatKey('CHANNEL', 10), true);
    assert(isChatReading('CHANNEL:10')); assert(!isChatReading('PRIVATE:10'));
    setChatView(main, 'CHANNEL:10', false); assert(!isChatReading('CHANNEL:10'));
    setChatView(chat, 'CHANNEL:10', true); removeChatView(main); assert(isChatReading('CHANNEL:10'));
    removeChatView(chat); assert(!isChatReading('CHANNEL:10'));
});
