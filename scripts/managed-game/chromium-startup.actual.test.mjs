import test from 'node:test';
import { checkChromiumStartup } from './chromium-startup.mjs';

test('first Chromium launch executes JavaScript, reads DOM and closes cleanly', async () => {
    await checkChromiumStartup(process.env.COCOS_TEST_CHROME);
});
