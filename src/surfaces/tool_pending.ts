/**
 * The permission explainer box under a tool row: drawn only when one of the
 * row's calls is the call the open permission prompt waits for.
 */
import type { RenderElement, ResolveInput } from 'claude-code';

import type { Clock } from '../adapter/clock';
import type { HudState as State } from '../adapter/state';
import type { Ui } from '../adapter/ui';
import type { GlyphSet } from '../palette/glyphs';
import type { Theme } from '../palette/themes';
import { holdsPending, permissionBox } from './permission_box';
import type { PendingCall } from './permission_box';

export interface PendingBoxArgs {
    ui: Ui;
    state: State;
    clock: Clock;
    e: ResolveInput;
    theme: Theme;
    columns: number;
    calls: readonly PendingCall[];
    glyphs: GlyphSet;
}

/**
 * The explainer box for the open permission prompt when one of the calls is
 * the one it waits for, otherwise null. Reads state and the clock only.
 */
export async function pendingBox(
    args: PendingBoxArgs,
): Promise<RenderElement | null> {
    const { ui, state, clock, e, theme, columns, calls, glyphs } = args;
    const { pending } = await state.permission.get();
    if (pending?.open !== true || !holdsPending(pending, calls)) {
        return null;
    }
    const now = await clock.now();
    return permissionBox({
        ui,
        e,
        view: { ...pending, now, glyphs },
        theme,
        columns,
    });
}
