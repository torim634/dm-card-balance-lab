import { Activity, ArrowRight, CalendarDays, CircleHelp, Database, FlaskConical, LayoutDashboard, Layers3, PencilLine, ShieldCheck, Trophy, Zap } from 'lucide-react';
import { lazy, StrictMode, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { cardDistributions, emptyFilters, filterCards, rollingStart, summarizeUsage } from './analysis';
import { summarizeBlocks } from './blocks';
import { activeCombinationCards, cardById, database } from './database';
import { CardDetail } from './detail';
import { formatLabels, scopeLabels, zoneLabels, type Format, type Scope, type Zone } from './model';
import { BlockSummary, CardCatalog, ChartPanels, FormatControl, number, PageHeading, PanelTitle, percent, Select, SourceLink, UsageRanking } from './ui';
import './styles.css';

const CardEditor = lazy(() => import('./editor'));

const pages = [
  { id: 'overview', shortTitle: '概要', title: 'ダッシュボード', icon: LayoutDashboard },
  { id: 'cards', shortTitle: 'カード', title: 'カードデータベース', icon: Layers3 },
  { id: 'editor', shortTitle: 'オリカ', title: 'オリカエディター', icon: PencilLine },
  { id: 'tournaments', shortTitle: '大会', title: '大会データ', icon: Trophy },
  { id: 'sources', shortTitle: '出典', title: 'データソース', icon: Database },
] as const;

function readRoute() {
  const [rawPage, card] = window.location.hash.slice(1).split('/');
  const page = pages.find(item => item.id === rawPage) ?? pages[0];
  return { page, card: card && cardById.has(card) ? card : null };
}
const databaseStart = rollingStart(database.snapshotDate);

function Metric({ label, value, detail, icon, color }: {
  label: string; value: string; detail: string; icon: ReactNode; color: string;
}) {
  return <div className="panel metric">
    <div className="metric-top"><span>{label}</span><div className={'metric-icon ' + color}>{icon}</div></div>
    <strong>{value}</strong><small>{detail}</small>
  </div>;
}

function Sources() {
  const core = database.sources.filter(source => !source.id.startsWith('event-') && !source.id.startsWith('set-') && source.group !== 'policy');
  const policies = database.sources.filter(source => source.group === 'policy');
  return <div className="stack">
    <section className="panel document-panel">
      <PanelTitle title="参照した情報源" subtitle="収録項目と各情報源の範囲" icon={<Database size={20} />} />
      <ul className="source-grid">{core.map(source => <li key={source.id}>
        <span>{source.publisher} · {source.group === 'official' ? '一次資料' : '補助資料'}</span>
        <SourceLink id={source.id} /><p>{source.description}</p>
      </li>)}</ul>
    </section>
    <section className="panel document-panel">
      <PanelTitle title="利用条件と収録範囲" subtitle={'確認日 ' + database.snapshotDate} icon={<ShieldCheck size={20} />} />
      <p>公式資料からカード名・基本情報・規制日を確認し、能力は独自の要約と構造化データで記録しています。カード画像と公式本文、デッキリスト全文は各公式ページで確認できます。</p>
      <p>大会データは公開カバレージから対象カードの採用デッキ数と枚数を集計しています。上位デッキ、全参加者、公開リストの一部を確認できた大会を別々に集計します。</p>
      <div className="source-list">{policies.map(source => <SourceLink key={source.id} id={source.id} />)}</div>
    </section>
    <section className="panel document-panel">
      <PanelTitle title="指標の読み方" subtitle="集計単位と欠損の扱い" icon={<CircleHelp size={20} />} />
      <ul className="plain-list">
        <li>収録カードは同一カードを1件として数えます。コスト分布の単位はカード面です。</li>
        <li>ブロック集計は収録商品の年度を見ます。初出確認には、確認済みの初出日と一致する収録版を使います。公式大会での使用可否はカードのブロックマークなどで決まります。</li>
        <li>能力別分布は分類済みの効果を対象に、同じカードを同一カテゴリで1回数えます。</li>
        <li>能力分類率の分母は能力レコードの総数です。確認していない面の能力数と、分類の正答率は含まれません。</li>
        <li>採用率の分母はそのカードを確認できたデッキ数です。フォーマット・対象範囲・ゾーンごとに計算します。</li>
        <li>オリカの数値評価は既存カードの固定パワーと効果量に対する位置を示します。殿堂区分と採用率は大会・規制データとして表示します。</li>
      </ul>
    </section>
  </div>;
}

function App() {
  const [route, setRoute] = useState(readRoute);
  const [format, setFormat] = useState<Format>('original');
  const [scope, setScope] = useState<Scope>('top_cut');
  const [zone, setZone] = useState<Zone>('main');
  const [start, setStart] = useState(databaseStart);
  const [end, setEnd] = useState(database.snapshotDate);
  const [filters, setFilters] = useState(emptyFilters);
  useEffect(() => {
    const syncRoute = () => setRoute(readRoute());
    window.addEventListener('hashchange', syncRoute);
    return () => window.removeEventListener('hashchange', syncRoute);
  }, []);

  const { page } = route;
  useEffect(() => { window.scrollTo({ top: 0 }); }, [page.id]);
  const selectedCard = route.card ? cardById.get(route.card) : undefined;
  const openCard = (id: string) => { window.location.hash = page.id + '/' + id; };
  const closeCard = () => {
    window.history.replaceState(null, '', '#' + page.id);
    setRoute(readRoute());
  };
  const cards = useMemo(() => [...database.cards].sort((a, b) => {
    if (a.firstReleased !== b.firstReleased) return (b.firstReleased ?? '').localeCompare(a.firstReleased ?? '');
    return a.name.localeCompare(b.name, 'ja');
  }), []);
  const stats = useMemo(() => cardDistributions(cards), [cards]);
  const blockCounts = useMemo(() => summarizeBlocks(cards), [cards]);
  const overviewUsage = useMemo(() => summarizeUsage(database.events, format, databaseStart, database.snapshotDate), [format]);
  const seen = useMemo(() => new Set(database.events.filter(event => event.scope === 'top_cut')
    .flatMap(event => event.adoption.filter(row => row.decks > 0).map(row => row.cardId))), []);
  const totalDecks = database.events.filter(event => event.scope === 'top_cut' && event.zone === 'main'
    && event.date >= databaseStart && event.date <= database.snapshotDate).reduce((sum, event) => sum + event.deckCount, 0);
  const usage = useMemo(() => summarizeUsage(database.events, format, start || databaseStart,
    end || database.snapshotDate, scope, zone), [format, start, end, scope, zone]);
  const selectedDatesValid = (start || databaseStart) <= (end || database.snapshotDate);
  const classifiedTotal = stats.classified + stats.unclassified;
  const formatControl = <FormatControl value={format} onChange={setFormat} />;

  return <div className="shell">
    <a className="skip-link" href="#main-content" onClick={event => {
      const main = document.getElementById('main-content');
      if (!main) return;
      event.preventDefault();
      main.focus();
      main.scrollIntoView();
    }}>本文へ移動</a>
    <aside className="sidebar">
      <a className="brand" href="#overview"><span className="brand-symbol"><FlaskConical size={23} strokeWidth={1.9} /></span>
        <span><strong>DM Card</strong><small>Balance Lab</small></span></a>
      <nav aria-label="メインメニュー">
        {pages.map(({ id, title, shortTitle, icon: Icon }) => <a key={id} href={'#' + id} aria-label={title}
          aria-current={page.id === id ? 'page' : undefined}>
          <Icon size={19} strokeWidth={1.9} /><span className="nav-full">{title}</span><span className="nav-short">{shortTitle}</span></a>)}
      </nav>
      <div className="sidebar-foot"><span className="live-dot" />Phase 3 <span>オリカ制作・評価</span></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><span><FlaskConical size={16} aria-hidden="true" /> DM Card Balance Lab <span className="crumb-slash">/</span> <strong>{page.title}</strong></span>
        <span className="updated"><CalendarDays size={16} />データ確認日 <time dateTime={database.snapshotDate}>{database.snapshotDate.replaceAll('-', '.')}</time></span>
      </header>
      <main className="content" id="main-content" tabIndex={-1}>
        {page.id === 'overview' && <div className="stack overview">
          <section className="hero">
            <div className="hero-art" aria-hidden="true"><i /><i /><i /><i /><b /><b /><b /></div>
            <div className="hero-content"><h1>ダッシュボード</h1>
              <p>カードの能力分布と、大会上位デッキでの採用傾向を調べる。</p>
              <div className="hero-actions">
                <a href="#cards" className="hero-link">カードを探す <ArrowRight size={17} /></a>
                <a href="#editor" className="hero-link hero-secondary">オリカを作る <PencilLine size={15} /></a>
              </div>
            </div>
          </section>
          <div className="metrics" aria-label="データ収録状況">
            <Metric label="収録カード" value={number.format(cards.length)} detail={stats.totalFaces + ' 面 · 再録を統合'} icon={<Layers3 size={20} />} color="violet" />
            <Metric label="収録上位デッキ" value={number.format(totalDecks)} detail="直近3年間の収録大会・メインデッキ" icon={<Trophy size={20} />} color="blue" />
            <Metric label="殿堂・プレミアム殿堂" value={number.format(cards.filter(card => ['hall', 'premium'].includes(card.regulation.current ?? '')).length)}
              detail="収録カードの現行規制" icon={<ShieldCheck size={20} />} color="rose" />
            <Metric label="能力分類率" value={classifiedTotal ? percent.format(stats.classified / classifiedTotal) : '—'}
              detail={stats.classified + ' / ' + classifiedTotal + ' 件 · 全能力確認 ' + stats.completeFaces + ' 面'}
              icon={<Activity size={20} />} color="green" />
          </div>

          <BlockSummary counts={blockCounts} />
          <ChartPanels data={stats} />
          <div className="section-tools">{formatControl}</div>
          <UsageRanking usage={overviewUsage} format={format} preview onCard={openCard} />
        </div>}

        {page.id === 'cards' && <div className="stack">
          <PageHeading title="カードデータベース" description="初出・収録ブロック・能力・大会採用実績を確認できます。" />
          <CardCatalog cards={cards} shown={filterCards(cards, filters, seen, activeCombinationCards)}
            filters={filters} setFilters={setFilters} onCard={openCard} />
        </div>}

        {page.id === 'editor' && <Suspense fallback={<p className="panel empty" role="status">エディターを読み込んでいます。</p>}>
          <CardEditor cards={cards} onCard={openCard} />
        </Suspense>}

        {page.id === 'tournaments' && <div className="stack">
          <PageHeading title="大会データ" description="公開デッキの採用傾向を、フォーマット別に確認できます。" actions={formatControl} />
          <section className="panel filters">
            <div className="tournament-filters">
              <Select label="対象範囲" value={scope} onChange={value => setScope(value as Scope)}
                items={Object.entries(scopeLabels)} />
              <Select label="集計ゾーン" value={zone} onChange={value => setZone(value as Zone)}
                items={Object.entries(zoneLabels)} />
              <label className="select-field"><span>開始日</span><input type="date" value={start} onChange={event => setStart(event.target.value)} /></label>
              <label className="select-field"><span>終了日</span><input type="date" value={end} onChange={event => setEnd(event.target.value)} /></label>
            </div>
          </section>
          {selectedDatesValid ? <>
            <UsageRanking usage={usage} format={format} scope={scope} onCard={openCard} />
            <section className="panel document-panel">
              <PanelTitle title="集計対象の大会" subtitle={'区分 ' + formatLabels[format] + ' · ' + zoneLabels[zone]} icon={<Trophy size={20} />} />
              {usage.sample.length > 0 ? <ul className="event-list">{[...usage.sample].reverse().map(event => <li key={event.id}>
                <time dateTime={event.date}>{event.date}</time><div><SourceLink id={event.sourceId} /><span>{event.sampleLabel}</span></div>
                <strong>{event.deckCount} デッキ</strong>
              </li>)}</ul> : <p className="empty">選択した条件のデッキは未収集です。</p>}
            </section>
          </> : <p className="panel empty" role="alert">開始日は終了日以前の日付を指定してください。</p>}
        </div>}

        {page.id === 'sources' && <><PageHeading title="データソース" description="データの出典、利用条件と指標の定義を確認できます。" /><Sources /></>}
        <footer className="footer"><span><Zap size={15} /> DM Card Balance Lab</span>
          <span>非公式のファンコンテンツ · Wizardsの認可・後援なし · © Wizards of the Coast LLC</span></footer>
      </main>
    </div>
    {selectedCard && <CardDetail key={selectedCard.id} card={selectedCard} onClose={closeCard} />}
  </div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
