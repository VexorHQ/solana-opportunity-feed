import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  evaluateMarketAlerts,
  MarketAlert,
  MarketAlertMetric,
  shouldNotifyAlert,
  TriggeredMarketAlert,
} from '../lib/marketDetails';
import { validateMarketAlerts, validateNotificationLog } from '../lib/storage';
import { OpportunityItem } from '../types';

const ALERTS_KEY = 'sof-market-alerts-v1';
const NOTIFIED_KEY = 'sof-market-alert-notified-v1';
const OPT_IN_KEY = 'sof-browser-notifications-opt-in-v1';

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* best-effort */
  }
}

export type NotificationPermissionState = NotificationPermission | 'unsupported';

export interface MarketAlertsState {
  alerts: MarketAlert[];
  triggered: TriggeredMarketAlert[];
  addAlert: (item: OpportunityItem, metric: MarketAlertMetric, threshold: number) => void;
  removeAlert: (id: string) => void;
  notificationsOptIn: boolean;
  notificationPermission: NotificationPermissionState;
  setNotificationsOptIn: (enabled: boolean) => Promise<void>;
}

export function useMarketAlerts(items: OpportunityItem[]): MarketAlertsState {
  const [alerts, setAlerts] = useState<MarketAlert[]>(() =>
    validateMarketAlerts(readJson(ALERTS_KEY)),
  );
  const [notificationsOptIn, setNotificationsOptInState] = useState<boolean>(
    () => readJson(OPT_IN_KEY) === true,
  );
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() =>
      typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission
        : 'unsupported',
    );
  const notifiedRef = useRef<Record<string, number>>(
    validateNotificationLog(readJson(NOTIFIED_KEY)),
  );

  useEffect(() => writeJson(ALERTS_KEY, alerts), [alerts]);
  useEffect(() => writeJson(OPT_IN_KEY, notificationsOptIn), [notificationsOptIn]);

  const triggered = useMemo(() => evaluateMarketAlerts(items, alerts), [items, alerts]);

  // Browser notifications only after explicit opt-in + granted permission.
  // Dedupe/cooldown: one notification per alert per 15 minutes, persisted.
  useEffect(() => {
    if (!notificationsOptIn || notificationPermission !== 'granted') return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const now = Date.now();
    let changed = false;
    for (const entry of triggered) {
      if (!shouldNotifyAlert(notifiedRef.current[entry.alert.id], now)) continue;
      try {
        new Notification(`Solana Opportunity Feed: ${entry.item.title}`, {
          body: entry.reason,
          tag: `sof-alert-${entry.alert.id}`,
        });
        notifiedRef.current[entry.alert.id] = now;
        changed = true;
      } catch {
        /* notification construction can fail on some platforms; stay silent */
      }
    }
    if (changed) writeJson(NOTIFIED_KEY, notifiedRef.current);
  }, [triggered, notificationsOptIn, notificationPermission]);

  const addAlert = useCallback(
    (item: OpportunityItem, metric: MarketAlertMetric, threshold: number) => {
      if (!Number.isFinite(threshold) || threshold <= 0) return;
      setAlerts((prev) => {
        const duplicate = prev.some(
          (a) => a.itemId === item.id && a.metric === metric && a.threshold === threshold,
        );
        if (duplicate) return prev;
        return [
          ...prev,
          {
            id: `${item.id}:${metric}:${threshold}:${Date.now()}`,
            itemId: item.id,
            title: item.title,
            metric,
            threshold,
            createdAt: Date.now(),
          },
        ].slice(-100);
      });
    },
    [],
  );

  const removeAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const setNotificationsOptIn = useCallback(async (enabled: boolean) => {
    if (!enabled) {
      setNotificationsOptInState(false);
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      setNotificationsOptInState(false);
      return;
    }
    let permission = Notification.permission;
    if (permission === 'default') {
      try {
        permission = await Notification.requestPermission();
      } catch {
        permission = Notification.permission;
      }
    }
    setNotificationPermission(permission);
    setNotificationsOptInState(permission === 'granted');
  }, []);

  return {
    alerts,
    triggered,
    addAlert,
    removeAlert,
    notificationsOptIn,
    notificationPermission,
    setNotificationsOptIn,
  };
}
