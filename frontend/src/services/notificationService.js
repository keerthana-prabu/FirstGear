// In-app notifications service.

import { Notification } from '../borm/index.js';
import { requireUserId } from './authService.js';

export async function fetchMyNotifications() {
  const rows = await Notification.findAll({
    where: { user: requireUserId() },
    sort: '-created',
  });
  return rows.map((n) => n.toJSON());
}

export async function unreadCount() {
  const rows = await Notification.findAll({
    where: [
      { field: 'user', op: '=', value: requireUserId() },
      { field: 'read', op: '=', value: false },
    ],
  });
  return rows.length;
}

export async function markRead(notificationId) {
  const updated = await Notification.update(notificationId, { read: true });
  return updated.toJSON();
}

export async function markAllRead() {
  const unread = await Notification.findAll({
    where: [
      { field: 'user', op: '=', value: requireUserId() },
      { field: 'read', op: '=', value: false },
    ],
  });
  await Promise.all(unread.map((n) => Notification.update(n.id, { read: true })));
  return unread.length;
}
