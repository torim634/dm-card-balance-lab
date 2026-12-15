import { BarChart3, Download, FileUp, FlaskConical, PencilLine, Plus } from 'lucide-react';
import { useId, useMemo, useRef, useState, type ChangeEvent, type Ref } from 'react';
import { activeDraftFaces, blankDraft, compareDraftFace, decodeDraft, encodeDraft, readFixedNumber, storageKey, type Draft, type DraftFace } from './draft';
import { FaceEvaluation } from './evaluation-view';
import { civilizations, effectLabels, type Card } from './model';
import { PlaytestPanel } from './playtest-view';
import { Civilizations, number, PageHeading, PanelTitle } from './ui';

function openLocalDraft() {
  try {
    const saved = localStorage.getItem(storageKey);
    const draft = saved && decodeDraft(saved, true);
    return { draft: draft || blankDraft(), notice: saved && !draft ? '以前の下書きを読み込めませんでした。' : '' };
  } catch {
    return { draft: blankDraft(), notice: 'このブラウザーでは下書きを自動保存できません。' };
  }
}

function FaceFields({ face, title, types, nameInput, onChange }: {
  face: DraftFace; title: string; types: string[]; nameInput?: Ref<HTMLInputElement>; onChange: (face: DraftFace) => void;
}) {
  const id = useId();
  const incompleteCost = face.cost.trim() !== '' && readFixedNumber(face.cost) === null;
  return <fieldset className="draft-face">
    <legend>{title}</legend>
    <label className="draft-field"><span>カード名</span><input ref={nameInput} value={face.name}
      onChange={event => onChange({ ...face, name: event.target.value })} placeholder="カード名を入力" /></label>
    <div className="draft-two">
      <label className="draft-field"><span>カードタイプ</span><input list={id + '-types'} value={face.type}
        onChange={event => onChange({ ...face, type: event.target.value })} placeholder="例 クリーチャー" />
        <datalist id={id + '-types'}>{types.map(type => <option key={type} value={type} />)}</datalist>
      </label>
      <label className="draft-field"><span>コスト</span><input inputMode="numeric" value={face.cost} aria-invalid={incompleteCost}
        aria-describedby={incompleteCost ? id + '-cost-error' : undefined}
        onChange={event => onChange({ ...face, cost: event.target.value })} placeholder="例 3" />
        {incompleteCost && <small id={id + '-cost-error'}>0以上の整数を入力してください。</small>}
      </label>
      <label className="draft-field"><span>パワー</span><input value={face.power}
        onChange={event => onChange({ ...face, power: event.target.value })} placeholder="例 3000" /></label>
      <label className="draft-field"><span>種族</span><input value={face.races}
        onChange={event => onChange({ ...face, races: event.target.value })} placeholder="複数ある場合は / で区切る" /></label>
    </div>
    <fieldset className="draft-colors">
      <legend>文明</legend>
      <div>{civilizations.map(civ => <label key={civ}>
        <input type="checkbox" checked={face.civilizations.includes(civ)} onChange={event => {
          const next = event.target.checked ? [...face.civilizations, civ] : face.civilizations.filter(value => value !== civ);
          onChange({ ...face, civilizations: civilizations.filter(value => next.includes(value)) });
        }} /><span className={'civilization civ-' + civ}>{civ}</span>
      </label>)}</div>
    </fieldset>
    <label className="draft-field"><span>能力テキスト</span><textarea value={face.abilityText} rows={4}
      placeholder="能力を1行ずつ入力"
      onChange={event => onChange({ ...face, abilityText: event.target.value })} /></label>
  </fieldset>;
}

function FaceComparison({ face, title, cards, sameCivilizations, onCard }: {
  face: DraftFace; title: string; cards: Card[]; sameCivilizations: boolean; onCard: (id: string) => void;
}) {
  const analysis = useMemo(() => compareDraftFace(face, cards, sameCivilizations), [face, cards, sameCivilizations]);
  const { power, powerRange } = analysis;
  const point = power !== null && powerRange
    ? powerRange.max === powerRange.min ? 50 : Math.min(100, Math.max(0, (power - powerRange.min) / (powerRange.max - powerRange.min) * 100))
    : null;
  const examples = analysis.examples.slice(0, 6);
  return <div className="face-comparison">
    <h3>{face.name.trim() || title}</h3>
    {analysis.ready
      ? <p className="comparison-sample"><strong>{analysis.count} 面</strong> · 同じコスト・タイプ
        {sameCivilizations ? '・文明構成' : '（全文明）'} · 全能力を確認 {analysis.completeCount} 面</p>
      : <p className="quiet">比較にはコストとカードタイプ{sameCivilizations ? '、文明' : ''}を指定してください。</p>}
    {analysis.ready && !analysis.count && <p className="comparison-empty">条件に合う既存カード面は未収録です。</p>}
    {analysis.ready && <FaceEvaluation evaluation={analysis.evaluation} hasPowerInput={Boolean(face.power.trim())} onCard={onCard} />}
    {powerRange && <div className="power-comparison">
      <div className="comparison-heading"><strong>固定パワーの分布</strong><span>固定値のある {powerRange.count} 面</span></div>
      <div className="power-track" aria-hidden="true">
        {point !== null && <i style={{ left: point + '%' }} />}
      </div>
      <dl className="power-labels">
        <div><dt>最小</dt><dd>{number.format(powerRange.min)}</dd></div>
        <div><dt>中央値</dt><dd>{number.format(powerRange.median)}</dd></div>
        <div><dt>最大</dt><dd>{number.format(powerRange.max)}</dd></div>
      </dl>
      <p>{power === null ? '入力が固定値の場合は、分布内の位置を表示します。'
        : '入力値 ' + number.format(power) + (power < powerRange.min ? ' · 収録範囲より小さい'
          : power > powerRange.max ? ' · 収録範囲より大きい' : ' · 収録範囲内')}</p>
    </div>}
    {analysis.count > 0 && !powerRange && <p className="quiet">固定パワーの比較データはありません。</p>}
    {analysis.abilities.length > 0 && <section className="comparison-section">
      <h4>入力した能力の分類</h4>
      <ul className="draft-abilities">{analysis.abilities.map((ability, index) => <li key={ability.id}>
        <div><strong>{index + 1}行目</strong>
          <span className={'status status-' + (ability.review === 'classified' ? 'classified' : 'unknown')}>
            {ability.review === 'classified' ? ability.effects.map(effect => effectLabels[effect.kind]).join(' / ') : '未分類'}
          </span></div>
        <p>{ability.rawText}</p>
        {analysis.amounts.filter(row => row.abilityId === ability.id).map(row => <p key={row.kind} className="amount-comparison">
          効果量の上限 {number.format(row.input)}{row.unit} · 収録 {number.format(row.min)}
          {row.min !== row.max ? '〜' + number.format(row.max) : ''}{row.unit}（{row.count}件）
        </p>)}
      </li>)}</ul>
      {analysis.amounts.length > 0 && <p className="quiet">参考範囲には同じ種類・単位で発動条件などが異なる効果も含まれます。各条件はカード詳細から確認できます。</p>}
      {analysis.frequencies.length > 0 && analysis.completeCount > 0 && <ul className="draft-frequencies" aria-label="既存カードでの能力の出現">
        {analysis.frequencies.map(({ kind, faces, total }) => <li key={kind}>
          <span>{effectLabels[kind]}</span><strong title="全能力を確認できた面のうち、同じ種類を持つ面">{faces} / {total} 面</strong>
        </li>)}
      </ul>}
    </section>}
    {examples.length > 0 && <section className="comparison-section">
      <div className="comparison-heading"><h4>比較できる既存カード面</h4><span>{examples.length} / {analysis.count} 面</span></div>
      <ul className="draft-examples">{examples.map(example => <li key={example.cardId + '/' + example.faceId}>
        <div><button type="button" className="card-link" onClick={() => onCard(example.cardId)}>{example.name}</button>
          {example.overlaps.length > 0 && <small>{example.overlaps.map(kind => effectLabels[kind]).join(' / ')}</small>}</div>
        <Civilizations values={example.civilizations} />
        <span>{example.power === null ? '—' : number.format(example.power)}</span>
      </li>)}</ul>
    </section>}
  </div>;
}

export default function CardEditor({ cards, onCard }: { cards: Card[]; onCard: (id: string) => void }) {
  const [state, setState] = useState(openLocalDraft);
  const [sameCivilizations, setSameCivilizations] = useState(true);
  const [reading, setReading] = useState(false);
  const [backupStarted, setBackupStarted] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const newCardDialog = useRef<HTMLDialogElement>(null);
  const newCardTitle = useId();
  const comparisonId = useId();
  const { draft, notice } = state;
  const faces = activeDraftFaces(draft);
  const types = useMemo(() => [...new Set(cards.flatMap(card => card.faces.flatMap(face => face.type ?? [])))].sort(), [cards]);

  function save(next: Draft, message: string) {
    try {
      localStorage.setItem(storageKey, encodeDraft(next, true));
      setState({ draft: next, notice: message });
    } catch {
      setState({ draft: next, notice: '自動保存できませんでした。下書きはJSONに書き出せます。' });
    }
  }

  function exportFile(backup = false) {
    const url = URL.createObjectURL(new Blob([encodeDraft(draft, backup)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = backup ? 'dm-card-draft-backup.json' : 'dm-card-draft.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function startNewDraft() {
    save(blankDraft(), '新しい下書きを開きました。入力は自動保存されます。');
    newCardDialog.current?.close();
    nameInput.current?.focus();
  }

  function requestNewDraft() {
    const hasDraft = draft.layout === 'twinpact' || draft.faces.some(face => Object.values(face).some(value => value.length > 0));
    if (hasDraft) {
      setBackupStarted(false);
      newCardDialog.current?.showModal();
    } else {
      startNewDraft();
    }
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setReading(true);
    try {
      const next = decodeDraft(await file.text());
      if (next) save(next, 'JSONを読み込み、このブラウザーに保存しました。');
      else setState(previous => ({ ...previous, notice: '下書きのJSONとして読み込めませんでした。' }));
    } catch {
      setState(previous => ({ ...previous, notice: 'ファイルを読み込めませんでした。' }));
    } finally {
      setReading(false);
    }
  }

  return <div className="stack">
    <PageHeading title="オリカエディター" description="カードを作り、既存カードとの比較からパワーや効果量を確認できます。"
      actions={<div className="draft-actions">
        <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={importFile} />
        <button type="button" className="new-draft-button" onClick={requestNewDraft} disabled={reading}><Plus size={16} />新しいカード</button>
        <button type="button" onClick={() => fileInput.current?.click()} disabled={reading}><FileUp size={16} />JSONを読み込む</button>
        <button type="button" onClick={() => exportFile()}><Download size={16} />JSONを書き出す</button>
      </div>} />
    <dialog ref={newCardDialog} className="new-draft-dialog" aria-labelledby={newCardTitle}>
      <h2 id={newCardTitle}>新しいカードを作成</h2>
      <p>新規作成すると編集中の入力が消えます。残しておきたい場合は、先にJSONでバックアップしてください。</p>
      <form method="dialog" className="draft-actions">
        <button type="submit" autoFocus>キャンセル</button>
        <button type="button" onClick={() => { exportFile(true); setBackupStarted(true); }}>
          <Download size={16} />下書きをバックアップ
        </button>
        <button type="button" className="new-draft-button" onClick={startNewDraft}>入力をリセットして作成</button>
      </form>
      {backupStarted && <p role="status">ダウンロードを開始しました。ファイルの保存を確認してから新規作成してください。</p>}
    </dialog>
    <p className="draft-notice" role="status">{notice || '下書きはこのブラウザーに保存されます。'}</p>
    <div className="editor-grid">
      <section className="panel draft-panel">
        <PanelTitle title="カードの下書き" subtitle="ツインパクトでは両面を個別に編集・比較" icon={<PencilLine size={19} />} />
        <div className="segments draft-layout" role="group" aria-label="面構成">
          <button type="button" aria-pressed={draft.layout === 'single'} onClick={() => save({ ...draft, layout: 'single' }, '下書きを保存しました。')}>単面</button>
          <button type="button" aria-pressed={draft.layout === 'twinpact'} onClick={() => save({ ...draft, layout: 'twinpact' }, '下書きを保存しました。')}>ツインパクト</button>
        </div>
        {faces.map((face, index) => <FaceFields key={index} face={face} types={types} title={'カード面 ' + (index + 1)}
          nameInput={index === 0 ? nameInput : undefined}
          onChange={next => save({ ...draft, faces: index === 0 ? [next, draft.faces[1]] : [draft.faces[0], next] }, '下書きを保存しました。')} />)}
      </section>
      <section className="panel draft-panel" aria-labelledby={comparisonId}>
        <div id={comparisonId}><PanelTitle title="既存カードとの比較" subtitle="収録サンプル内のパワーと能力を表示" icon={<BarChart3 size={19} />} /></div>
        <label className="check-field draft-scope"><input type="checkbox" checked={sameCivilizations}
          onChange={event => setSameCivilizations(event.target.checked)} />同じ文明構成に絞る</label>
        {faces.map((face, index) => <FaceComparison key={index} face={face} title={'カード面 ' + (index + 1)}
          cards={cards} sameCivilizations={sameCivilizations} onCard={onCard} />)}
        <p className="draft-method"><FlaskConical size={16} />比較面は収録データの一部です。効果の出現数は全能力を確認した面が分母です。</p>
      </section>
    </div>
    <PlaytestPanel draft={draft} />
  </div>;
}
