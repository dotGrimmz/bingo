import { ReactNode, createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { getSocket } from '../lib/socket';

interface SocketProviderProps {
  userId: string | null;
  children: ReactNode;
}

const SocketContext = createContext<Socket | null>(null);

export function SocketProvider({ userId, children }: SocketProviderProps) {
  const socket = useMemo(() => getSocket(), []);
  const [isConnected, setIsConnected] = useState(socket.connected);

  useEffect(() => {
    if (!userId) {
      return;
    }

    const handleConnect = () => setIsConnected(true);
    const handleDisconnect = () => setIsConnected(false);

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);

    if (!socket.connected) {
      socket.auth = { uid: userId };
      socket.connect();
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
    };
  }, [socket, userId]);

  return (
    <SocketContext.Provider value={isConnected ? socket : null}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const socket = useContext(SocketContext);
  if (!socket) {
    throw new Error('Socket connection unavailable. Ensure SocketProvider is mounted and connected.');
  }
  return socket;
}
