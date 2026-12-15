import { ExternalLink, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { rollingStart, summarizeUsage } from './analysis';
import { cardBlocks, printingBlock } from './blocks';
import { cardById, database } from './database';
import { blockLabels, effectLabels, formatLabels, formats, statusLabels, type Ability, type Card, type Scope } from './model';
import { Civilizations, percent, Regulation, SourceLink } from './ui';

const layoutLabels = { single: '単面', twinpact: 'ツインパクト', 'double-sided': '両面', multipart: '複数面' };
const coverageLabels = { complete: '全能力確認済み', partial: '一部確認', unreviewed: '未確認' };
const optionalityLabels = { optional: '任意', mandatory: '強制', mixed: '任意と強制を含む', 'not-applicable': '適用外' };
const usageScopes: { id: Scope; label: string }[] = [
  { id: 'top_cut', label: '大会上位デッキ' }, { id: 'all_participants', label: '全参加者デッキ' },
  { id: 'participants_sample', label: '参加者の確認済み分' },
];

function AbilityDetail({ ability }: { ability: Ability }) {
  const details = [
    ['発動タイミング', ability.timing], ['発動条件', ability.condition],
    ['追加コスト', ability.additionalCost], ['発動回数制限', ability.frequency],
    ['任意・強制', ability.optionality ? optionalityLabels[ability.optionality] : null], ['継続', ability.duration],
  ].filter(([, value]) => value);
  return <article className="ability">
    <span className={'status status-' + (ability.review === 'classified' ? 'classified' : 'unknown')}>
      {ability.review === 'classified' ? '分類済み' : '未分類'}
    </span>
    <p>{ability.summary ?? ability.rawText ?? '原文は出典で確認できます。'}</p>
    {details.length > 0 && <dl className="ability-data">{details.map(([name, value]) =>
      <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
    {ability.effects.length > 0 && <ul className="effect-details">{ability.effects.map((effect, i) => {
      const q = effect.quantity;
      let quantity = q?.formula;
      if (q && !quantity && (q.min !== null || q.max !== null)) {
        quantity = q.min === q.max ? q.min + ' ' + q.unit : (q.min ?? '—') + '〜' + (q.max ?? '—') + ' ' + q.unit;
      }
      return <li key={i}><strong>{effectLabels[effect.kind]}</strong>
        <span>{[quantity, effect.target, effect.restriction].filter(Boolean).join(' · ')}</span></li>;
    })}</ul>}
  </article>;
}

export function CardDetail({ card, onClose }: { card: Card; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  const usage = usageScopes.map(scope => ({
    ...scope, formats: formats.map(format => ({
      format, row: summarizeUsage(database.events, format, rollingStart(database.snapshotDate), database.snapshotDate, scope.id)
        .records.find(row => row.cardId === card.id),
    })),
  }));
  const combos = database.combinationRestrictions.filter(item => item.cardIds.includes(card.id));
  const { debut } = cardBlocks(card);
  return <dialog ref={dialog} className="detail" aria-labelledby="card-title" onCancel={event => {
    event.preventDefault();
    onClose();
  }} onClick={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <div className="detail-content">
      <header className="detail-header"><div>
        <span className="detail-id">{card.id}</span><h2 id="card-title">{card.name}</h2>
        <div className="detail-meta"><Regulation card={card} />
          <span>初出 {card.firstReleased ?? '未確認'}</span>
          {debut && <span>初出ブロック {debut}年度 {blockLabels[debut]}</span>}
          <span>{card.layout ? layoutLabels[card.layout] : '面構成未確認'}</span></div>
      </div><button type="button" className="icon-button" aria-label="閉じる" onClick={onClose} autoFocus><X size={21} /></button></header>

      <div className="detail-sections">
        {card.faces.map(face => <section key={face.id}>
          <h3>{face.name}</h3>
          <dl className="face-fields"><div><dt>タイプ</dt><dd>{face.type ?? '未確認'}</dd></div>
            <div><dt>文明</dt><dd><Civilizations values={face.civilizations} /></dd></div>
            <div><dt>コスト</dt><dd>{face.cost ?? '未確認'}</dd></div>
            <div><dt>パワー</dt><dd>{face.power ?? '—'}{face.alternatePower && <small className="alternate-power">{face.alternatePower.label} {face.alternatePower.value}</small>}</dd></div>
            <div className="race"><dt>種族</dt><dd>{face.races?.join(' / ') || (face.races === null ? '未確認' : 'なし')}</dd></div></dl>
          <h4>能力 <span className="quiet">· {coverageLabels[face.abilityCoverage]}</span></h4>
          {face.abilities.length ? face.abilities.map(ability => <AbilityDetail key={ability.id} ability={ability} />)
            : <p className="quiet">{face.abilityCoverage === 'complete' ? '能力なし' : '能力の構造化データは未収集です。'}</p>}
        </section>)}

        <section><h3>大会採用実績</h3><p className="quiet">メインデッキ集計</p>
          {usage.map(scope => <div key={scope.id}><h4>{scope.label}</h4>
            <dl className="adoption-detail">{scope.formats.map(({ format, row }) => <div key={format}><dt>{formatLabels[format]}</dt>
              <dd>{row ? percent.format(row.rate) + ' · ' + row.decks + '/' + row.denominator + ' デッキ · ' + row.copies + ' 枚' : '未集計'}</dd>
            </div>)}</dl>
          </div>)}
        </section>
        <section><h3>レギュレーション・規制履歴</h3>
          <p className="quiet">確認済みの対応形式 {card.legalFormats === null ? '未確認' : card.legalFormats.map(format => formatLabels[format]).join(' / ') || '使用不可'}</p>
          {card.regulation.history.length > 0 ? <ul className="history-list">
            {[...card.regulation.history].sort((a, b) => b.effectiveOn.localeCompare(a.effectiveOn)).map(change =>
              <li key={change.effectiveOn + change.after + (change.formats?.join(',') ?? 'common')}><time>{change.effectiveOn}</time>
                <div><strong>{(change.before ? statusLabels[change.before] + ' → ' : '') + statusLabels[change.after]}</strong>
                  <p>{change.formats?.map(format => formatLabels[format]).join(' / ') ?? '当時の共通規制'}</p><SourceLink id={change.sourceId} /></div>
              </li>)}
          </ul> : <p className="quiet">適用日つきの履歴は未収集です。</p>}
          {combos.length > 0 && <><h4>コンビ規制</h4><ul className="history-list">
            {combos.map(rule => <li key={rule.id}><time>{rule.effectiveOn}</time><div>
              <strong>{rule.kind === 'deck' ? 'プレミアム殿堂コンビ' : 'プレミアム殿堂超次元コンビ'}</strong>
              <p>{cardById.get(rule.cardIds.find(id => id !== card.id) ?? '')?.name} · {rule.endedOn ? rule.endedOn + ' 解除' : '適用中'}</p>
              <div className="source-list">{rule.sourceIds.map(id => <SourceLink key={id} id={id} />)}</div>
            </div></li>)}
          </ul></>}
        </section>
        <section><h3>収録・情報源</h3>
          {card.printings.length > 0 && <ul className="printing-list">{card.printings.map(print => {
            const block = printingBlock(print);
            return <li key={print.id}><a className="source-link" href={print.url} target="_blank" rel="noreferrer">{print.product}<ExternalLink size={14} aria-hidden="true" /></a>
              <span>{[print.collectorNumber, block && block + '年度 ' + blockLabels[block], print.releaseDate ?? '収録日未確認'].filter(Boolean).join(' · ')}</span></li>;
          })}</ul>}
          <div className="source-list">{card.sourceIds.map(id => <SourceLink key={id} id={id} />)}</div>
        </section>
      </div>
    </div>
  </dialog>;
}
