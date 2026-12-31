import { useEffect, useMemo, useRef, useState } from 'react';
import { resolveGorselUrl } from '../../utils/gorselUrl';
import { foldTr } from '../../utils/turkishSearch';
import { duyuruKey, formatEndDateTr, hexToRgb, isCampaignVisible, isLightHex, shiftHex } from '../../utils/kampanya';
import './campaign.css';

const S = ({ size = 16, children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const Megaphone = () => (
  <S size={16}>
    <path d="M3 11v2a1 1 0 0 0 1 1h2.5l4.5 4V6L6.5 10H4a1 1 0 0 0-1 1Z" />
    <path d="M15.5 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12" />
  </S>
);
const CloseIco = () => <S size={15}><path d="M6 6l12 12M18 6 6 18" /></S>;
const ChevL = () => <S size={16}><path d="m15 6-6 6 6 6" /></S>;
const ChevR = () => <S size={16}><path d="m9 6 6 6-6 6" /></S>;
const ArrowR = () => <S size={15}><path d="M5 12h14M13 6l6 6-6 6" /></S>;

/** Müşteri ekranı üst duyuru şeridi */
export function AnnouncementBar({ duyuru, preview = false }) {
  const metin = String(duyuru?.metin || '').trim();
  const key = duyuruKey(metin);
  const [dismissedKey, setDismissedKey] = useState(() => {
    if (preview) return '';
    try { return localStorage.getItem(key) ? key : ''; } catch { return ''; }
  });

  if (!duyuru?.acik || !metin) return null;
  if (!preview && duyuru.kapatilabilir && dismissedKey === key) return null;

  const dismiss = () => {
    if (preview) return;
    try { localStorage.setItem(key, '1'); } catch { /* */ }
    setDismissedKey(key);
  };

  const customStyle = duyuru.ton === 'ozel' && duyuru.ozelRenk
    ? (() => {
      const [r, g, b] = hexToRgb(duyuru.ozelRenk);
      const dark = shiftHex(duyuru.ozelRenk, -38);
      return {
        background: `rgba(${r}, ${g}, ${b}, 0.12)`,
        border: `1px solid rgba(${r}, ${g}, ${b}, 0.28)`,
        color: isLightHex(duyuru.ozelRenk) ? '#14161a' : dark,
      };
    })()
    : undefined;
  const customIcoStyle = duyuru.ton === 'ozel' && duyuru.ozelRenk
    ? (() => {
      const [r, g, b] = hexToRgb(duyuru.ozelRenk);
      return { background: `rgba(${r}, ${g}, ${b}, 0.2)`, color: duyuru.ozelRenk };
    })()
    : undefined;

  return (
    <div className={`cp-announce is-${duyuru.ton || 'mavi'}`} style={customStyle} role="status">
      <div className="cp-announce-in">
        <span className="cp-announce-ico" style={customIcoStyle}><Megaphone /></span>
        <span>{metin}</span>
      </div>
      {duyuru.kapatilabilir && !preview && (
        <button type="button" className="cp-announce-x" onClick={dismiss} aria-label="Duyuruyu kapat">
          <CloseIco />
        </button>
      )}
    </div>
  );
}

/** Markaya / kategoriye özel kampanya vitrini (tekli kart, çoklu slayt veya özel afiş) */
export function CampaignHero({
  hero,
  products = [],
  markalar = [],
  categories = [],
  activeBrands = [],
  activeCatId = null,
  searchQuery = '',
  dealsOn = false,
  onAction,
  previewCard = null,
}) {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef(null);

  const { cards, scoped } = useMemo(() => {
    if (previewCard) return { cards: [previewCard], scoped: false };
    if (!hero?.acik) return { cards: [], scoped: false };
    const active = (hero.kartlar || []).filter((c) => isCampaignVisible(c));
    if (active.length === 0) return { cards: [], scoped: false };

    const q = String(searchQuery || '').trim();
    const isHome = !q && activeCatId == null && activeBrands.length === 0 && !dealsOn;
    const isCatView = !q && activeCatId != null;
    const isBrandView = !q && activeCatId == null && activeBrands.length === 1;

    // 1. Kategori sayfasındaysa: o kategoriye ait kartlar + aynı adlı markaya tanımlı kartlar
    if (isCatView) {
      const cid = Number(activeCatId);
      const activeCatObj = categories.find((x) => Number(x.id) === cid);
      const activeCatFold = activeCatObj ? foldTr(activeCatObj.name || '') : '';
      const exact = active.filter((c) => {
        if (c.hedefTip === 'kategori' && Number(c.hedefId) === cid) return true;
        if (c.hedefTip === 'marka' && c.hedefId && activeCatFold) {
          const m = markalar.find((x) => Number(x.id) === Number(c.hedefId));
          if (m && foldTr(m.ad || '') === activeCatFold) return true;
        }
        return false;
      });
      if (exact.length > 0) return { cards: exact, scoped: true };
      const everywhere = active.filter((c) => c.kapsam === 'her_yerde');
      return { cards: everywhere, scoped: false };
    }
    // 2. Marka sayfasındaysa: o markaya ait kartlar + (yoksa) "her_yerde" kartları
    if (isBrandView) {
      const bid = Number(activeBrands[0]);
      const exact = active.filter((c) => c.hedefTip === 'marka' && Number(c.hedefId) === bid);
      if (exact.length > 0) return { cards: exact, scoped: true };
      const everywhere = active.filter((c) => c.kapsam === 'her_yerde');
      return { cards: everywhere, scoped: false };
    }
    // 3. Ana vitrin (Tüm Ürünler): 'sadece_hedef' olmayan tüm aktif kartlar
    if (isHome) {
      return { cards: active.filter((c) => c.kapsam !== 'sadece_hedef'), scoped: false };
    }
    // 4. Arama / çoklu filtre / fırsatlar: yalnızca 'her_yerde' işaretli kartlar
    return { cards: active.filter((c) => c.kapsam === 'her_yerde'), scoped: false };
  }, [hero, activeBrands, activeCatId, searchQuery, dealsOn, previewCard, categories, markalar]);

  const len = cards.length;
  const safeIdx = len > 0 ? idx % len : 0;

  useEffect(() => {
    if (len <= 1 || paused || !hero?.otomatikGecis || previewCard) return undefined;
    const ms = Math.max(3, Number(hero.gecisSn) || 6) * 1000;
    const t = setInterval(() => setIdx((i) => (i + 1) % len), ms);
    return () => clearInterval(t);
  }, [len, paused, hero?.otomatikGecis, hero?.gecisSn, previewCard]);

  const card = cards[safeIdx];
  const targetBrand = useMemo(() => {
    if (!card || card.hedefTip !== 'marka' || !card.hedefId) return null;
    return markalar.find((m) => Number(m.id) === Number(card.hedefId)) || null;
  }, [card, markalar]);

  // Zengin kart veya özel afiş modunda markaya/kategoriye ait 3 görselli ürün seç
  const sampleProducts = useMemo(() => {
    if (!card || !card.urunGoster) return [];
    if (card.gorunum === 'kart' && card.gorsel) return [];
    let pool = products.filter((p) => p.inStock !== false && p.image);
    if (card.hedefTip === 'marka' && card.hedefId) {
      pool = pool.filter((p) => Number(p.markaId) === Number(card.hedefId));
    } else if (card.hedefTip === 'kategori' && card.hedefId) {
      pool = pool.filter((p) => (p.categoryIds || []).some((cid) => Number(cid) === Number(card.hedefId)));
    } else if (card.hedefTip === 'firsatlar') {
      pool = pool.filter((p) => p.iskontoOrani);
    }
    return pool.slice(0, 3);
  }, [card, products]);

  if (!card) return null;

  const canAct = !previewCard && !scoped && card.hedefTip !== 'yok' && !!onAction;
  const imgUrl = card.gorsel ? resolveGorselUrl(card.gorsel) : '';
  const endTxt = formatEndDateTr(card.bitis);
  const goPrev = (e) => { e.stopPropagation(); setIdx((safeIdx - 1 + len) % len); };
  const goNext = (e) => { e.stopPropagation(); setIdx((safeIdx + 1) % len); };

  const onTouchStart = (e) => { touchX.current = e.touches?.[0]?.clientX ?? null; };
  const onTouchEnd = (e) => {
    if (touchX.current == null || len <= 1) return;
    const dx = (e.changedTouches?.[0]?.clientX ?? touchX.current) - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 40) setIdx(dx < 0 ? (safeIdx + 1) % len : (safeIdx - 1 + len) % len);
  };

  const hasAfisText = !!(card.rozet || card.baslik || card.altYazi || (canAct && card.butonYazi));
  const hasMedia = !!(imgUrl || sampleProducts.length > 0 || targetBrand?.gorsel);

  return (
    <section
      className={`cp-hero-wrap${scoped ? ' is-scoped' : ''}`}
      aria-label="Kampanya vitrini"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {card.gorunum === 'afis' && imgUrl ? (
        <div
          className={`cp-hero-afis${(hasAfisText || sampleProducts.length > 0) ? ' has-overlay' : ''}${canAct ? ' is-clickable' : ''}`}
          onClick={canAct ? () => onAction(card) : undefined}
        >
          <img className="cp-hero-afis-bg" src={imgUrl} alt={card.baslik || 'Kampanya'} />
          {(hasAfisText || sampleProducts.length > 0) && (
            <div className={`cp-hero-afis-ov${sampleProducts.length > 0 ? ' has-packs' : ''}`}>
              <div className="cp-hero-copy">
                {hasAfisText && (
                  <>
                    <div className="cp-hero-tags">
                      {card.rozet && <span className="cp-hero-badge">{card.rozet}</span>}
                      {targetBrand && (
                        <span className="cp-hero-brandpill">
                          {targetBrand.gorsel && <img src={targetBrand.gorsel} alt="" />}
                          <span>{targetBrand.ad}</span>
                        </span>
                      )}
                      {endTxt && <span className="cp-hero-date">{endTxt}</span>}
                    </div>
                    {card.baslik && <h3>{card.baslik}</h3>}
                    {card.altYazi && <p>{card.altYazi}</p>}
                    {canAct && card.butonYazi && (
                      <button type="button" className="cp-hero-cta" onClick={(e) => { e.stopPropagation(); onAction(card); }}>
                        {card.butonYazi} <ArrowR />
                      </button>
                    )}
                  </>
                )}
              </div>
              {sampleProducts.length > 0 && (
                <div className="cp-hero-media">
                  <div className="cp-hero-packs">
                    {sampleProducts.map((p) => (
                      <div key={p.id} className="cp-hero-pack">
                        <img src={p.image} alt="" loading="lazy" />
                        <span>{p.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div
          className={`cp-hero-card is-${card.tema || 'indigo'}${card.tema === 'ozel' && card.ozelRenk && isLightHex(card.ozelRenk) ? ' is-light' : ''}${hasMedia ? '' : ' is-no-media'}${canAct ? ' is-clickable' : ''}`}
          style={card.tema === 'ozel' && card.ozelRenk ? {
            background: `linear-gradient(135deg, ${shiftHex(card.ozelRenk, -28)} 0%, ${card.ozelRenk} 58%, ${shiftHex(card.ozelRenk, 24)} 100%)`,
            color: isLightHex(card.ozelRenk) ? '#14161a' : '#fff',
          } : undefined}
          onClick={canAct ? () => onAction(card) : undefined}
        >
          <div className="cp-hero-copy">
            <div className="cp-hero-tags">
              {card.rozet && <span className="cp-hero-badge">{card.rozet}</span>}
              {targetBrand && (
                <span className="cp-hero-brandpill">
                  {targetBrand.gorsel && <img src={targetBrand.gorsel} alt="" />}
                  <span>{targetBrand.ad}</span>
                </span>
              )}
              {endTxt && <span className="cp-hero-date">{endTxt}</span>}
            </div>
            {card.baslik && <h3>{card.baslik}</h3>}
            {card.altYazi && <p>{card.altYazi}</p>}
            {canAct && card.butonYazi && (
              <button type="button" className="cp-hero-cta" onClick={(e) => { e.stopPropagation(); onAction(card); }}>
                {card.butonYazi} <ArrowR />
              </button>
            )}
          </div>

          {hasMedia && (
            <div className="cp-hero-media">
              {imgUrl ? (
                <img className="cp-hero-customimg" src={imgUrl} alt="" />
              ) : sampleProducts.length > 0 ? (
                <div className="cp-hero-packs">
                  {sampleProducts.map((p) => (
                    <div key={p.id} className="cp-hero-pack">
                      <img src={p.image} alt="" loading="lazy" />
                      <span>{p.name}</span>
                    </div>
                  ))}
                </div>
              ) : targetBrand?.gorsel ? (
                <div className="cp-hero-biglogo">
                  <img src={targetBrand.gorsel} alt={targetBrand.ad} />
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}

      {len > 1 && (
        <>
          <button type="button" className="cp-hero-nav is-prev" onClick={goPrev} aria-label="Önceki kampanya"><ChevL /></button>
          <button type="button" className="cp-hero-nav is-next" onClick={goNext} aria-label="Sonraki kampanya"><ChevR /></button>
          <div className="cp-hero-dots" role="tablist" aria-label="Kampanyalar">
            {cards.map((c, i) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={i === safeIdx}
                className={i === safeIdx ? 'is-on' : ''}
                onClick={(e) => { e.stopPropagation(); setIdx(i); }}
                aria-label={`Kampanya ${i + 1}`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
