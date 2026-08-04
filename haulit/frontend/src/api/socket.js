import { io } from 'socket.io-client';

const socketURL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:4000';

let socket = null;

/** Lazily creates a single shared socket connection, authenticated via the same httpOnly cookie as REST calls. */
export function getSocket() {
  if (!socket) {
    socket = io(socketURL, {
      withCredentials: true,
      autoConnect: true,
      reconnection: true,
      reconnectionDelay: 1000,
    });
  }
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
