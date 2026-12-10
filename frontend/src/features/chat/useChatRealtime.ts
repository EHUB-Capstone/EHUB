import { useEffect, useRef, useState } from 'react';
import {
  HttpTransportType,
  HubConnectionBuilder,
  LogLevel,
  type HubConnection,
} from '@microsoft/signalr';
import { getAccessToken } from '../../api/axiosClient';
import { runtimeConfig } from '../../config/runtimeConfig';
import type { ChatConnectionStatus, ChatMessage } from '../../types/chat';

export const CHAT_HUB_PATH = '/api/realtime/chat';
const MAX_RETRY_DELAY_MS = 30_000;

const retryDelay = (attempt: number): number => Math.min(MAX_RETRY_DELAY_MS, 1000 * 2 ** attempt);

export interface ChatRealtimeHandlers {
  onCreated: (message: ChatMessage) => void;
  onUpdated: (message: ChatMessage) => void;
  /** Called after a connection came back: events sent while it was down are gone and must be fetched. */
  onResync: () => void;
}

/**
 * Receive-only SignalR connection. Commands go through the REST API; this only delivers events.
 * It never gives up: while it is not connected the caller keeps the page fresh by polling.
 */
export function useChatRealtime(handlers: ChatRealtimeHandlers): ChatConnectionStatus {
  const enabled = runtimeConfig.realtime.enabled;
  const [status, setStatus] = useState<ChatConnectionStatus>(enabled ? 'connecting' : 'disabled');
  const handlersRef = useRef(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    if (!enabled) return undefined;

    let disposed = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    const connection: HubConnection = new HubConnectionBuilder()
      .withUrl(`${runtimeConfig.realtime.origin}${CHAT_HUB_PATH}`, {
        // The browser cannot set an Authorization header on a WebSocket, so the token is sent as a query
        // parameter. It is read again on every (re)connect, so a refreshed token is picked up.
        accessTokenFactory: () => getAccessToken() ?? '',
        transport: HttpTransportType.WebSockets,
        skipNegotiation: true,
      })
      .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (context) => retryDelay(context.previousRetryCount) })
      .configureLogging(LogLevel.None)
      .build();

    connection.on('MessageCreated', (message: ChatMessage) => handlersRef.current.onCreated(message));
    connection.on('MessageUpdated', (message: ChatMessage) => handlersRef.current.onUpdated(message));
    connection.onreconnecting(() => setStatus('reconnecting'));
    connection.onreconnected(() => {
      setStatus('connected');
      handlersRef.current.onResync();
    });
    connection.onclose(() => {
      if (!disposed) setStatus('disconnected');
    });

    // The first start is not covered by automatic reconnect, so it is retried here with the same backoff.
    const start = () => {
      connection.start().then(
        () => {
          if (disposed) return;
          setStatus('connected');
          // Only a start that followed failures needs a catch-up; the page loads its data itself on first start.
          if (failures > 0) handlersRef.current.onResync();
          failures = 0;
        },
        () => {
          if (disposed) return;
          setStatus('disconnected');
          retryTimer = setTimeout(start, retryDelay(failures));
          failures += 1;
        },
      );
    };
    start();

    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      void connection.stop();
    };
  }, [enabled]);

  return status;
}
