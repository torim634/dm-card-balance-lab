import { ClipboardList, Download, FileUp } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { activeDraftFaces, decodeDraft, type Draft } from './draft';
import { formats, formatLabels, type Format } from './model';
import { combinePlaytests, createAttempt, decodePlaytests, draftRevision, encodePlaytests, playtestStorageKey,
  resultLabels, results, summarizePlaytests, type PlaytestAttempt, type PlaytestSetup } from './playtest';
import { PanelTitle, percent, Select } from './ui';

const defaultSetup: PlaytestSetup = { format: 'original', deck: '', opponent: '', control: '', copies: 4, initiative: 'first' };
const initiativeLabels = { first: '先攻', second: '後攻' };
const outcomeOptions: [string, string][] = [['', '選択'], ...results.map(result => [result, resultLabels[result]] as [string, string])];
const formatOptions: [Format, string][] = formats.map(format => [format, formatLabels[format]]);
const date = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'short', timeStyle: 'short' });

function readStored() {
  const value = localStorage.getItem(playtestStorageKey);
  return value ? decodePlaytests(value) : [];
}

function initialState() {
  try {
    const attempts = readStored();
    return { attempts, setup: attempts.at(-1)?.setup ?? defaultSetup, notice: '' };
  } catch {
    return { attempts: [], setup: defaultSetup, notice: '保存済みの対戦記録を読み込めませんでした。' };
  }
}

export function PlaytestPanel({ draft }: { draft: Draft }) {
  const [initial] = useState(initialState);
  const [attempts, setAttempts] = useState(initial.attempts);
  const [setup, setSetup] = useState(initial.setup);
  const [notice, setNotice] = useState(initial.notice);
  const [customResult, setCustomResult] = useState('');
  const [controlResult, setControlResult] = useState('');
  const [importing, setImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const revision = draftRevision(draft);
  const history = [...new Map(attempts.map(attempt => [JSON.stringify(attempt.setup), attempt.setup])).entries()].reverse();
  const summary = summarizePlaytests(attempts, setup);
  const currentSetup = JSON.stringify(setup);

  function update<K extends keyof PlaytestSetup>(key: K, value: PlaytestSetup[K]) {
    setSetup(previous => ({ ...previous, [key]: value }));
  }

  function writeAttempts(next: PlaytestAttempt[]) {
    localStorage.setItem(playtestStorageKey, encodePlaytests(next));
    setAttempts(next);
  }

  function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!revision) return;
    try {
      const attempt = createAttempt(revision, setup, customResult, controlResult);
      if (!attempt.success) {
        setNotice('対戦条件と両方の結果を入力してください。');
        return;
      }
      writeAttempts(combinePlaytests(readStored(), [attempt.data]));
      setSetup(attempt.data.setup);
      setCustomResult('');
      setControlResult('');
      setNotice('対戦ペアをこのブラウザーに保存しました。');
    } catch {
      setNotice('対戦記録を保存できませんでした。入力は画面に残っています。');
    }
  }

  function removeAttempt(id: string) {
    if (!window.confirm('この対戦ペアの記録を削除しますか？')) return;
    try {
      writeAttempts(readStored().filter(attempt => attempt.id !== id));
      setNotice('対戦ペアを削除しました。');
    } catch {
      setNotice('対戦ペアを削除できませんでした。');
    }
  }

  function exportFile() {
    const url = URL.createObjectURL(new Blob([encodePlaytests(attempts)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dm-card-playtests.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImporting(true);
    try {
      const additional = decodePlaytests(await file.text());
      writeAttempts(combinePlaytests(readStored(), additional));
      if (!setup.deck && additional.length) setSetup(additional[additional.length - 1].setup);
      setNotice('対戦記録をこのブラウザーの履歴に追加しました。');
    } catch {
      setNotice('対戦記録を読み込めませんでした。ファイルの形式や記録の重複を確認してください。');
    } finally {
      setImporting(false);
    }
  }

  return <section className="panel document-panel playtest-panel" aria-label="プレイテスト">
    <div className="panel-heading">
      <PanelTitle title="プレイテスト" subtitle="オリカを入れた対戦と、比較用カードに差し替えた対戦を1ペアで記録" icon={<ClipboardList size={20} />} />
      <div className="draft-actions">
        <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={importFile} />
        <button type="button" disabled={importing} onClick={() => fileInput.current?.click()}><FileUp size={15} />対戦記録を読み込む</button>
        <button type="button" disabled={!attempts.length} onClick={exportFile}><Download size={15} />対戦記録を書き出す</button>
      </div>
    </div>
    <p>同じ対戦相手・デッキ・先後で、指定した枚数だけカードを差し替えます。先攻と後攻はそれぞれ記録できます。</p>
    {history.length > 0 && <Select label="保存済みの対戦条件" value={history.some(([key]) => key === currentSetup) ? currentSetup : ''}
      items={[['', '現在の入力'], ...history.map(([id, item]): [string, string] => [id,
        [formatLabels[item.format], item.deck + ' 対 ' + item.opponent, item.control + ' ' + item.copies + '枚', initiativeLabels[item.initiative]].join(' · ')])]}
      onChange={key => { const saved = history.find(([id]) => id === key)?.[1]; if (saved) setSetup(saved); }} />}
    <form onSubmit={record} className="playtest-form">
      <Select label="対戦フォーマット" value={setup.format} items={formatOptions} onChange={value => update('format', value as Format)} />
      <Select label="自分の先攻・後攻" value={setup.initiative} items={Object.entries(initiativeLabels)} onChange={value => update('initiative', value as PlaytestSetup['initiative'])} />
      <label className="select-field"><span>使用デッキ</span><input required maxLength={120} value={setup.deck} onChange={event => update('deck', event.target.value)} /></label>
      <label className="select-field"><span>相手のデッキ</span><input required maxLength={120} value={setup.opponent} onChange={event => update('opponent', event.target.value)} /></label>
      <label className="select-field"><span>比較用カード</span><input required maxLength={120} value={setup.control} onChange={event => update('control', event.target.value)} /></label>
      <label className="select-field"><span>入れ替え枚数</span><input required type="number" min={1} max={40} value={setup.copies || ''} onChange={event => update('copies', Number(event.target.value))} /></label>
      <Select label="オリカ入りの結果" value={customResult} items={outcomeOptions} onChange={setCustomResult} />
      <Select label="比較用カード入りの結果" value={controlResult} items={outcomeOptions} onChange={setControlResult} />
      <div className="draft-actions"><button type="submit" className="new-draft-button" disabled={!revision || importing}>対戦ペアを保存</button></div>
      {!revision && <p className="quiet">対戦を保存するには、オリカの名前・タイプ・コストを各面に入力してください。</p>}
    </form>
    {notice && <p role="status">{notice}</p>}
    <h3>対戦条件ごとの結果</h3>
    {summary.length ? <>
      <div className="table-wrap"><table className="playtest-table">
        <thead><tr><th scope="col">記録したカード</th><th scope="col">対戦ペア</th><th scope="col">オリカの勝率</th><th scope="col">比較用の勝率</th><th scope="col">勝率差</th></tr></thead>
        <tbody>{summary.map(row => {
          const saved = decodeDraft(row.revision)!;
          const description = activeDraftFaces(saved);
          const difference = 100 * (row.customWins - row.controlWins) / row.count;
          return <tr key={row.revision}>
            <td><details><summary>{description.map(face => face.name).join(' / ')}{row.revision === revision && '（編集中）'}</summary>
              <small>最終記録 {date.format(new Date(row.last))}</small>
              {description.map((face, index) => <small key={index}>{face.type} · コスト {face.cost}
                {face.power && ' · パワー ' + face.power}{face.abilityText && ' · ' + face.abilityText}</small>)}</details></td>
            <td><details><summary>{row.count}組</summary>
              <ul className="playtest-records">{row.records.map(record => <li key={record.id}>
                <small>{date.format(new Date(record.recordedAt))} · オリカ {resultLabels[record.customResult]} / 比較用 {resultLabels[record.controlResult]}</small>
                <button type="button" className="text-action" onClick={() => removeAttempt(record.id)}>この対戦ペアを削除</button>
              </li>)}</ul>
            </details></td>
            <td>{percent.format(row.customWins / row.count)}<small>{row.customWins}勝 / {row.count}戦</small></td>
            <td>{percent.format(row.controlWins / row.count)}<small>{row.controlWins}勝 / {row.count}戦</small></td>
            <td>{difference > 0 ? '+' : ''}{difference.toLocaleString('ja-JP', { maximumFractionDigits: 1 })}ポイント
              <small>上回った {row.customBetter} / 下回った {row.controlBetter} ペア</small></td>
          </tr>;
        })}</tbody>
      </table></div>
      <p>分母は引き分けを含む対戦数です。勝率差は記録した対戦での観測値です。</p>
    </> : <p className="quiet">この対戦条件での記録はまだありません。</p>}
  </section>;
}
