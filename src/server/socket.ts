import type { Server as SocketIOServer } from 'socket.io';

let ioInstance: SocketIOServer | null = null;

export function setSocketServer(io: SocketIOServer) {
  ioInstance = io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

export function emitQueueUpdate(officeId: number, payload: Record<string, unknown>) {
  if (!ioInstance) return;
  ioInstance.to(`office:${officeId}`).emit('queue:updated', { officeId, ...payload });
  ioInstance.to('role:admin').emit('queue:updated', { officeId, ...payload });
}

export function emitTokenCalled(officeId: number, citizenUserId: number | null, payload: Record<string, unknown>) {
  if (!ioInstance) return;
  ioInstance.to(`office:${officeId}`).emit('token:called', { officeId, ...payload });
  if (citizenUserId) {
    ioInstance.to(`user:${citizenUserId}`).emit('token:called', { officeId, ...payload });
  }
  ioInstance.to(`office:${officeId}`).emit('iot:display_update', { officeId, ...payload });
  ioInstance.to('role:admin').emit('iot:display_update', { officeId, ...payload });
}

export function emitIotDisplayUpdate(officeId: number, payload: Record<string, unknown>) {
  if (!ioInstance) return;
  ioInstance.to(`office:${officeId}`).emit('iot:display_update', { officeId, ...payload });
  ioInstance.to('role:admin').emit('iot:display_update', { officeId, ...payload });
}

export function emitUserNotification(userId: number, payload: Record<string, unknown>) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit('notification:new', payload);
}

export function emitUserReminder(userId: number, payload: Record<string, unknown>) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit('reminder:updated', payload);
}

export function emitHolidaysUpdated(payload: Record<string, unknown>) {
  if (!ioInstance) return;
  ioInstance.emit('holidays:updated', payload);
}

