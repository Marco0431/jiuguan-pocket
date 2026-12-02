(function installExportHook(token, maxBytes) {
    if (window.__jiuguanExportInstalled) return;
    window.__jiuguanExportInstalled = true;

    async function save(url, name) {
        const abort = new AbortController();
        const tooLarge = '文件超过16MB，请使用浏览器导出';
        try {
            const response = await fetch(url, { credentials: 'same-origin', signal: abort.signal });
            if (!response.ok) throw Error('下载失败');
            if (Number(response.headers.get('Content-Length')) > maxBytes) throw Error(tooLarge);
            if (!('body' in response)) throw Error('请更新 Android 系统 WebView 后再导出');

            const chunks = [];
            let size = 0;
            if (response.body) {
                const reader = response.body.getReader();
                try {
                    while (true) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        size += value.byteLength;
                        if (size > maxBytes) throw Error(tooLarge);
                        chunks.push(value);
                    }
                } finally {
                    reader.releaseLock();
                }
            }
            const blob = new Blob(chunks, { type: response.headers.get('Content-Type') || 'application/octet-stream' });
            const file = new FileReader();
            file.onerror = () => alert('保存文件失败：无法读取文件');
            file.onload = () => JiuguanExport.save(token, name || 'download', blob.type, file.result.split(',')[1]);
            file.readAsDataURL(blob);
        } catch (error) {
            abort.abort();
            alert('保存文件失败：' + error.message);
        }
    }
    window.__jiuguanSaveUrl = save;

    function intercept(anchor) {
        if (!anchor || !anchor.hasAttribute('download') || !/^(blob:|data:)/.test(anchor.href)) return false;
        save(anchor.href, anchor.download);
        return true;
    }
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
        if (!intercept(this)) return click.apply(this, arguments);
    };
    document.addEventListener('click', event => {
        const anchor = event.target.closest && event.target.closest('a[download]');
        if (intercept(anchor)) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, true);
})
