'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AdmHead } from '@/components/admin/AdminShared';
import { Icon } from '@/components/icons/Icon';
import { sourcingApi } from '@/lib/api/endpoints';
import { messageFrom } from '@/lib/utils/errors';

export default function ExtensionDownloadPage() {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [downloaded, setDownloaded] = useState(false);
  const autoTriggered = useRef(false);

  const triggerDownload = useCallback(async () => {
    setDownloading(true);
    setError('');
    try {
      const blob = await sourcingApi.downloadExtension();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'limitra-product-sourcer.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setDownloaded(true);
    } catch (err) {
      setError(messageFrom(err) || 'Failed to download extension archive.');
    } finally {
      setDownloading(false);
    }
  }, []);

  useEffect(() => {
    if (autoTriggered.current) return;
    autoTriggered.current = true;
    triggerDownload();
  }, [triggerDownload]);

  return (
    <>
      <AdmHead
        title="Limitra Product Sourcer Extension"
        sub="Download the packaged Chrome extension archive (requires catalog.sourcing permission)."
      >
        <button className="adm-btn primary" onClick={triggerDownload} disabled={downloading}>
          <Icon name="download" size={15} /> {downloading ? 'Downloading…' : 'Download Extension (.zip)'}
        </button>
      </AdmHead>

      <div className="panel" style={{ maxWidth: 640, padding: 24 }}>
        {error && (
          <div className="adm-note" style={{ color: 'var(--red)', marginBottom: 16 }}>
            <Icon name="info" size={15} /> {error}
          </div>
        )}
        {downloaded && !error && (
          <div className="adm-note" style={{ marginBottom: 16 }}>
            <Icon name="check" size={15} /> Download started: <b>limitra-product-sourcer.zip</b>
          </div>
        )}
        <h3 style={{ marginBottom: 10, fontSize: 16 }}>How to install in Chrome</h3>
        <ol style={{ paddingLeft: 20, lineHeight: 1.75, color: 'var(--text-muted)' }}>
          <li>Extract <b>limitra-product-sourcer.zip</b> to a folder on your computer.</li>
          <li>Open <b>chrome://extensions</b> in Google Chrome.</li>
          <li>Enable <b>Developer mode</b> in the top-right corner.</li>
          <li>Click <b>Load unpacked</b> and select the extracted folder.</li>
        </ol>
      </div>
    </>
  );
}
