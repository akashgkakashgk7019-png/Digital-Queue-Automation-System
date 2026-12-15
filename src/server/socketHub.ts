import type { Server as SocketIOServer } from 'socket.io';

let ioInstance: SocketIOServer | null = null;

export function setSocketServer(io: SocketIOServer) {
  ioInstance = io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

export interface TokenCalledPayload {
  tokenId: number;
  tokenNumber: string;
  counterNumber: string;
  officeId: number;
  officeName: string;
  departmentName: string;
  serviceName: string;
  citizenUserId: number;
  announcementEn: string;
  announcementKn: string;
  calledAt: string;
  deviceCodes: string[];
}

export function emitQueueUpdated(officeId: number, payload: Record<string, unknown>) {
  if (!ioInstance) return;
  ioInstance.to(`office:${officeId}`).emit('queue:updated', { officeId, ...payload });
  ioInstance.to('role:admin').emit('queue:updated', { officeId, ...payload });
}

export function emitTokenCalled(payload: TokenCalledPayload) {
  if (!ioInstance) return;
  ioInstance.to(`office:${payload.officeId}`).emit('token:called', payload);
  ioInstance.to(`user:${payload.citizenUserId}`).emit('token:called', payload);
  ioInstance.to('role:admin').emit('token:called', payload);
  for (const code of payload.deviceCodes) {
    ioInstance.to(`iot:${code}`).emit('iot:display_update', payload);
  }
  ioInstance.to(`office:${payload.officeId}`).emit('iot:display_update', payload);
}

export function emitUserNotification(userId: number, notification: Record<string, unknown>) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit('notification:new', notification);
}
