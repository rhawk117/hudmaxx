/**
 * Smoke test: the mod registers and survives a turn start.
 */
import { test } from 'claude-code/testing';

test('registers the mod and starts a turn', async ($, on) => {
    on('turn.start', () => ({ turnId: 'smoke-1' }));
    await $.turn.start({ text: 'hi', turnId: 'smoke-1' });
});
