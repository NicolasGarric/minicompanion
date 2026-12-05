import { useState } from 'react';
import type { GalleryPaint } from './gallery';
import { useT } from '../i18n';
import { Icon } from '../ui/ui';
import { schemeText } from './schemeText';

/** "Copy the colour codes" button: the scheme as text in the clipboard. */
export function CopyCodes({ title, paints, url, className = 'btn small' }: { title: string; paints: GalleryPaint[]; url?: string; className?: string }) {
  const t = useT();
  const [state, setState] = useState<'idle' | 'copied' | 'denied'>('idle');
  if (!paints.length) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(schemeText(title, paints, t('gallery.alsoUsed'), url));
      setState('copied');
    } catch {
      setState('denied');
    }
    setTimeout(() => setState('idle'), 2500);
  };
  return (
    <button type="button" className={className} onClick={copy}>
      <Icon name={state === 'copied' ? 'check' : 'copy'} size={14} />{' '}
      {t(state === 'copied' ? 'share.codesCopied' : state === 'denied' ? 'toast.clipboardDenied' : 'share.copyCodes')}
    </button>
  );
}
