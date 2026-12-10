import { useMemo } from "react";
import { useAuth } from "./auth/AuthContext";
import { useUserData } from "./dataStore";
import { makeFmt } from "./utils";

// Current user's data, an updater, and a currency formatter.
export function useData() {
  const { user } = useAuth();
  const [data, update] = useUserData(user.id);
  const fmt = useMemo(() => makeFmt(data.currency), [data.currency]);
  return { data, update, fmt, user };
}
