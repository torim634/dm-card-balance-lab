import { ArrowDownRight, ArrowRight, BarChart3, Layers3, ListFilter, RotateCcw, Search, SquareArrowOutUpRight, Trophy, Zap } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cardDistributions, emptyFilters, type Filters, summarizeUsage } from './analysis';
import { cardBlocks, summarizeBlocks } from './blocks';
import { activeCombinationCards, cardById, sourceById } from './database';
import { blockLabels, blocks, civilizations, effectLabels, formatLabels, formats, scopeLabels, statusLabels, type Block, type Card, type Format, type Scope } from './model';

export const number = new Intl.NumberFormat('ja-JP');
export const percent = new Intl.NumberFormat('ja-JP', { style: 'percent', maximumFractionDigits: 1 });
export type Usage = ReturnType<typeof summarizeUsage>;
type SelectItem = [string, string];

export function Select({ label, value, items, onChange }: {
  label: string; value: string; items: SelectItem[]; onChange: (value: string) => void;
}) {
  const id = useId();
  return <div className="select-field">
    <label htmlFor={id}>{label}</label>
    <select id={id} value={value} onChange={event => onChange(event.target.value)}>
      {items.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </div>;
}

export function FormatControl({ value, onChange }: { value: Format; onChange: (format: Format) => void }) {
  return <div className="segments" role="group" aria-label="大会フォーマット">
    {formats.map(format => <button key={format} type="button" aria-pressed={format === value}
      onClick={() => onChange(format)}>{formatLabels[format]}</button>)}
  </div>;
}

export function SourceLink({ id }: { id: string }) {
  const source = sourceById.get(id);
  return source ? <a className="source-link" href={source.url} target="_blank" rel="noreferrer">
    {source.title}<SquareArrowOutUpRight size={14} aria-hidden="true" />
  </a> : null;
}

export function Civilizations({ values }: { values: readonly string[] | null }) {
  return values?.length
    ? <span className="civilizations">{values.map(value => <span key={value} className={'civilization civ-' + value}>{value}</span>)}</span>
    : <span className="quiet">{values === null ? '未確認' : 'なし'}</span>;
}

export function Regulation({ card }: { card: Card }) {
  const value = card.regulation.current;
  if (activeCombinationCards.has(card.id) && value !== 'hall' && value !== 'premium') {
    return <span className="status status-hall">コンビ規制</span>;
  }
  return <span className={'status status-' + (value ?? 'unknown')}>{value ? statusLabels[value] : '未確認'}</span>;
}

export function PageHeading({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{actions}</div>;
}

export function PanelTitle({ title, subtitle, icon }: { title: string; subtitle: string; icon: ReactNode }) {
  return <div className="panel-title"><div className="panel-icon">{icon}</div><div><h2>{title}</h2><p>{subtitle}</p></div></div>;
}

export function ChartPanels({ data }: { data: ReturnType<typeof cardDistributions> }) {
  const [expanded, setExpanded] = useState(false);
  const effectListId = useId();
  const categories = expanded ? data.categories : data.categories.slice(0, 7);
  const maximum = Math.max(1, ...data.bins.map(([, amount]) => amount));
  const step = Math.ceil(maximum / 4);
  const heightMax = step * 4;
  const costRange = data.bins.at(-1)?.[0] ?? 0;
  const firstCost = data.bins[0]?.[0] ?? 0;
  const costMap = new Map(data.bins);
  const bins = costRange - firstCost <= 18 && data.bins.length
    ? Array.from({ length: costRange - firstCost + 1 }, (_, i) => [firstCost + i, costMap.get(firstCost + i) ?? 0])
    : data.bins;
  const effectMaximum = Math.max(1, ...data.categories.map(([, amount]) => amount));
  return <div className="chart-grid">
    <section className="panel chart-panel">
      <PanelTitle title="コスト別分布" subtitle="コストが確認できたカード面を集計" icon={<BarChart3 size={20} />} />
      {bins.length ? <div className="cost-chart">
        <div className="y-axis" aria-hidden="true">{[4, 3, 2, 1, 0].map(value => <span key={value}>{value * step}</span>)}</div>
        <div className="plot">
          <div className="plot-grid" aria-hidden="true">{[0, 1, 2, 3, 4].map(value => <i key={value} />)}</div>
          <ul className="columns" aria-label="コストごとの面数">
            {bins.map(([cost, count]) => <li key={cost} title={'コスト ' + cost + ' · ' + count + ' 面'}>
              <span className="sr-only">{'コスト ' + cost + '、' + count + ' 面'}</span>
              <div className="column-fill" style={{ height: count / heightMax * 100 + '%' }} />
              <span className="column-label" aria-hidden="true">{cost}</span>
            </li>)}
          </ul>
        </div>
      </div> : <p className="empty">コストが確認できた面がありません。</p>}
      <div className="chart-foot"><span><i className="legend-dot" />カード面数</span><span>コスト未確認 {data.unknownCosts} 面</span></div>
    </section>
    <section className="panel chart-panel">
      <PanelTitle title="能力別分布" subtitle="確認できた効果を種類ごとに集計" icon={<Zap size={20} />} />
      {data.categories.length ? <ul id={effectListId} className="effect-chart">
        {categories.map(([kind, count]) => <li key={kind}>
          <span>{effectLabels[kind]}</span>
          <div className="effect-track" aria-hidden="true"><i style={{ width: count / effectMaximum * 100 + '%' }} /></div>
          <strong>{count}</strong>
        </li>)}
      </ul> : <p className="empty">分類済みの能力がありません。</p>}
      {data.categories.length > 7 && <button type="button" className="text-action effect-more" aria-expanded={expanded}
        aria-controls={effectListId} onClick={() => setExpanded(value => !value)}>
        {expanded ? "表示を減らす" : "すべての効果を表示"}
      </button>}
      <div className="chart-foot"><span><i className="legend-dot secondary" />カード単位・複数カテゴリ可</span><span>未分類 {data.unclassified} 件</span></div>
    </section>
  </div>;
}

export function UsageRanking({ usage, format, scope = 'top_cut', onCard, preview = false }: {
  usage: Usage; format: Format; scope?: Scope; onCard: (id: string) => void; preview?: boolean;
}) {
  const records = usage.records.filter(record => record.decks > 0);
  const sampleKey = usage.sample.map(event => event.id).join('/');
  const [visible, setVisible] = useState({ key: '', count: 50 });
  const limit = sampleKey === visible.key ? visible.count : 50;
  const shown = records.slice(0, preview ? 5 : limit);
  return <section className="panel ranking-panel">
    <div className="panel-heading">
      <PanelTitle title="大会採用率ランキング" subtitle={formatLabels[format] + ' · ' + scopeLabels[scope]} icon={<Trophy size={20} />} />
      {preview && <a className="text-action" href="#tournaments">大会データへ <ArrowRight size={16} /></a>}
    </div>
    <p className="ranking-note">{usage.sample.length} 大会区分・{usage.deckCount} デッキ。採用率は確認対象のうち1枚以上採用したデッキの割合です。カードごとに発売時期と確認できた大会が異なります。</p>
    {shown.length > 0 ? <div className="table-wrap">
      <table className="ranking-table">
        <thead><tr><th scope="col">順位</th><th scope="col">カード名</th><th scope="col">採用デッキ</th><th scope="col">採用枚数</th><th scope="col">採用率</th></tr></thead>
        <tbody>{shown.map((row, index) => {
          const name = cardById.get(row.cardId)?.name ?? row.cardId;
          return <tr key={row.cardId}><td><span className="rank-number">{index + 1}</span></td>
            <td><button type="button" className="card-link" onClick={() => onCard(row.cardId)}>{name}</button></td>
            <td>{row.decks} / {row.denominator}</td><td>{row.copies} 枚</td>
            <td><div className="rate"><span>{percent.format(row.rate)}</span><i><b style={{ width: row.rate * 100 + '%' }} /></i></div></td>
          </tr>;
        })}</tbody>
      </table>
    </div> : <p className="empty">{usage.sample.length ? '対象の採用記録はありません。' : '条件に該当する大会データは未収集です。'}</p>}
    {!preview && shown.length < records.length && <div className="more-rows">
      <span>{shown.length} / {records.length} 件を表示</span>
      <button type="button" className="text-action" onClick={() => setVisible({ key: sampleKey, count: limit + 50 })}>さらに表示</button>
    </div>}
  </section>;
}

export function BlockSummary({ counts }: { counts: ReturnType<typeof summarizeBlocks> }) {
  return <section className="panel document-panel">
    <PanelTitle title="王道篇以降の収録状況" subtitle="商品年度ごとに同じカードを1件として集計" icon={<Layers3 size={20} />} />
    <div className="table-wrap block-summary"><table>
      <thead><tr><th scope="col">ブロック</th><th scope="col">初出確認</th><th scope="col">収録カード（再録含む）</th></tr></thead>
      <tbody>{[...counts].filter(([block]) => block >= '2024').map(([block, count]) =>
        <tr key={block}><th scope="row">{block}年度 {blockLabels[block]}</th>
          <td>{number.format(count.debuts)}件</td><td>{number.format(count.releases)}件</td></tr>)}</tbody>
    </table></div>
  </section>;
}

export function CardCatalog({ cards, shown, filters, setFilters, onCard }: {
  cards: Card[]; shown: Card[]; filters: Filters; setFilters: (filters: Filters) => void; onCard: (id: string) => void;
}) {
  const [limit, setLimit] = useState(50);
  function change(next: Filters) { setLimit(50); setFilters(next); }
  function update<K extends keyof Filters>(key: K, value: Filters[K]) { change({ ...filters, [key]: value }); }
  const years = [...new Set(cards.flatMap(card => card.firstReleased ? [card.firstReleased.slice(0, 4)] : []))].sort().reverse();
  const types = [...new Set(cards.flatMap(card => card.faces.flatMap(face => face.type ?? [])))].sort((a, b) => a.localeCompare(b, 'ja'));
  const costs = [...new Set(cards.flatMap(card => card.faces.flatMap(face => face.cost ?? [])))].sort((a, b) => a - b);
  const options = (values: (string | number)[], none = 'すべて', unknown = true): SelectItem[] => [
    ['', none], ...values.map((value): SelectItem => [String(value), String(value)]), ...(unknown ? [['unknown', '未確認'] as SelectItem] : []),
  ];
  const blockOptions: SelectItem[] = [...blocks].reverse().map(block => [block, block + '年度 ' + blockLabels[block]]);
  return <>
    <section className="panel filters">
      <div className="panel-heading">
        <PanelTitle title="検索・絞り込み" subtitle="複数面のカードは、同じ面がコスト・文明・タイプの条件を満たすと表示" icon={<ListFilter size={20} />} />
        <button type="button" className="text-action" onClick={() => change(emptyFilters)}><RotateCcw size={15} />リセット</button>
      </div>
      <label className="search-field"><Search size={20} /><input aria-label="カード名・プロモ番号で検索" type="search"
        placeholder="カード名・プロモ番号で検索" value={filters.search} onChange={event => update('search', event.target.value)} /></label>
      <div className="filter-grid">
        <Select label="コスト" value={filters.cost} items={options(costs)} onChange={value => update('cost', value)} />
        <Select label="文明" value={filters.civilization} items={options([...civilizations], 'すべて', false)} onChange={value => update('civilization', value)} />
        <Select label="カードタイプ" value={filters.type} items={options(types)} onChange={value => update('type', value)} />
        <Select label="初出年" value={filters.year} items={options(years)} onChange={value => update('year', value)} />
        <Select label="収録商品のブロック" value={filters.block} items={[['', 'すべて'], ...blockOptions]}
          onChange={value => change({ ...filters, block: value as Block | '', blockDebut: Boolean(value) && filters.blockDebut })} />
        <Select label="殿堂区分" value={filters.regulation} onChange={value => update('regulation', value)}
          items={[['', 'すべて'], ['restricted', '現行の殿堂カード'], ['hall', '殿堂入り'], ['premium', 'プレミアム殿堂'],
            ['combo', 'コンビ規制（現行）'], ['history', '単体の規制履歴あり'], ['unrestricted', '規制なし'], ['unknown', '未確認']]} />
      </div>
      <div className="catalog-checks">
        <label className="check-field"><input type="checkbox" checked={filters.seen} onChange={event => update('seen', event.target.checked)} />収録大会の上位デッキに採用あり</label>
        <label className="check-field"><input type="checkbox" checked={filters.recentPromo}
          onChange={event => update('recentPromo', event.target.checked)} />Y24以降のプロモ版あり</label>
        {filters.block && <label className="check-field"><input type="checkbox" checked={filters.blockDebut}
          onChange={event => update('blockDebut', event.target.checked)} />選択したブロックで初出</label>}
      </div>
    </section>
    <section className="panel catalog-panel">
      <div className="panel-heading">
        <PanelTitle title="カード一覧" subtitle={number.format(shown.length) + ' / ' + number.format(cards.length) + ' 件'} icon={<Layers3 size={20} />} />
      </div>
      {shown.length ? <div className="table-wrap"><table className="catalog-table">
        <thead><tr><th scope="col">カード名</th><th scope="col">コスト</th><th scope="col">文明</th><th scope="col">初出年</th><th scope="col">殿堂区分</th></tr></thead>
        <tbody>{shown.slice(0, limit).map(card => {
          const { debut } = cardBlocks(card);
          return <tr key={card.id}>
            <td><button type="button" className="card-link" onClick={() => onCard(card.id)}>{card.name}<ArrowDownRight size={13} aria-hidden="true" /></button>
              <small>{card.faces.map(face => face.type ?? 'タイプ未確認').join(' / ')}</small></td>
            <td>{card.faces.map(face => face.cost ?? '—').join(' / ')}</td>
            <td><Civilizations values={card.faces.some(face => face.civilizations !== null)
              ? [...new Set(card.faces.flatMap(face => face.civilizations ?? []))] : null} /></td>
            <td>{card.firstReleased?.slice(0, 4) ?? '—'}{debut && <small>{blockLabels[debut]}</small>}</td>
            <td><Regulation card={card} /></td>
          </tr>;
        })}</tbody>
      </table></div> : <p className="empty" role="status">条件に合うカードがありません。</p>}
      {limit < shown.length && <div className="more-rows">
        <span>{limit} / {shown.length} 件を表示</span>
        <button type="button" className="text-action" onClick={() => setLimit(limit + 50)}>さらに表示</button>
      </div>}
    </section>
  </>;
}
