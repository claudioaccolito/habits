import { html } from '../util.js';
import { t } from '../i18n.js';
import { icon } from '../ui.js';
import { PRINCIPLES, LAWS } from '../principles.js';

export default {
  tab: 'more',
  title: () => t('nav.learn'),
  render() {
    return html`
      <header class="page-head"><div><span class="eyebrow">${t('learn.eyebrow')}</span><h1>${t('nav.learn')}</h1></div></header>
      <p class="muted lead">${t('learn.lead')}</p>
      <section class="laws-strip">
        ${LAWS.map((l) => html`<div class="law-pill" style="--c:${l.color}"><span class="law-badge sm">${icon(l.icon, 14)}</span><div><span class="eyebrow">${t('wizard.law', { n: l.n })}</span><strong>${t(`law.${l.key}.title`)}</strong><small class="muted">${t(`law.${l.key}.inverse`)}</small></div></div>`)}
      </section>
      <div class="learn-grid">
        ${PRINCIPLES.map((p, i) => html`
          <article class="learn-card" style="--d:${i * 40}ms">
            <div class="learn-icon">${icon(p.icon, 18)}</div>
            <h3>${t(`learn.${p.id}.title`)}</h3>
            <p>${t(`learn.${p.id}.body`)}</p>
            ${p.chart ? p.chart({ labels: { valley: t('insights.valley'), results: t('insights.results'), expect: t('insights.expect') } }) : ''}
            <a class="link" href="#/${p.route}">${t(`learn.${p.id}.do`)} ${icon('right', 14)}</a>
          </article>`)}
      </div>
      <p class="muted small center">${t('learn.credit')}</p>`;
  },
  actions: {},
};
