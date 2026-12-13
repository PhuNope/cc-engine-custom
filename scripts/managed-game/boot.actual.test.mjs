import test from 'node:test';
import { qualifyBoot } from './boot-oracle.mjs';

test('actual game boot activates native scene and advances Director frames on WebGL', async () => qualifyBoot(false));
test('actual camera game completes render passes, queue submits and presents', async () => qualifyBoot(true));
