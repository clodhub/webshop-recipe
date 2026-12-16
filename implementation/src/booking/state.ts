export type Context = { organisationId: string; actorId: string; permissions: string[] };
export type TransactionalState = {
  read(context: Context, namespace: string): Promise<any>;
  change(context: Context, namespace: string, operation: string, key: string, payload: any,
    reducer: (state: any) => { state: any; result: any }): Promise<any>;
  exportAll(context: Context, namespace: string): Promise<unknown>;
  importAll(context: Context, namespace: string, snapshot: unknown): Promise<unknown>;
  close(): Promise<unknown>;
};

export const failure = (code: string, message: string): never => { throw Object.assign(new Error(message), { code }); };
