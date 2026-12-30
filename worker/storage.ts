import { runMesh, type MeshCommand } from "./mesh-store";
import { runSecurity, type SecurityCommand } from "./security-store";
import { retryConfirmedRemoval, runAuth, type AuthCommand } from "./auth";
import { DurableObject } from "cloudflare:workers";
import type { DurableObjectNamespace, DurableObjectState, SqlStorage } from "@cloudflare/workers-types";
import { initializeStorage, runStorage, type StorageCommand } from "./api";

// One object per private vault, share or mailbox, addressed by a domain-separated
// credential hash. Only the Worker can call this RPC, after checking permissions.
export class VaultStorage extends DurableObject<unknown> {
  private readonly sql: SqlStorage;
  private readonly database: DurableObjectState["storage"];

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    this.database = ctx.storage;
    this.sql = ctx.storage.sql;
    void ctx.blockConcurrencyWhile(async () => initializeStorage(this.sql));
  }

  mesh(command: MeshCommand) {
    return this.database.transactionSync(() => runMesh(this.sql, command));
  }

  security(command: SecurityCommand) {
    return this.database.transactionSync(() => runSecurity(this.sql, command));
  }

  async auth(command: AuthCommand) {
    const result = this.database.transactionSync(() => runAuth(this.sql, command));
    if (result.ok && (command.op === "remove" || command.op === "abandon")) {
      await this.database.setAlarm(Date.now() + 60_000);
    }
    return result;
  }

  async alarm() {
    const bindings = this.env as { VAULT: DurableObjectNamespace<VaultStorage> };
    try {
      await retryConfirmedRemoval(this.sql, bindings.VAULT);
    } catch {
      // A transient outage may exceed the runtime's immediate retry window.
      await this.database.setAlarm(Date.now() + 30 * 60_000);
    }
  }

  execute(command: StorageCommand) {
    return this.database.transactionSync(() => runStorage(this.sql, command));
  }
}
