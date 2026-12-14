import assert from 'node:assert/strict';
import test from 'node:test';
import { emitPresence, getPresenceRecipientIds } from '../utils/presence.js';

test('presence updates are hidden when online visibility is nobody', () => {
  assert.deepEqual(getPresenceRecipientIds({
    userId: 'user-a',
    onlineVisibility: 'nobody',
    contactIds: ['user-b'],
  }), []);
});

test('presence recipients are deduplicated contacts excluding self and blocked users', () => {
  assert.deepEqual(getPresenceRecipientIds({
    userId: 'user-a',
    onlineVisibility: 'everyone',
    contactIds: ['user-a', 'user-b', 'user-b', 'user-c'],
    blockedUserIds: ['user-c'],
  }), ['user-b']);
});

test('presence updates are emitted only to the selected user rooms', () => {
  const emissions = [];
  const io = {
    to(room) {
      return {
        emit(event, payload) {
          emissions.push({ room, event, payload });
        },
      };
    },
  };

  emitPresence(io, ['user-b', 'user-c'], 'user_online', 'user-a');

  assert.deepEqual(emissions, [
    { room: 'user:user-b', event: 'user_online', payload: 'user-a' },
    { room: 'user:user-c', event: 'user_online', payload: 'user-a' },
  ]);
});
