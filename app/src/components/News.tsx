import { useEffect, useRef, useState } from 'react';
import { COINFLIP_FEE_BPS, HOLDER_PERKS } from '../config';
import { Embers } from './Embers';

/** Bump this when there's a new batch of news: everyone who saw the old one gets the popup again. */
const NEWS_ID = '2026-11-holder-perks';
const SEEN_KEY = 'dw-news-seen';
const SLIDES = 4;
const AUTO_MS = 8000;

export type NewsTarget = 'wagers' | 'leaderboard' | 'roadmap' | 'race';

export function newsUnseen(): boolean {
  if (new URLSearchParams(window.location.search).has('news')) return true;
  try {
    return localStorage.getItem(SEEN_KEY) !== NEWS_ID;
  } catch {
    return false;
  }
}
function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, NEWS_ID);
  } catch {
    /* storage unavailable */
  }
}

const pct = (bps: bigint) => `${Number(bps) / 100}%`;

/** "What's new" popup: same look as the welcome intro, one slide per new thing. */
export function News({ onClose, onGo }: { onClose: () => void; onGo: (t: NewsTarget) => void }) {
  const [slide, setSlide] = useState(0);
  const [auto, setAuto] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);
  useEffect(() => {
    if (!auto || slide >= SLIDES - 1) return;
    const id = window.setTimeout(() => setSlide((s) => s + 1), AUTO_MS);
    return () => window.clearTimeout(id);
  }, [auto, slide]);

  const close = () => {
    markSeen();
    onClose();
  };
  const go = (n: number) => {
    setAuto(false);
    setSlide(Math.max(0, Math.min(SLIDES - 1, n)));
  };
  const jump = (t: NewsTarget) => {
    markSeen();
    onGo(t);
    onClose();
  };

  return (
    <dialog ref={dialog} className="welcome-dialog news-dialog" onClose={close} aria-label="What's new on DegenWild">
      <Embers />
      <button className="match-close" onClick={close} aria-label="Close">
        ×
      </button>

      <div className="welcome-slide" key={slide}>
        {slide === 0 && (
          <>
            <div className="welcome-art">
              <div className="news-fee" aria-hidden="true">
                <s>{pct(COINFLIP_FEE_BPS)}</s>
                <span className="news-fee-arrow">→</span>
                <b>{pct(HOLDER_PERKS.feeBps)}</b>
              </div>
            </div>
            <div className="welcome-kicker">NEW · HOLDER PERK</div>
            <h2>
              Hold $WILD. <em>Pay less.</em>
            </h2>
            <p>
              Once $WILD is out, holders pay a {pct(HOLDER_PERKS.feeBps)} fee on their wins instead of {pct(COINFLIP_FEE_BPS)}. Same games, more SOL in your
              pocket.
            </p>
          </>
        )}
        {slide === 1 && (
          <>
            <div className="welcome-art">
              <div className="news-podium" aria-hidden="true">
                <div className="p2">
                  <span>2</span>
                </div>
                <div className="p1">
                  <i>◎</i>
                  <span>1</span>
                </div>
                <div className="p3">
                  <span>3</span>
                </div>
              </div>
            </div>
            <div className="welcome-kicker">NEW · WEEKLY WAGER RACE</div>
            <h2>
              Wager big. <em>Get paid in SOL.</em>
            </h2>
            <p>The players who wager the most each week split a SOL prize pool. Holders of $WILD only. Standings are already live.</p>
            <button className="news-link" onClick={() => jump('race')}>
              See this week's race →
            </button>
          </>
        )}
        {slide === 2 && (
          <>
            <div className="welcome-art">
              <div className="news-card" aria-hidden="true">
                <div className="news-card-top">
                  <span className="news-card-logo">DEGEN<b>WILD</b></span>
                  <span className="news-card-tag">JACKPOT #17</span>
                </div>
                <div className="news-card-name">
                  DEGENKING <em>WON</em>
                </div>
                <div className="news-card-amt">
                  10.00<small>SOL</small>
                </div>
                <span className="news-card-pill">8% CHANCE</span>
              </div>
            </div>
            <div className="welcome-kicker">NEW · WIN CARDS</div>
            <h2>
              Hit it? <em>Post it.</em>
            </h2>
            <p>Every win now comes with a card showing your name, the SOL you took and your odds. One click to post it on X.</p>
          </>
        )}
        {slide === 3 && (
          <>
            <div className="welcome-art news-links-art">
              <button className="news-tile" onClick={() => jump('wagers')}>
                <span className="news-tile-ic">▲</span>
                <b>Top Wagers</b>
                <small>Who bets the most</small>
              </button>
              <button className="news-tile" onClick={() => jump('leaderboard')}>
                <span className="news-tile-ic">♛</span>
                <b>$WILD Leaderboard</b>
                <small>Top 100 holders</small>
              </button>
              <button className="news-tile" onClick={() => jump('roadmap')}>
                <span className="news-tile-ic">➜</span>
                <b>Roadmap</b>
                <small>What ships next</small>
              </button>
            </div>
            <div className="welcome-kicker">ALSO ON DEGENWILD</div>
            <h2>
              Know <em>who's winning.</em>
            </h2>
            <p>Live rankings for the biggest players and the biggest holders, plus the roadmap with everything that's coming.</p>
          </>
        )}
      </div>

      <div className="welcome-footer">
        <div className="welcome-dots" role="tablist" aria-label="Slides">
          {Array.from({ length: SLIDES }, (_, i) => (
            <button
              key={i}
              role="tab"
              aria-selected={i === slide}
              aria-label={`Slide ${i + 1} of ${SLIDES}`}
              className={i === slide ? 'active' : ''}
              onClick={() => go(i)}
            />
          ))}
        </div>
        {slide < SLIDES - 1 ? (
          <button className="primary-btn welcome-next" onClick={() => go(slide + 1)}>
            Next →
          </button>
        ) : (
          <button className="primary-btn welcome-next" onClick={close}>
            Let's go
          </button>
        )}
      </div>
    </dialog>
  );
}
