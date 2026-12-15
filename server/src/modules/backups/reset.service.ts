import type { MemberRecord } from '@worknest/shared';
import type { AppContext } from '../../context';
import { badRequest, conflict } from '../../lib/errors';
import { getWorkspace } from '../settings/settings.service';

/**
 * Deletes the whole workspace with its members, files and backups, so that Worknest starts from the setup
 * page again. There is no way back. Resolves to false when some files are still to be deleted.
 */
export async function resetWorkspace(
  ctx: AppContext,
  owner: MemberRecord,
  confirm: string,
): Promise<boolean> {
  if (confirm.trim() !== getWorkspace(ctx.storage).name)
    throw badRequest('Type the name of the workspace to confirm', 'NOT_CONFIRMED');
  // Otherwise nobody could set it up again with the account that is signed in now.
  const { ownerEmail, appUrl } = ctx.env;
  if (ownerEmail && ownerEmail !== owner.email)
    throw conflict(
      `After a reset only ${ownerEmail} could set up Worknest again. Change OWNER_EMAIL on the server first.`,
      'NOT_OWNER_EMAIL',
    );
  ctx.logger.warn({ memberId: owner.id }, 'the owner resets the workspace');
  const complete = await ctx.storage.reset();
  ctx.logger.warn(`No workspace any more. Open ${appUrl}/setup and use the setup code: ${ctx.setupCode}`);
  return complete;
}
