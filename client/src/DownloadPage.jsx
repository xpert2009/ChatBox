import { useEffect, useState } from 'react';
import { ArrowDown, Check, Download, ShieldCheck, Smartphone } from 'lucide-react';
import './DownloadPage.css';

const FALLBACK_RELEASE = {
  version: '1.0.1',
  releaseDate: '2026-12-29',
  apkUrl: '',
  apkSize: '',
  requiredAndroid: 'Android 8.0 or later',
  changelog: [
    'Simple, private conversations',
    'Direct and group messaging',
    'Photo, video, audio, and document sharing',
  ],
};

const SCREENSHOTS = [
  { src: '/release-screenshots/mobile-login.png', alt: 'Dream Chat mobile sign-in' },
  { src: '/release-screenshots/mobile-profile.png', alt: 'Dream Chat profile setup' },
  { src: '/release-screenshots/mobile-download.png', alt: 'Dream Chat mobile download page' },
];

export default function DownloadPage() {
  const [release, setRelease] = useState(FALLBACK_RELEASE);

  useEffect(() => {
    let active = true;
    fetch('/release.json', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error('Release details unavailable');
        return response.json();
      })
      .then((details) => {
        if (active) setRelease({ ...FALLBACK_RELEASE, ...details });
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const releaseDate = release.releaseDate
    ? new Date(`${release.releaseDate}T00:00:00`).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : 'Recently updated';

  return (
    <main className="download-page">
      <header className="release-header">
        <a className="release-brand" href="/" aria-label="Dream Chat home">
          <img src="/dreamchat-logo.png?v=2" alt="" />
          <span>Dream Chat</span>
        </a>
        <a className="release-web-link" href="/login">Open web app</a>
      </header>

      <section className="release-hero">
        <div className="release-copy">
          <p className="release-kicker">ANDROID APP</p>
          <h1>Dream Chat</h1>
          <p className="release-summary">
            Simple, private conversations for the people who matter.
          </p>
          <div className="release-meta">
            <span>Version {release.version}</span>
            <span>{releaseDate}</span>
            {release.apkSize && <span>{release.apkSize}</span>}
          </div>
          {release.apkUrl ? (
            <a className="download-button" href={release.apkUrl} download>
              <Download size={20} />
              Download APK
            </a>
          ) : (
            <button className="download-button" type="button" disabled>
              <ArrowDown size={20} />
              APK coming soon
            </button>
          )}
          <p className="release-requirement">
            <Smartphone size={16} />
            {release.requiredAndroid}
          </p>
        </div>
        <div className="release-phone">
          <img src="/release-screenshots/mobile-login.png" alt="Dream Chat on Android" />
        </div>
      </section>

      <section className="release-section" aria-labelledby="release-details-heading">
        <div>
          <p className="release-kicker">LATEST UPDATE</p>
          <h2 id="release-details-heading">What’s new</h2>
        </div>
        <ul className="release-changes">
          {release.changelog.map((change) => (
            <li key={change}><Check size={17} />{change}</li>
          ))}
        </ul>
      </section>

      <section className="release-section" aria-labelledby="screenshots-heading">
        <div>
          <p className="release-kicker">PREVIEW</p>
          <h2 id="screenshots-heading">Screenshots</h2>
        </div>
        <div className="release-screenshots">
          {SCREENSHOTS.map((screen) => (
            <figure key={screen.src}>
              <img src={screen.src} alt={screen.alt} loading="lazy" />
            </figure>
          ))}
        </div>
      </section>

      <section className="release-safety">
        <ShieldCheck size={22} />
        <div>
          <strong>Install safely</strong>
          <p>Only download releases published on this page.</p>
        </div>
      </section>
    </main>
  );
}
