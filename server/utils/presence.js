export function getPresenceRecipientIds({
  userId,
  onlineVisibility,
  contactIds,
  blockedUserIds = [],
}) {
  if (onlineVisibility === 'nobody') return [];

  const blockedIds = new Set(blockedUserIds.map(String));
  return [...new Set(contactIds.map(String))]
    .filter((id) => id !== String(userId) && !blockedIds.has(id));
}

export function emitPresence(io, recipientIds, event, payload) {
  for (const recipientId of recipientIds) {
    io.to(`user:${recipientId}`).emit(event, payload);
  }
}
