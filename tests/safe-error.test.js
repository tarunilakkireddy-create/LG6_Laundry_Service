const assert = require('node:assert/strict');
const test = require('node:test');
const { safeErrorStack } = require('../utils/safeError');

test('safeErrorStack redacts database credentials and secret-like values', () => {
    const stack = safeErrorStack({
        stack: 'Error: mongodb+srv://db-user:db-password@cluster.example/test?token=jwt-secret'
    });

    assert.doesNotMatch(stack, /db-user|db-password|jwt-secret/);
    assert.match(stack, /mongodb\+srv:\/\/\[REDACTED\]@cluster\.example/);
    assert.match(stack, /token=\[REDACTED\]/);
});
