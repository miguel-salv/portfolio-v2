// The view of one evaluated setting, as markup. The page renders it once at
// build time, so the demo has a working picture before any script runs.

const TICKS = [0, 500, 1000, 1500, 2000];
const at = (value, until) => `${+(value / until * 100).toFixed(3)}%`;
const span = (start, end, until) => `left:${at(start, until)};width:${at(Math.min(end, until) - start, until)}`;
const rank = ['1st', '2nd', '3rd'];

function lane(view, thread, index) {
  const { result: { until, runs, jobs }, first } = view;
  const mine = list => list.filter(item => item.id === thread.id);
  const edges = [];
  for (let time = 0; time <= until; time += thread.period) edges.push(`<i class="sched-edge" style="left:${at(time, until)}"></i>`);
  const waits = [], overdue = [];
  for (const job of mine(jobs)) {
    const end = Math.min(job.finish ?? until, until);
    waits.push(`<i class="sched-wait" style="${span(job.release, Math.min(end, job.deadline), until)}"></i>`);
    if (view.lateNames.includes(thread.name) && end > job.deadline) overdue.push(`<i class="sched-wait sched-wait--late" style="${span(job.deadline, end, until)}"></i>`);
  }
  const work = mine(runs).map(run => `<i class="sched-run" style="${span(run.start, run.end, until)}"></i>`);
  const missed = first?.id === thread.id
    ? `<b class="sched-miss${first.deadline > until * .35 ? ' sched-miss--left' : ''}" style="left:${at(first.deadline, until)}"><span>late at ${first.deadline} ms</span></b>` : '';
  return `<div class="sched-lane${thread.id === 'pid' ? ' is-slow' : ''}"><p class="sched-name"><span>${rank[index]}</span> <b>${thread.name}</b> <span class="demo-value">${thread.work} ms, every ${thread.period} ms</span></p><div class="sched-track">${edges.join('')}${waits.join('')}${overdue.join('')}${work.join('')}${missed}</div></div>`;
}

const share = value => `${Math.min(100, value * 100).toFixed(2)}%`;
export const percentText = value => `${Math.round(value * 100)}%`;

export function describe(view) {
  const { order, result: { until }, verdict } = view;
  const threads = order.map((thread, index) => `${rank[index]}, ${thread.name}: ${thread.work} ms every ${thread.period} ms`).join('. ');
  return `Schedule, 0 to ${until} ms, most urgent thread first. ${threads}. ${verdict}.`;
}

export function viewHTML(view) {
  const { load, tone, verdict, why, order, result: { until } } = view;
  return `<div class="sched-head"><p class="sched-verdict" data-tone="${tone}">${verdict}</p>
<div class="sched-load"><p><span>Processor busy</span><b class="demo-value">${percentText(load)}</b></p><div class="sched-meter" aria-hidden="true"><i style="width:${share(load)}"></i></div></div></div>
<div class="sched-lanes" role="img" aria-label="${describe(view)}" style="--lanes:${order.length}">${order.map((thread, index) => lane(view, thread, index)).join('')}<div class="sched-axis"><div>${TICKS.map(tick => `<span style="left:${at(tick, until)}">${tick}${tick === until ? ' ms' : ''}</span>`).join('')}</div></div></div>
<p class="sched-why">${why}</p>`;
}
