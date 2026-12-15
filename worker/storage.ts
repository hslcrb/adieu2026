import { runAuth, type AuthCommand } from "./auth";
import { DurableObject } from "cloudflare:workers";
import type { DurableObjectState, SqlStorage } from "@cloudflare/workers-types";
import { initializeStorage, runStorage, type StorageCommand } from "./api";

// One object per private vault, share or mailbox, addressed by a domain-separated
// credential hash. Only the Worker can call this RPC, after checking permissions.
export class VaultStorage extends DurableObject<unknown> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    void ctx.blockConcurrencyWhile(async () => initializeStorage(this.sql));
  }

  auth(command: AuthCommand) {
    return runAuth(this.sql, command);
  }

  execute(command: StorageCommand) {
    return runStorage(this.sql, command);
  }
}
