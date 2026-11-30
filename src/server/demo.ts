import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { Ctx } from "./context";

/**
 * Shared demo organizations (isDemo = true) use credentials that are published on the login page.
 * Anyone can sign in, so actions that would let one visitor lock others out, take over accounts,
 * or make the server send real email / outbound requests / store real credentials are refused there.
 * Everything else (bids, estimates, projects, documents, demo integration adapters) stays usable.
 */
export type DemoRestrictedAction =
  | "change the password"
  | "manage team members"
  | "enable external email delivery"
  | "connect live integrations"
  | "add webhook endpoints";

export async function isSharedDemoOrg(orgId: string): Promise<boolean> {
  const org = await db.organization.findUnique({ where: { id: orgId }, select: { isDemo: true } });
  return org?.isDemo ?? false;
}

export async function assertNotSharedDemo(ctx: Ctx, action: DemoRestrictedAction): Promise<void> {
  if (await isSharedDemoOrg(ctx.orgId))
    throw new AppError(
      `You can't ${action} in the shared demo organization, because its sign-in details are public.`,
      "DEMO_RESTRICTED",
      403,
    );
}
