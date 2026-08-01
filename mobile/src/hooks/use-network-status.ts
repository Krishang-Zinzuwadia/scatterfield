import NetInfo, { type NetInfoStateType } from "@react-native-community/netinfo";
import { useEffect, useState } from "react";

export type NetworkStatus = {
  isOnline: boolean;
  isWifi: boolean;
  type: NetInfoStateType | "unknown";
};

const initialStatus: NetworkStatus = { isOnline: true, isWifi: false, type: "unknown" };

export function useNetworkStatus(): NetworkStatus {
  const [status, setStatus] = useState(initialStatus);

  useEffect(() => {
    let active = true;
    const apply = (state: Awaited<ReturnType<typeof NetInfo.fetch>>) => {
      if (!active) return;
      setStatus({
        isOnline: state.isConnected !== false && state.isInternetReachable !== false,
        isWifi: state.type === "wifi" || state.type === "ethernet",
        type: state.type,
      });
    };
    void NetInfo.fetch().then(apply);
    const unsubscribe = NetInfo.addEventListener(apply);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return status;
}

