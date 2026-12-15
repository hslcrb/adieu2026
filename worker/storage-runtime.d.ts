// Type the workerd virtual module without adding Workers globals to Next's DOM types.
declare module "cloudflare:workers" {
  export const DurableObject: typeof import("@cloudflare/workers-types").CloudflareWorkersModule.DurableObject;
}
