import type { evaluateFace, ComparisonMetric } from './evaluation';
import { minimumRankSample } from './evaluation';
import { effectLabels } from './model';
import { number } from './ui';

const positionLabels = {
  below: '収録範囲を下回る', within: '収録範囲内', above: '収録範囲を上回る',
};

function MetricEvidence({ metric, unit, onCard }: {
  metric: ComparisonMetric; unit: string; onCard: (id: string) => void;
}) {
  const range = metric.min === metric.max
    ? number.format(metric.min)
    : number.format(metric.min) + '〜' + number.format(metric.max);
  return <>
    <p><strong>{positionLabels[metric.position]}</strong> · 入力 {number.format(metric.input)}{unit} · 収録 {range}{unit}（{metric.count}面）</p>
    <p>{metric.percentile === null
      ? '件数が少ないためパーセンタイルは保留'
      : number.format(metric.percentile) + 'パーセンタイル'}</p>
    <details>
      <summary>数値の近い収録例</summary>
      <ul>{metric.examples.map(example => <li key={example.cardId + '/' + example.faceId}>
        <button type="button" className="card-link" onClick={() => onCard(example.cardId)}>{example.name}</button>
        <span>{number.format(example.value)}{unit}</span>
      </li>)}</ul>
    </details>
  </>;
}

export function FaceEvaluation({ evaluation, hasPowerInput, onCard }: {
  evaluation: ReturnType<typeof evaluateFace>; hasPowerInput: boolean; onCard: (id: string) => void;
}) {
  const { power, effects } = evaluation;
  const showPower = hasPowerInput || power.count > 0;
  return <section className="face-evaluation">
    <h4>バランス評価の目安</h4>
    {showPower && <div className="evaluation-metric">
      <h5>固定パワー</h5>
      {power.metric ? <MetricEvidence metric={power.metric} unit="" onCard={onCard} />
        : <p>判定保留 · {hasPowerInput && power.count === 0
          ? '比較できる固定パワーの記録がありません。'
          : 'パワーを固定値で入力すると比較できます。'}</p>}
    </div>}
    {effects.map(({ id, line, input, metric }) => <div key={id} className="evaluation-metric">
      <h5>能力 {line}行目{input && ' · ' + effectLabels[input.kind]}</h5>
      {input && metric ? <MetricEvidence metric={metric} unit={input.unit} onCard={onCard} />
        : <p>判定保留 · {input ? '発動条件と対象まで一致する収録例がありません。'
          : '単独の効果として内容と効果量を確定できません。'}</p>}
    </div>)}
    {!showPower && !effects.length && <p>能力を入力すると比較できます。</p>}
    <details className="evaluation-method">
      <summary>評価の読み方</summary>
      <p>パーセンタイルは入力値より低い収録例に、同じ値の例の半数を加えた割合です。比較対象が{minimumRankSample}面以上のときに表示します。</p>
      <p>効果量は、発動条件や対象が一致する単独効果を、全能力を確認した既存カード面と比較します。カード全体の強さはプレイテストで検証する段階です。</p>
    </details>
  </section>;
}
