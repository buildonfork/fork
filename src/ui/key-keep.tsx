'use client';
import { useEffect, useState } from 'react'; import { Copy, Warn } from './parts'; import { bringBack, saveCode, theKey } from '@/lib/key';
/** The code to save the key of this browser, and the field to bring one back. none: this browser has no key yet */
export function KeyKeep({ none }: { none?: boolean }) {
  const [code, setCode] = useState(''), [back, setBack] = useState(false), [text, setText] = useState(''), [bad, setBad] = useState(''), [busy, setBusy] = useState(false);
  // somebody from before gets the new key as soon as they look at it here
  useEffect(() => { if (!none) void theKey().catch(() => {}); }, [none]);
  const show = async () => { setBad(''); try { setCode(await saveCode()); } catch (e) { setBad((e as Error).message); } };
  const use = async () => { setBad(''); setBusy(true); try { await bringBack(text); location.reload(); } catch (e) { setBad((e as Error).message); setBusy(false); } };
  return <div className="mkeep">
    <div className="row">{!none && <button type="button" className="btn sm" aria-expanded={!!code} onClick={() => (code ? setCode('') : void show())}>{code ? 'Hide the code' : 'Save my key'}</button>}<button type="button" className="btn alt sm" aria-expanded={back} onClick={() => { setBack(!back); setBad(''); }}>Bring a key back</button></div>
    {code && <div className="mcode"><p className="hashv"><span className="mono">{code}</span><Copy text={code} /></p><p className="help">Whoever has this code can act as you on every chain. Keep it like a password, and never send it to anybody.</p></div>}
    {back && <form className="mcode" onSubmit={(e) => { e.preventDefault(); void use(); }}><label htmlFor="key-code">Your saved code</label><textarea id="key-code" className="mono" rows={4} spellCheck={false} autoComplete="off" autoCapitalize="off" placeholder="fork-" value={text} onChange={(e) => setText(e.target.value)} />{!none && <p className="help">It takes the place of the key in this browser. Save that one first if you want to keep it.</p>}<button className="btn sm" disabled={busy || !text.trim()}>Use this key</button></form>}
    {bad && <p className="ferr" role="alert"><Warn />{bad}</p>}
  </div>;
}
