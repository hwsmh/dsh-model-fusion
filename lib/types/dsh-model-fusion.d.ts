import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
export * from './index.js';
export declare const name = "dsh-model-fusion";
export declare const inject: string[];
export interface Config {
    profilePath?: string;
    authorizationPath?: string;
    databasePath?: string;
    workerTools?: string[];
}
export declare const Config: z<Config>;
/**
 * Admission gate for a Session that already froze a Fusion binding. A rejected
 * pre-step is silent in every client: the turn ends as `blocked` with no reply,
 * no error, and the next user message is rejected the same way. A runtime that
 * cannot be restored is therefore not a gate the user can act on, so fail the
 * turn loudly and name what actually restores the Session.
 */
export declare function requireRestoredRuntime(agentId: string, restore: () => Promise<unknown>, failures: Map<string, string>): Promise<void>;
export declare function apply(ctx: Context, config?: Config): Promise<void>;
