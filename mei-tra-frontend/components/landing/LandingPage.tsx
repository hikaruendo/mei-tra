'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { CardFace } from '@/components/game/CardFace';
import { Footer } from '@/components/layout/Footer';
import { Link } from '@/i18n/routing';
import { AppDownloadLinks } from './AppDownloadLinks';
import styles from './LandingPage.module.scss';

interface LandingPageProps {
  onLoginClick: () => void;
  onSignupClick: () => void;
  onGuestClick?: () => void;
  guestPending?: boolean;
}

function PlayLinks({ onLoginClick, onSignupClick, onGuestClick, guestPending }: LandingPageProps) {
  const t = useTranslations('landing.hero');
  return (
    <div className={styles.actions}>
      {onGuestClick && (
        <button type="button" className={styles.primary} onClick={onGuestClick} disabled={guestPending}>
          {t('guest')} <span aria-hidden="true">→</span>
        </button>
      )}
      <button type="button" className={styles.login} onClick={onLoginClick}>{t('login')}</button>
      <button type="button" className={styles.signup} onClick={onSignupClick}>{t('signup')}</button>
    </div>
  );
}

function SampleTrick() {
  const t = useTranslations('landing.trick');
  const [choice, setChoice] = useState<'low' | 'high' | null>(null);

  return (
    <div className={styles.trick} role="group" aria-label={t('table')}>
      <div className={styles.mat} aria-hidden="true">
        <span className={styles.partner}>{t('partner')}</span>
        <div className={styles.queen}><CardFace card="Q♥" /></div>
        <div className={styles.king}><CardFace card="K♥" /></div>
        <div className={styles.eight}><CardFace card="8♥" /></div>
      </div>
      <p className={styles.prompt} role="status">
        {choice === 'low' ? t('lowResult') : choice === 'high' ? t('highResult') : t('prompt')}
      </p>
      <div className={styles.hand}>
        {(['low', 'high'] as const).map((play) => (
          <button type="button" key={play} aria-label={t(play)}
            aria-pressed={choice === play} onClick={() => setChoice(choice === play ? null : play)}>
            <CardFace card={play === 'low' ? '6♥' : 'A♥'} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function LandingPage(props: LandingPageProps) {
  const t = useTranslations('landing');
  const locale = useLocale();
  const steps = t.raw('play.steps') as { title: string; description: string }[];
  const faqItems = t.raw('faq.items') as { question: string; answer: string }[];
  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };

  return (
    <main className={styles.landing} lang={locale}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      <section className={styles.hero}>
        <div className={styles.spread}>
          <div className={styles.intro}>
            <p className={styles.label}>{t('hero.label')}</p>
            <h1>{t('hero.title')}{locale === 'en' && ' '}<span>{t('hero.highlight')}</span></h1>
            <p className={styles.description}>
              <Link href="/tutorial" className={styles.tutorialLink}>
                {t('hero.tutorial')} <span aria-hidden="true">→</span>
              </Link>
            </p>
            <PlayLinks {...props} />
            <p className={styles.note}>{t('hero.note')}</p>
          </div>
          <SampleTrick />
        </div>
      </section>

      <section className={styles.play} id="features">
        <div className={styles.guide}>
          <p className={styles.label}>{t('play.label')}</p>
          <h2>{t('play.title')}</h2>
          <ol>
            {steps.map(({ title, description }) => (
              <li key={title}><h3>{title}</h3><p>{description}</p></li>
            ))}
          </ol>
          <Link href="/docs">{t('play.rules')} <span aria-hidden="true">→</span></Link>
        </div>
        <Image
          src={locale === 'ja' ? '/landing/table-ja.png' : '/landing/table-en.png'}
          alt={t('play.caption')}
          width={1536}
          height={1005}
          sizes="(max-width: 900px) 100vw, 660px"
          className={styles.table}
        />
      </section>

      <section className={styles.faq} id="faq">
        <h2>{t('faq.title')}</h2>
        {faqItems.map(({ question, answer }) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>

      <section className={styles.cta} id="cta">
        <h2>{t('cta')}</h2>
        <PlayLinks {...props} />
        <AppDownloadLinks />
      </section>
      <Footer />
    </main>
  );
}
