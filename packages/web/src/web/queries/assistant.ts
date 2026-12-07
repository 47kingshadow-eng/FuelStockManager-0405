import { orpc } from "../lib/api";

export const assistantOptions = () =>
  orpc.assistant.ask.mutationOptions({ retry: false, gcTime: 0 });
