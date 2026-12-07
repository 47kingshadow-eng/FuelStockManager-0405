import { useQuery } from "@tanstack/react-query";
import { client, orpc } from "../lib/api";
export const statusOptions = () =>
  orpc.accounts.status.queryOptions({ retry: false, staleTime: 0, refetchInterval: 5_000 });
export const useSessionStatus = () => useQuery(statusOptions());
export const useSnapshot = (enabled: boolean, scope: string) =>
  useQuery({
    ...orpc.fuel.snapshot.queryOptions({ enabled, retry: false, refetchInterval: 10_000 }),
    queryKey: [...orpc.fuel.snapshot.key(), scope],
  });
export const useAccounts = (enabled: boolean) =>
  useQuery(orpc.accounts.list.queryOptions({ enabled, retry: false }));
export const useHistory = (enabled: boolean) =>
  useQuery(orpc.accounts.history.queryOptions({ enabled, retry: false }));

export const reportOptions = (input: Parameters<typeof client.fuel.report>[0]) =>
  orpc.fuel.report.queryOptions({ input, retry: false, refetchInterval: 10_000 });
