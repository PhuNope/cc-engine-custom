import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeQualificationFailure } from './qualification-failure.mjs';

test('qualification diagnostics preserve only fixed failure tokens', () => {
    assert.equal(encodeQualificationFailure({phase:'create-target',pipe:'output-eof',child:'exit-nonzero',cleanup:true}),
        'v1 create-target output-eof exit-nonzero cleanup-failed\n');
    const hostile = '/private/path secret 172-byte-frame\n';
    assert.equal(encodeQualificationFailure({phase:hostile,pipe:hostile,child:hostile,cleanup:hostile,raw:hostile}),
        'v1 unknown unknown unknown cleanup-unknown\n');
    assert.equal(encodeQualificationFailure({phase:'host-preflight'}),
        'v1 host-preflight unknown unknown cleanup-unknown\n');
});
