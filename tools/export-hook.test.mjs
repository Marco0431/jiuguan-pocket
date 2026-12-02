import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../app/src/main/res/raw/export_hook.js', import.meta.url), 'utf8');
const limit = 16 * 1024 * 1024;

async function simulate(total, declared) {
    const result = { reads: 0, aborted: false, alerts: [], bridge: [] };
    const chunk = new Uint8Array(1024 * 1024);
    let remaining = total;
    const window = {};
    const fetch = async (url, { signal }) => {
        signal.addEventListener('abort', () => { result.aborted = true; });
        const headers = new Headers({ 'Content-Type': 'text/plain' });
        if (declared !== undefined) headers.set('Content-Length', String(declared));
        return { ok: true, headers, body: { getReader: () => ({
            async read() {
                if (!remaining) return { done: true };
                const size = Math.min(remaining, chunk.length);
                remaining -= size;
                result.reads += size;
                return { done: false, value: chunk.subarray(0, size) };
            },
            releaseLock() {},
        }) } };
    };
    class FileReader {
        readAsDataURL(blob) {
            result.blobBytes = blob.size;
            this.result = 'data:text/plain;base64,QUJD';
            this.onload();
        }
    }
    const install = runInNewContext(source, {
        window, fetch, Blob, AbortController, FileReader, alert: value => result.alerts.push(value),
        JiuguanExport: { save: (...args) => result.bridge.push(args) },
        HTMLAnchorElement: class {}, document: { addEventListener() {} },
    });
    install('test-token', limit);
    await window.__jiuguanSaveUrl('blob:fixture', 'notes.txt');
    return result;
}

test('declared oversized exports abort without reading the body', async () => {
    const result = await simulate(20 * 1024 * 1024, 20 * 1024 * 1024);
    assert.equal(result.reads, 0);
    assert.equal(result.aborted, true);
    assert.match(result.alerts[0], /16MB/);
    assert.deepEqual(result.bridge, []);
});

test('unknown and understated lengths stop at the first chunk beyond the limit', async () => {
    for (const declared of [undefined, 1]) {
        const result = await simulate(20 * 1024 * 1024, declared);
        assert.equal(result.reads, limit + 1024 * 1024);
        assert.equal(result.aborted, true);
        assert.deepEqual(result.bridge, []);
    }
});

test('empty, small, and exactly 16 MiB files reach the native save picker', async () => {
    for (const size of [0, 3, limit]) {
        const result = await simulate(size);
        assert.equal(result.blobBytes, size);
        assert.equal(result.aborted, false);
        assert.deepEqual(result.bridge, [['test-token', 'notes.txt', 'text/plain', 'QUJD']]);
    }
});
