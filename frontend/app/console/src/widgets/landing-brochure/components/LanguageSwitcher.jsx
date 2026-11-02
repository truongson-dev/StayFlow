import { LANGS, useLang } from '../i18n/LangContext.jsx';

/* Nut chuyen 3 ngon ngu VI / EN / KO tren thanh header */
export default function LanguageSwitcher() {
  const { lang, setLang } = useLang();
  return (
    <div className="lang-switch" role="group" aria-label="Ngôn ngữ / Language">
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          className={'lang-switch__btn' + (lang === l.code ? ' is-active' : '')}
          aria-pressed={lang === l.code}
          title={l.name}
          onClick={() => setLang(l.code)}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
