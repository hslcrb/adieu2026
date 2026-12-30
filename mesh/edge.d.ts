export const sites: Record<string, [string, string, string]>
export const base: string
export function redirect(target: string | URL): Response
export function cookie(req: Request, name: string): string
export function setCookie(res: Response, name: string, value?: string, seconds?: number): Response
export function fail(status: number): Response
export function valid(value: unknown): value is string
export type Action = {op:'list'|'write'|'delete'|'copy'|'logout'|'status'; id?:string; data?:unknown; expected?:string}
export function meshApi(req:Request, env:unknown, app:string, local?:(action:Action)=>Promise<unknown>): Promise<Response>
export function subject(req:Request, env:unknown, expected?:string): Promise<string|null>
