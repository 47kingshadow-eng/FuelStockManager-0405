import { useQuery } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export const useReceipts = (scope = "chooser") =>
  useQuery({
    ...orpc.receipts.list.queryOptions({ retry: false }),
    queryKey: [...orpc.receipts.list.key(), scope],
  });

export const removeReceiptOptions = () => orpc.receipts.remove.mutationOptions({ retry: false });
